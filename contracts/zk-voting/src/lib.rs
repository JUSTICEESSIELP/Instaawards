#![no_std]
mod crypto;
use crypto::*;
use soroban_sdk::{contract, contractimpl, contracttype, xdr::ToXdr, Address, Bytes, BytesN, Env};

#[contracttype]
#[derive(Clone, PartialEq, Eq, Debug)]
pub struct Point {
    pub x: BytesN<32>,
    pub y: BytesN<32>,
}
#[contracttype]
#[derive(Clone, PartialEq, Eq, Debug)]
pub struct Ciphertext {
    pub r: Point,
    pub c: Point,
}
#[contracttype]
#[derive(Clone, PartialEq, Eq, Debug)]
pub struct Tally {
    pub support: u32,
    pub review: u32,
    pub recuse: u32,
}
#[contracttype]
#[derive(Clone, Debug)]
pub struct Ballot {
    pub root: BytesN<32>,
    pub opens_at: u64,
    pub closes_at: u64,
    pub count: u32,
    pub aggregate: Ciphertext,
    pub cancelled: bool,
    pub share1: soroban_sdk::Vec<Point>,
    pub share2: soroban_sdk::Vec<Point>,
    pub tally: soroban_sdk::Vec<Tally>,
}
#[contracttype]
#[derive(Clone)]
struct Vote {
    revision: u32,
    ciphertext: Ciphertext,
}
#[contracttype]
#[derive(Clone)]
enum Key {
    Admin,
    BallotVk,
    ShareVk,
    Domain,
    Trustee(u32),
    Active(u32),
    PublicKey,
    Ballot(BytesN<32>),
    Vote(BytesN<32>, BytesN<32>),
}
#[contract]
pub struct Voting;

fn load(e: &Env, project: &BytesN<32>) -> Ballot {
    e.storage()
        .persistent()
        .get(&Key::Ballot(project.clone()))
        .unwrap()
}
fn save(e: &Env, project: &BytesN<32>, b: &Ballot) {
    e.storage()
        .persistent()
        .set(&Key::Ballot(project.clone()), b);
}
fn admin(e: &Env) {
    let addr: Address = e.storage().instance().get(&Key::Admin).unwrap();
    addr.require_auth();
}
fn trustee_point(e: &Env, id: u32) -> Point {
    assert!(id == 1 || id == 2, "invalid trustee");
    e.storage().instance().get(&Key::Trustee(id)).unwrap()
}
fn share_proof(e: &Env, id: u32, r: &Point, part: &Point, proof: &Bytes) {
    let pk = trustee_point(e, id);
    let vk: Bytes = e.storage().instance().get(&Key::ShareVk).unwrap();
    verify(
        e,
        &vk,
        &[
            pk.x,
            pk.y,
            r.x.clone(),
            r.y.clone(),
            part.x.clone(),
            part.y.clone(),
        ],
        proof,
    );
}

#[contractimpl]
impl Voting {
    pub fn __constructor(
        e: Env,
        admin: Address,
        ballot_vk: Bytes,
        share_vk: Bytes,
        trustee1: Point,
        trustee2: Point,
    ) {
        check_vk(&ballot_vk, 11);
        check_vk(&share_vk, 6);
        for pk in [&trustee1, &trustee2] {
            canonical(&pk.x);
            canonical(&pk.y);
            assert!(*pk != identity(&e), "identity key");
        }
        assert!(trustee1 != trustee2, "duplicate trustees");
        let public_key = add(&e, &trustee1, &trustee2);
        assert!(public_key != identity(&e), "identity joint key");
        let config = e.storage().instance();
        config.set(&Key::Admin, &admin);
        config.set(&Key::BallotVk, &ballot_vk);
        config.set(&Key::ShareVk, &share_vk);
        config.set(&Key::Trustee(1), &trustee1);
        config.set(&Key::Trustee(2), &trustee2);
        config.set(&Key::PublicKey, &public_key);
        let mut binding = Bytes::from_slice(&e, b"Instawards advisory ballots v1");
        binding.append(e.ledger().network_id().as_ref());
        binding.append(&e.current_contract_address().to_xdr(&e));
        let mut domain = e.crypto().sha256(&binding).to_array();
        domain[0] = 0;
        config.set(&Key::Domain, &BytesN::from_array(&e, &domain));
    }
    pub fn version() -> u32 {
        1
    }
    pub fn domain(e: Env) -> BytesN<32> {
        e.storage().instance().get(&Key::Domain).unwrap()
    }
    pub fn public_key(e: Env) -> Point {
        e.storage().instance().get(&Key::PublicKey).unwrap()
    }
    pub fn activate_trustee(e: Env, trustee: u32, proof: Bytes) {
        let pk = trustee_point(&e, trustee);
        share_proof(&e, trustee, &base(&e), &pk, &proof);
        e.storage().instance().set(&Key::Active(trustee), &true);
    }
    pub fn open_ballot(
        e: Env,
        project: BytesN<32>,
        root: BytesN<32>,
        opens_at: u64,
        closes_at: u64,
    ) {
        admin(&e);
        canonical(&project);
        canonical(&root);
        let config = e.storage().instance();
        assert!(
            config.has(&Key::Active(1)) && config.has(&Key::Active(2)),
            "activate trustees first"
        );
        assert!(
            !e.storage().persistent().has(&Key::Ballot(project.clone())),
            "project exists"
        );
        assert!(
            opens_at < closes_at && e.ledger().timestamp() < closes_at,
            "invalid window"
        );
        let zero = identity(&e);
        save(
            &e,
            &project,
            &Ballot {
                root,
                opens_at,
                closes_at,
                count: 0,
                aggregate: Ciphertext {
                    r: zero.clone(),
                    c: zero,
                },
                cancelled: false,
                share1: soroban_sdk::Vec::new(&e),
                share2: soroban_sdk::Vec::new(&e),
                tally: soroban_sdk::Vec::new(&e),
            },
        );
    }
    pub fn get_ballot(e: Env, project: BytesN<32>) -> Ballot {
        load(&e, &project)
    }
    pub fn current_revision(e: Env, project: BytesN<32>, nullifier: BytesN<32>) -> u32 {
        let vote: Option<Vote> = e.storage().persistent().get(&Key::Vote(project, nullifier));
        vote.map_or(0, |v| v.revision)
    }
    pub fn cast_vote(
        e: Env,
        project: BytesN<32>,
        nullifier: BytesN<32>,
        revision: u32,
        ciphertext: Ciphertext,
        proof: Bytes,
    ) {
        let mut b = load(&e, &project);
        let now = e.ledger().timestamp();
        assert!(
            !b.cancelled && now >= b.opens_at && now < b.closes_at,
            "voting closed"
        );
        let key = Key::Vote(project.clone(), nullifier.clone());
        let old: Option<Vote> = e.storage().persistent().get(&key);
        let previous = old.as_ref().map_or(0, |v| v.revision);
        assert!(previous.checked_add(1) == Some(revision), "wrong revision");
        assert!(old.is_some() || b.count < 32, "ballot full");
        let pk = Self::public_key(e.clone());
        let inputs = [
            b.root.clone(),
            Self::domain(e.clone()),
            project.clone(),
            nullifier,
            scalar(&e, revision),
            pk.x,
            pk.y,
            ciphertext.r.x.clone(),
            ciphertext.r.y.clone(),
            ciphertext.c.x.clone(),
            ciphertext.c.y.clone(),
        ];
        let vk: Bytes = e.storage().instance().get(&Key::BallotVk).unwrap();
        verify(&e, &vk, &inputs, &proof);
        if let Some(v) = old {
            b.aggregate.r = add(&e, &b.aggregate.r, &neg(&e, &v.ciphertext.r));
            b.aggregate.c = add(&e, &b.aggregate.c, &neg(&e, &v.ciphertext.c));
        } else {
            b.count += 1;
        }
        b.aggregate.r = add(&e, &b.aggregate.r, &ciphertext.r);
        b.aggregate.c = add(&e, &b.aggregate.c, &ciphertext.c);
        e.storage().persistent().set(
            &key,
            &Vote {
                revision,
                ciphertext,
            },
        );
        save(&e, &project, &b);
    }
    pub fn cancel_ballot(e: Env, project: BytesN<32>) {
        admin(&e);
        let mut b = load(&e, &project);
        assert!(
            b.tally.is_empty() && b.share1.is_empty() && b.share2.is_empty(),
            "decryption started"
        );
        b.cancelled = true;
        save(&e, &project, &b);
    }
    pub fn submit_share(e: Env, project: BytesN<32>, trustee: u32, partial: Point, proof: Bytes) {
        let mut b = load(&e, &project);
        assert!(
            !b.cancelled && e.ledger().timestamp() >= b.closes_at && b.count >= 5,
            "publication unavailable"
        );
        assert!(
            (trustee == 1 && b.share1.is_empty()) || (trustee == 2 && b.share2.is_empty()),
            "duplicate or unknown trustee"
        );
        share_proof(&e, trustee, &b.aggregate.r, &partial, &proof);
        if trustee == 1 {
            b.share1.push_back(partial);
        } else {
            b.share2.push_back(partial);
        }
        save(&e, &project, &b);
    }
    pub fn finalize(e: Env, project: BytesN<32>, support: u32, review: u32, recuse: u32) -> Tally {
        let mut b = load(&e, &project);
        assert!(
            !b.cancelled
                && b.tally.is_empty()
                && b.count >= 5
                && e.ledger().timestamp() >= b.closes_at,
            "publication unavailable"
        );
        assert!(
            support <= 32 && review <= 32 && recuse <= 32 && support + review + recuse == b.count,
            "incorrect count"
        );
        let mask = add(&e, &b.share1.first().unwrap(), &b.share2.first().unwrap());
        let expected = add(
            &e,
            &mask,
            &weighted(&e, support + 64 * review + 4096 * recuse),
        );
        assert!(b.aggregate.c == expected, "incorrect tally");
        let result = Tally {
            support,
            review,
            recuse,
        };
        b.tally.push_back(result.clone());
        save(&e, &project, &b);
        result
    }
}

#[cfg(test)]
mod test;

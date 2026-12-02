use super::*;
use serde_json::Value;
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::U256;

fn from_hex(e: &Env, s: &str) -> Bytes {
    Bytes::from_slice(e, &hex::decode(s.trim()).unwrap())
}
fn field(e: &Env, v: &Value) -> BytesN<32> {
    let mut n = U256::from_u32(e, 0);
    let ten = U256::from_u32(e, 10);
    for c in v.as_str().unwrap().bytes() {
        n = n.mul(&ten).add(&U256::from_u32(e, (c - b'0') as u32));
    }
    n.to_be_bytes().try_into().unwrap()
}
fn point(e: &Env, a: &Value, i: usize) -> Point {
    Point {
        x: field(e, &a[i]),
        y: field(e, &a[i + 1]),
    }
}
fn proof(e: &Env, a: &Value) -> Bytes {
    from_hex(e, a["proof"].as_str().unwrap())
}

#[test]
fn real_circuit_proofs_and_final_tally() {
    let e = Env::default();
    e.mock_all_auths();
    let f: Value = serde_json::from_str(include_str!("../fixtures/synthetic.json")).unwrap();
    let admin = Address::generate(&e);
    let id = e.register(
        Voting,
        (
            &admin,
            from_hex(&e, include_str!("../fixtures/ballot.vk.hex")),
            from_hex(&e, include_str!("../fixtures/share.vk.hex")),
            point(&e, &f["publicKeys"][0], 0),
            point(&e, &f["publicKeys"][1], 0),
        ),
    );
    let client = VotingClient::new(&e, &id);
    let project = field(&e, &f["project"]);
    let root = field(&e, &f["root"]);
    assert_eq!(client.public_key(), point(&e, &f["pk"], 0));
    assert!(client.try_open_ballot(&project, &root, &0, &1000).is_err());
    assert!(client
        .try_activate_trustee(&2, &proof(&e, &f["possessions"][0]))
        .is_err());
    for i in 0..2 {
        client.activate_trustee(&(i as u32 + 1), &proof(&e, &f["possessions"][i]));
    }
    client.open_ballot(&project, &root, &0, &1000);
    assert!(client.try_open_ballot(&project, &root, &0, &2000).is_err());
    let cancelled = scalar(&e, 2);
    client.open_ballot(&cancelled, &root, &0, &1000);
    client.cancel_ballot(&cancelled);
    assert!(client.get_ballot(&cancelled).cancelled);
    assert!(client
        .try_open_ballot(&cancelled, &root, &0, &2000)
        .is_err());
    let ballots = f["ballots"].as_array().unwrap();
    for (index, v) in ballots.iter().enumerate() {
        let signals = &v["publicSignals"];
        let nullifier = field(&e, &signals[3]);
        let revision = signals[4].as_str().unwrap().parse::<u32>().unwrap();
        let cipher = Ciphertext {
            r: point(&e, signals, 7),
            c: point(&e, signals, 9),
        };
        let p = proof(&e, v);
        if index == 0 {
            // The saved vectors use a synthetic domain. A different deployment rejects them.
            assert!(client
                .try_cast_vote(&project, &nullifier, &revision, &cipher, &p)
                .is_err());
            e.as_contract(&id, || {
                e.storage()
                    .instance()
                    .set(&Key::Domain, &field(&e, &f["domain"]))
            });
            let mut tampered = cipher.clone();
            tampered.c = tampered.r.clone();
            assert!(client
                .try_cast_vote(&project, &nullifier, &revision, &tampered, &p)
                .is_err());
        }
        client.cast_vote(&project, &nullifier, &revision, &cipher, &p);
        assert_eq!(client.current_revision(&project, &nullifier), revision);
        assert!(client
            .try_cast_vote(&project, &nullifier, &revision, &cipher, &p)
            .is_err());
    }
    let b = client.get_ballot(&project);
    assert_eq!(b.count, 5);
    assert_eq!(b.aggregate.r, point(&e, &f["aggregateR"], 0));
    assert_eq!(b.aggregate.c, point(&e, &f["aggregateC"], 0));
    for i in 0..2 {
        let v = &f["shares"][i];
        let part = point(&e, &v["publicSignals"], 4);
        let p = proof(&e, v);
        if i == 0 {
            assert!(client.try_submit_share(&project, &1, &part, &p).is_err());
            e.ledger().set_timestamp(1000);
        }
        if i == 0 {
            assert!(client.try_submit_share(&project, &2, &part, &p).is_err());
        }
        client.submit_share(&project, &(i as u32 + 1), &part, &p);
        assert!(client
            .try_submit_share(&project, &(i as u32 + 1), &part, &p)
            .is_err());
    }
    assert!(client.try_finalize(&project, &2, &1, &2).is_err());
    assert_eq!(
        client.finalize(&project, &1, &2, &2),
        Tally {
            support: 1,
            review: 2,
            recuse: 2
        }
    );
    assert!(client.try_cancel_ballot(&project).is_err());
}

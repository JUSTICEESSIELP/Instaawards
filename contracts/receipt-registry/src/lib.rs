#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, symbol_short, Address, BytesN, Env, Symbol,
};

#[contract]
pub struct ReceiptRegistry;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ReceiptKind {
    Intake,
    Referral,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    pub digest: BytesN<32>,
    pub author: Address,
    pub chapter: Option<BytesN<32>>,
    pub ledger: u32,
}

#[contracttype]
enum Key {
    Admin,
    Writer,
    Signer(BytesN<32>, Address),
    Receipt(ReceiptKind, BytesN<32>),
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    ConflictingReceipt = 1,
    InactiveSigner = 2,
}

#[contractevent(topics = ["receipt"])]
pub struct ReceiptAnchored {
    #[topic]
    pub kind: Symbol,
    #[topic]
    pub receipt_key: BytesN<32>,
    pub record: Receipt,
}

#[contractevent(topics = ["signer"])]
pub struct SignerChanged {
    #[topic]
    pub chapter: BytesN<32>,
    #[topic]
    pub signer: Address,
    pub active: bool,
}

#[contractevent(topics = ["writer"])]
pub struct WriterChanged {
    pub writer: Address,
}

#[contractevent(topics = ["admin"])]
pub struct AdministratorChanged {
    pub admin: Address,
}

#[contractimpl]
impl ReceiptRegistry {
    pub fn __constructor(env: Env, admin: Address, writer: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
        env.storage().instance().set(&Key::Writer, &writer);
        extend_instance(&env);
    }

    pub fn set_admin(env: Env, admin: Address) {
        require_admin(&env);
        admin.require_auth();
        env.storage().instance().set(&Key::Admin, &admin);
        extend_instance(&env);
        AdministratorChanged { admin }.publish(&env);
    }

    pub fn set_writer(env: Env, writer: Address) {
        require_admin(&env);
        env.storage().instance().set(&Key::Writer, &writer);
        extend_instance(&env);
        WriterChanged { writer }.publish(&env);
    }

    pub fn set_signer(env: Env, chapter_key: BytesN<32>, signer: Address, active: bool) {
        require_admin(&env);
        let key = Key::Signer(chapter_key.clone(), signer.clone());
        let storage = env.storage().persistent();
        if active {
            storage.set(&key, &true);
            extend_persistent(&env, &key);
        } else {
            storage.remove(&key);
        }
        extend_instance(&env);
        SignerChanged {
            chapter: chapter_key,
            signer,
            active,
        }
        .publish(&env);
    }

    pub fn anchor_intake(
        env: Env,
        receipt_key: BytesN<32>,
        digest: BytesN<32>,
    ) -> Result<Receipt, Error> {
        let writer: Address = env.storage().instance().get(&Key::Writer).unwrap();
        writer.require_auth();
        anchor(&env, ReceiptKind::Intake, receipt_key, digest, writer, None)
    }

    pub fn anchor_referral(
        env: Env,
        chapter_key: BytesN<32>,
        signer: Address,
        receipt_key: BytesN<32>,
        digest: BytesN<32>,
    ) -> Result<Receipt, Error> {
        let permission = Key::Signer(chapter_key.clone(), signer.clone());
        if !env.storage().persistent().get(&permission).unwrap_or(false) {
            return Err(Error::InactiveSigner);
        }
        signer.require_auth();
        extend_persistent(&env, &permission);
        anchor(
            &env,
            ReceiptKind::Referral,
            receipt_key,
            digest,
            signer,
            Some(chapter_key),
        )
    }

    pub fn get_receipt(env: Env, kind: ReceiptKind, receipt_key: BytesN<32>) -> Option<Receipt> {
        env.storage().persistent().get(&Key::Receipt(kind, receipt_key))
    }
}

fn require_admin(env: &Env) {
    let admin: Address = env.storage().instance().get(&Key::Admin).unwrap();
    admin.require_auth();
}

fn extend_instance(env: &Env) {
    let ttl = env.storage().max_ttl().min(500_000);
    env.storage().instance().extend_ttl(ttl / 2, ttl);
}

fn extend_persistent(env: &Env, key: &Key) {
    let ttl = env.storage().max_ttl().min(500_000);
    env.storage().persistent().extend_ttl(key, ttl / 2, ttl);
}

fn anchor(
    env: &Env,
    kind: ReceiptKind,
    receipt_key: BytesN<32>,
    digest: BytesN<32>,
    author: Address,
    chapter: Option<BytesN<32>>,
) -> Result<Receipt, Error> {
    let key = Key::Receipt(kind.clone(), receipt_key.clone());
    let storage = env.storage().persistent();
    if let Some(previous) = storage.get::<_, Receipt>(&key) {
        if previous.digest != digest || previous.author != author || previous.chapter != chapter {
            return Err(Error::ConflictingReceipt);
        }
        extend_instance(env);
        extend_persistent(env, &key);
        return Ok(previous);
    }

    let record = Receipt {
        digest,
        author,
        chapter,
        ledger: env.ledger().sequence(),
    };
    storage.set(&key, &record);
    extend_instance(env);
    extend_persistent(env, &key);
    let kind = match kind {
        ReceiptKind::Intake => symbol_short!("intake"),
        ReceiptKind::Referral => symbol_short!("referral"),
    };
    ReceiptAnchored {
        kind,
        receipt_key,
        record: record.clone(),
    }
    .publish(env);
    Ok(record)
}

#[cfg(test)]
mod test;

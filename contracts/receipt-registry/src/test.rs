use super::{Error, ReceiptKind, ReceiptRegistry, ReceiptRegistryClient};
use soroban_sdk::{
    testutils::{Address as _, Events as _, Ledger as _, MockAuth, MockAuthInvoke},
    Address, BytesN, Env, IntoVal,
};

fn bytes(env: &Env, fill: u8) -> BytesN<32> {
    BytesN::from_array(env, &[fill; 32])
}

#[test]
fn intake_requires_the_writer_and_preserves_the_original_commitment() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let writer = Address::generate(&env);
    let id = env.register(ReceiptRegistry, (&admin, &writer));
    let client = ReceiptRegistryClient::new(&env, &id);
    let key = bytes(&env, 1);
    let digest = bytes(&env, 2);
    assert_eq!(client.get_receipt(&ReceiptKind::Intake, &key), None);
    assert!(client.try_anchor_intake(&key, &digest).is_err());

    env.ledger().with_mut(|ledger| ledger.sequence_number = 20);
    let record = client
        .mock_auths(&[MockAuth {
            address: &writer,
            invoke: &MockAuthInvoke {
                contract: &id,
                fn_name: "anchor_intake",
                args: (&key, &digest).into_val(&env),
                sub_invokes: &[],
            },
        }])
        .anchor_intake(&key, &digest);
    assert_eq!(record.author, writer);
    assert_eq!(record.ledger, 20);
    assert_eq!(env.events().all().events().len(), 1);

    env.ledger().with_mut(|ledger| ledger.sequence_number = 25);
    env.mock_all_auths();
    assert_eq!(client.anchor_intake(&key, &digest), record);
    assert_eq!(env.events().all().events().len(), 0);
    assert_eq!(
        client.try_anchor_intake(&key, &bytes(&env, 3)),
        Err(Ok(Error::ConflictingReceipt))
    );
    assert_eq!(client.get_receipt(&ReceiptKind::Intake, &key), Some(record));
}

#[test]
fn referrals_require_a_chapter_grant_and_the_signers_authority() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let writer = Address::generate(&env);
    let lead = Address::generate(&env);
    let other_lead = Address::generate(&env);
    let id = env.register(ReceiptRegistry, (&admin, &writer));
    let client = ReceiptRegistryClient::new(&env, &id);
    let chapter = bytes(&env, 10);
    let other_chapter = bytes(&env, 11);
    let key = bytes(&env, 12);
    let digest = bytes(&env, 13);

    assert!(client.try_set_signer(&chapter, &lead, &true).is_err());
    env.mock_all_auths();
    client.set_signer(&chapter, &lead, &true);
    client.set_signer(&chapter, &other_lead, &true);
    assert_eq!(
        client.try_anchor_referral(&other_chapter, &lead, &key, &digest),
        Err(Ok(Error::InactiveSigner))
    );

    let record = client.anchor_referral(&chapter, &lead, &key, &digest);
    assert_eq!(env.auths()[0].0, lead);
    assert_eq!(record.author, lead);
    assert_eq!(record.chapter, Some(chapter.clone()));
    assert_eq!(
        client.try_anchor_referral(&chapter, &other_lead, &key, &digest),
        Err(Ok(Error::ConflictingReceipt))
    );
    client.set_signer(&chapter, &lead, &false);
    assert_eq!(
        client.try_anchor_referral(&chapter, &lead, &key, &digest),
        Err(Ok(Error::InactiveSigner))
    );
    assert_eq!(client.get_receipt(&ReceiptKind::Referral, &key), Some(record));
    assert_eq!(client.get_receipt(&ReceiptKind::Intake, &key), None);
}

#[test]
fn only_the_admin_can_rotate_contract_roles() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let writer = Address::generate(&env);
    let new_admin = Address::generate(&env);
    let new_writer = Address::generate(&env);
    let id = env.register(ReceiptRegistry, (&admin, &writer));
    let client = ReceiptRegistryClient::new(&env, &id);

    assert!(client.try_set_writer(&new_writer).is_err());
    assert!(client.try_set_admin(&new_admin).is_err());
    env.mock_all_auths();
    client.set_admin(&new_admin);
    assert!(env.auths().iter().any(|(address, _)| address == &admin));
    assert!(env.auths().iter().any(|(address, _)| address == &new_admin));
    client.set_writer(&new_writer);
    assert_eq!(env.auths()[0].0, new_admin);
    let record = client.anchor_intake(&bytes(&env, 20), &bytes(&env, 21));
    assert_eq!(record.author, new_writer);
}

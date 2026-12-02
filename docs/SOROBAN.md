# Soroban architecture for Instawards Workspace

[Product requirements](PRD.md) · [Task tracker](TASKS.md)

The Testnet pilot uses a single Rust Soroban contract to timestamp application receipts and record which authorized lead wallet signed each referral. Cloudflare D1 holds the full applications, votes, rationales, and milestone updates. SDF continues to determine awards and handle disbursements. [Instawards Official Rules](https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules)

## Testnet deployment

The registry is deployed and verified with a synthetic intake receipt and a Blockradar child-wallet referral. The test signer was revoked after verification, and its recorded receipt is still readable. The scheduled intake queue confirmed a separate synthetic receipt. The referral queue also confirmed a synthetic record with Blockradar. Live participant sign-off, on-chain signer registration for participating chapters, and the Testnet reset rehearsal remain open. [Deployment and proof references](../contracts/receipt-registry/testnet.json)

## Components

```mermaid
flowchart LR
    B[Builder] --> F[Chapter form]
    F --> A[Cloudflare Worker API]
    L[Chapter lead] --> A
    A --> D[(Private D1 database)]
    D --> W[Anchoring worker]
    W -->|Referral transaction| S[Lead's Blockradar child wallet]
    S -->|Signed transaction| W
    W -->|Submit and confirm| T[Soroban registry on Testnet]
    W -->|Store proof| D
```

| Component | Responsibility |
| --- | --- |
| Instawards intake and workspace API | Accept applications, validate form versions and answers, save immutable submission snapshots, and issue a builder receipt immediately. |
| Cloudflare D1 | Keep submissions, Discord access, chapter assignments, votes, referrals, funded project updates, and proof bundles. Use one D1 batch to commit the record, receipt, and pending anchor job together. [D1 batch transactions](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) |
| Anchoring worker | Retry durable jobs, prepare Soroban transactions, obtain the expected signature, submit to Testnet, and reconcile confirmation through Stellar RPC. |
| Soroban registry | Authorize writes, store a compact commitment per receipt, and emit events. The registry enables lookup and verification during the active Testnet deployment. |
| Blockradar child wallet | Give each authorized lead a distinct Stellar address under the Testnet master wallet. Sign the lead’s exact referral commitment. |

## Contract interface

The deployed methods below use the receipt and chapter keys as 32-byte values. Start with the official Rust template and use the Soroban by Example pages to study the storage and event patterns. [Soroban by Example](https://www.sorobanexamples.xyz/getting-started) · [Stellar contract template](https://developers.stellar.org/docs/build/guides/dapps/soroban-contract-init-template)

| Method | Behavior |
| --- | --- |
| Constructor | Set the administrative address and a separate workspace writer address when deploying. |
| `set_admin(address)` | Require the current and incoming administrator to authorize a handover. |
| `set_writer(address)` | Require administrator authorization to rotate the intake writer. |
| `set_signer(chapter_key, signer, active)` | Require administrator authorization to grant or revoke a signer for a chapter. The chapter key is opaque. Support multiple active signer addresses per chapter and emit an event for each change. |
| `anchor_intake(receipt_key, digest)` | Require authorization from the workspace writer. Insert the receipt commitment and emit its event. |
| `anchor_referral(chapter_key, signer, receipt_key, digest)` | Check that the signer is active for the chapter and require its authorization. Insert the referral commitment and emit its event with the signer and chapter key. |
| `get_receipt(kind, receipt_key)` | Return the stored digest, author, and recording ledger for verification, plus the opaque chapter key for referrals. |

Use instance storage for the administrator and writer. Use persistent storage for chapter-and-signer permissions and for entries keyed by receipt kind and receipt key. Require authorization on every write, including retries. If an existing entry matches the digest, author, and applicable chapter, return the existing record without a duplicate event. Reject conflicting replacements. Rotate or revoke signers for future transactions while preserving who authorized existing records. Track the time-to-live of the contract and registry entries so they can be extended or restored as needed. [Soroban authorization](https://developers.stellar.org/docs/learn/fundamentals/contract-development/authorization) · [Persistent storage](https://developers.stellar.org/docs/build/guides/storage/use-persistent)

## Application and referral flows

**Intake.** A builder submits a chapter form. The API saves the exact submission and returns its receipt ID. The worker anchors a hash of the immutable snapshot, using a separate random receipt key on-chain. The receipt shows **Pending** until RPC confirms the transaction and the expected event.

**Referral.** The local lead signs in with Discord and confirms the exact proposal version and rationale. The backend records the confirmation and checks that the lead and their assigned signer are active for the proposal’s chapter. The referral job waits for the intake anchor, rechecks that permission, then builds and simulates the Soroban transaction with the lead’s child wallet as its source. The contract checks the chapter-and-signer permission and calls `require_auth()`. A transaction source that authorizes its own invocation can use Stellar’s source-account authorization. [Soroban authorization](https://developers.stellar.org/docs/learn/fundamentals/contract-development/authorization) · [Blockradar Soroban signing](https://docs.blockradar.co/en/essentials/signing#stellar-soroban-transactions)

**Funded project updates.** The pilot stores funded builder updates and their delivery history off-chain. This lets builders submit progress to SDF without exposing any project details or delivery activity on the public ledger.

## Blockradar Testnet integration

1. Verify the configured master wallet with `GET /v1/wallets/{walletId}`. Confirm the wallet is active on Stellar Testnet. Keep the wallet API key in a Worker secret and send it as `x-api-key` from the server. [Get Wallet](https://docs.blockradar.co/en/api-reference/wallet/get-wallet) · [Authentication](https://docs.blockradar.co/en/api-reference/authentication)
2. On the first successful Discord OAuth sign-in, resolve the stable user ID and check the invitation or active lead membership before provisioning. Generate one child address with `POST /v1/wallets/{walletId}/addresses`. In D1, store the Discord ID, provider wallet and address IDs, and public Stellar address. Make the mapping unique per lead and network. Use an opaque provisioning reference in provider metadata to reconcile an uncertain response before retrying. Confirm the address is active and funded for Testnet fees before granting its signing permission. [Discord OAuth2](https://docs.discord.com/developers/topics/oauth2) · [Generate Address](https://docs.blockradar.co/en/api-reference/addresses/generate-address)
3. Test the child sign-only route, `POST /v1/wallets/{walletId}/addresses/{addressId}/signing/transaction`, with the simulated and assembled XDR. Verify that the returned envelope has the intended invocation and signer, then submit through Stellar RPC and confirm the receipt event. The signing guide documents child-address signing and Stellar separately, while the child endpoint reference lists EVM, Tron, and Solana. A funded Testnet child address signed and confirmed the synthetic registry call. Production-like pilot leads still need their own on-chain chapter grants before the scheduler can complete their referrals. If the provider cannot sign Soroban transactions from its child addresses, test a separate master wallet per lead to preserve individual attribution. [Signing guide](https://docs.blockradar.co/en/essentials/signing#child-address-signing) · [Child address transaction signing](https://docs.blockradar.co/en/api-reference/signing/child-address-sign-transaction)
4. When a lead loses chapter access, stop accepting approvals and signing queued referrals for that chapter. Revoke the corresponding chapter-and-signer permission on-chain and preserve the existing referral evidence.

## Verification and recovery

- Hash a versioned, canonical payload with SHA-256 and a per-receipt random salt. Include the record type, receipt key, and exact record version. For referrals, bind the payload to the intake commitment, chapter, and rationale. Store the canonical bytes and salt privately so an authorized holder can recompute the digest.
- Return the network, contract ID, receipt kind and key, digest, signer, transaction hash, and ledger sequence in the proof bundle. Include the record and salt only for recipients allowed to read them. The ledger shows which authorized wallet committed a digest and when. The application’s audit log establishes which Discord user authorized the action and whether the proposal belonged to that chapter.
- Keep personal data, proposal text, individual votes, and private milestone evidence off-chain. The chain exposes receipt types, the opaque keys and digests, and the public addresses involved. The timing and wallet activity are public.
- Reconcile the transaction and the expected contract event before marking an anchor confirmed. Use the same receipt key after recoverable failures. On a timeout, check the pending transaction before building a replacement. Persist confirmation evidence promptly because RPC keeps a bounded history. Testnet also resets. After a reset, retain the old proof and label any new anchor with its actual new deployment and ledger. [Stellar RPC transaction lookup](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction) · [Stellar networks](https://developers.stellar.org/docs/networks)

## Testnet acceptance

1. Anchor a sample application and reproduce its digest independently. Alter one field and verify that the proof fails.
2. Sign in twice as one lead and confirm the same child wallet is reused. Sign in as a second lead in the same chapter and verify distinct addresses and receipts. Reject a signer from a different chapter, a revoked signer, an unauthorized administrative call, and a conflicting duplicate receipt.
3. Retry a pending transaction and confirm it produces a single record and event. Confirm that a failed anchor leaves the initial builder receipt and submission intact.
4. Redeploy to a fresh Testnet environment, re-register authorized writers, and verify that the application distinguishes proof from the earlier deployment and newly confirmed anchors.

The private preview uses local demo receipts. The deployed Testnet smoke tests cover intake, Blockradar signing, confirmed retrieval, and signer revocation. Live participant and reset recovery checks are pending.

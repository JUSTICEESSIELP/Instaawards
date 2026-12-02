# Instawards Workspace task list

[Product requirements](PRD.md) · [Live Cloudflare pilot](https://instawards-pilot.essie-312.workers.dev) · [Private design preview](https://instawards-chapter-workspace.littlepixie16.chatgpt.site) · Updated December 1, 2026

**Current milestone.** The public Worker includes versioned intake, referral signing, funded access, and milestone handoff. The encrypted voting contract verified a synthetic round on Stellar Testnet. Live participant acceptance remains open.

Use the task IDs when reporting progress. Check an item after its acceptance check passes. Record the pull request, deployment, or test result beside the item when available.

## M0 Design preview

- [x] **D01** Build the Stellar-inspired workspace, project register, project details, and responsive navigation. Used the official Stellar wordmark and an ImageGen-rendered [XLM coin](../dist/xlm-coin.png).
- [x] **D02** Prototype head and chapter-lead views, the chapter directory, and a per-chapter editable intake form.
- [x] **D03** Prototype builder intake and receipt generation, cross-chapter voting, local referral rationale, and an audit trail.
- [x] **D04** Prototype the funded builder’s Discord sign-in, draft saving, update submission, and submitted history.
- [x] **D05** Verify workflows in Chromium on desktop and mobile. Verified a Ghana lead voting on a Kenya project, a Ghana referral, a custom chapter form and receipt, and a funded builder draft and submission.
- [x] **D06** Publish the owner-private preview. Initial website source commit `ee2014e`.
- [x] **D07** Add an expanded project record with overview, chapter review, and activity views. Verified desktop and mobile navigation, vote display, and receipt access in Chromium. The public SCF submission informed the layout.

## M1 Central intake and access

| Task | Status | Depends on | Done when |
| --- | --- | --- | --- |
| P01 Set up the Cloudflare Worker and D1 database | Live Worker and D1. Hosted migrations applied. Proposal, receipt, and anchor job use one batch and idempotent submission keys. | — | Bind hosted D1, apply versioned migrations, and verify that proposals, receipts, and pending anchoring jobs are committed together and are recoverable. |
| P02 Implement Discord sign-in and role-based access | Live Head sign-in, Discord bot membership, and the Cloudflare sender domain are verified. Automated tests cover invite delivery selection, email fallback, and single-use claims. Live inbox delivery and a real lead walkthrough are pending. | P01 | Verify a live Discord sign-in on the pilot hostname and wire the session into the workspace. Invited leads can sign in, revoked access is enforced, and unauthorized users cannot read another chapter’s private records. Covers R1. |
| P03 Reuse Formloom's question model | Complete. Instawards uses a local editor and adapts Formloom's field types and validation. | — | Verify required answers, URL and dropdown validation, and private access to responses. |
| P04 Connect the builder application and receipt | The built-in Instawards form creates a chapter proposal and canonical receipt. A real builder still needs to submit during the pilot. | P01, P02 | A builder can find the correct form and submit once. The builder receives a receipt, and the local lead and head see the same proposal. Covers R2. |

## M2 Voting and signed referrals

| Task | Status | Depends on | Done when |
| --- | --- | --- | --- |
| P05 Implement cross-chapter voting and recusal | Cross-chapter voting, one current vote per Discord lead, revisions, and recusal implemented and tested. | P02, P04 | A lead can vote across geographies. One current vote per lead counts, and revisions and recusals are recorded. Covers R3. |
| P06 Link lead wallets to Discord and verify signatures | Provisioning uses one child wallet per Discord lead. A Blockradar child signed a confirmed Testnet referral. The referral queue verifies the child signature before submission. On-chain signer grants are administered separately from the Worker. | P02, P04 | Provision one child wallet per authorized Discord lead. Verify reuse on repeat login, distinct signers within one chapter, a confirmed child-wallet Soroban referral, and revocation. Covers R4. |
| P07 Add reusable intake periods and referral counts | Calendar-month referral counts implemented. A signed repeat referral still needs a live participant test. | P05, P06 | The head can see each chapter’s referrals by period, and a chapter can refer follow-on projects. |
| P08 Anchor receipts on Stellar Testnet | Intake and Blockradar referral transactions confirmed. Scheduled anchoring and Head-authorized replay are deployed. A replacement-registry rehearsal verified that the earlier proof is preserved. Recovery after an actual Testnet reset is unverified. | P04, P06 | Implement the [Soroban design](SOROBAN.md). Verify receipts against confirmed test transactions and show pending and failed states. Rehearse recovery after a Testnet reset. Covers R5. |

## M3 Funded builder portal and pilot

| Task | Status | Depends on | Done when |
| --- | --- | --- | --- |
| P09 Agree on the SDF handoff and pilot participants | Waiting on participating chapters, a confirmed-award reference format, and an authorized SDF recipient and delivery channel. | — | Confirm participating chapters, how a verified award activates builder access, who receives updates, and which receipts can be shared. |
| P10 Add funded project access and draft storage | Confirmed award activation, applicant Discord access, and private drafts are deployed and tested with synthetic data. Local changes also let leads record awards for their own chapter and update the public listing. Live acceptance needs a confirmed award. | P02, P09 | Only the approved Discord account can open the funded project and edit its private draft. Covers R6 and R8. |
| P11 Deliver and track milestone updates | Builder submission history, Head download, and reviewer acknowledgment recording are deployed and tested with synthetic data. Delivery to a real SDF reviewer remains pending. | P09, P10 | The builder can submit evidence and see delivery status and history. A reviewer receives the update through the agreed handoff. Covers R7. |
| P12 Run the pilot end to end | Automated workspace and Testnet component tests passed. Waiting for the participant walkthrough and real milestone handoff. | P07, P08, P11 | Participating chapters test intake, cross-chapter review, referral, funded builder sign-in, and milestone delivery. Record results and issues before expanding access. |

## Live verification still needed

- **P02** Verify a participating chapter lead can sign in with their invitation, and confirm workspace access is revoked when the Head removes their grant. Live Head sign-in is verified.
- **P04** Have a real builder submit through a built-in chapter form. Confirm the builder receives a receipt and the local lead and Head see the same project.
- **P06–P08** Register and fund participating leads’ Testnet signers and verify signed repeat referrals from their live accounts. Retest recovery when an actual reset occurs. [Testnet deployment and transaction IDs](../contracts/receipt-registry/testnet.json)
- **P09–P12** Confirm the pilot chapters, which award decision can activate funded access, and the authorized SDF reviewer and delivery method. Complete the participant walkthrough and record its results.

[Cloudflare pilot setup](../pilot/README.md) · [Soroban architecture](SOROBAN.md)

## M4 Encrypted chapter voting

- [x] Build and test the browser prover and Soroban verifier with three encrypted choices, one current ballot per lead, and two independently verified decryption shares.
- [x] Verify a synthetic round on Stellar Testnet. Six submissions from five voters produced 1 Support, 2 Needs more review, and 2 Recuse. [Testnet evidence](../contracts/zk-voting/testnet.json)
- [x] Integrate Discord-backed eligibility, frozen project versions, browser proving, and the anonymous Testnet relay behind the pilot configuration gate. Chromium generated a valid proof without sending session cookies, and a separate relay smoke test confirmed on Testnet. [Relay transaction](https://stellar.expert/explorer/testnet/tx/a2be8d51d0850a2542d2c038efefa9df7151278196934562b94fbbd10885a3b7)
- [ ] Confirm the trustee quorum and publication policy, independently contribute to and verify the proof setup, and review the privacy properties before opening real voting. Measure mobile proving and exercise a cancellation and restart with approved operators. [ZK voting requirements](PRD.md#encrypted-chapter-voting)

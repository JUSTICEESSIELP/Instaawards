# Instawards Workspace PRD

| Item | Status |
| --- | --- |
| Product phase | Public Cloudflare pilot and Stellar Testnet registry deployed. Participant onboarding and SDF delivery verification are pending. |
| Public pilot | [Instawards Pilot](https://instawards-pilot.essie-312.workers.dev) |
| Current preview | [Instawards Workspace](https://instawards-chapter-workspace.littlepixie16.chatgpt.site) |
| Delivery tracking | [Task list](TASKS.md) |
| Contract design | [Soroban architecture](SOROBAN.md) |
| Updated | December 1, 2026 |

## Problem and outcome

Builders need a reliable way to find their local chapter’s Instawards form and confirm that their project was received. When instructions are scattered across private messages, people can claim they control access or ask for payment. A central chapter directory, submission link, and receipt give builders a path they can verify independently. The head of chapters can see the complete intake register and who recommended each project.

The site itself focuses on Instawards, the builder journey, and the Stellar ecosystem. Use Stellar branding and gold accents alongside a document-style workspace with a sidebar, project register, and detail panel.

The workspace coordinates chapter intake, recommendations, and funded project updates. The Stellar Development Foundation (SDF) makes award decisions and manages grant commitments and disbursement under its program rules. [Instawards Official Rules](https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules)

## Users and access

| User | Access |
| --- | --- |
| Builder applying | Finds the chapter’s shareable form, submits a proposal, and receives a receipt. |
| Funded builder | Signs in with Discord, opens their own funded project, and drafts or submits milestone updates. |
| Chapter lead | Signs in with Discord, manages intake, votes across chapters, signs local referrals, and records confirmed SDF awards for their chapter. |
| Head of chapters | Signs in with Discord, assigns and removes lead access, and sees proposals, referral counts, votes, and receipts across all chapters. |
| SDF reviewer | Receives milestone updates through an agreed handoff. Reviewer access and delivery method are pilot decisions. |

The Head adds a lead by Discord username. Resolve the username to an account in the pilot server and use the stable Discord account ID for permissions. Provision one Testnet child wallet per authorized lead after their first successful Discord sign-in, and reuse it across repeat sign-ins. A lead can sign only for a chapter that grants them active access. Bind each funded project to the approved builder’s Discord ID through a verified activation flow. Builder intake and milestone reporting work without a wallet. Apply access checks on the server for every private record, form edit, vote, referral, and update.

## Required workflows

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| R1 | Maintain a chapter directory and invite leads by Discord username with an optional email address. | Instawards supports Discord-first delivery with email fallback, email only, and both. An emailed claim link for a lead outside the pilot server grants access after they sign in with the exact invited account. An uninvited or removed account loses staff access. The Head can see every chapter. |
| R2 | Give each chapter a shareable Instawards intake form. Let its lead edit the title, instructions, and chapter-specific questions. Capture the proposed Stellar sprint and preserve the submitted form version. | A submission appears in the originating chapter queue and the head’s register, even if the lead takes no action. The builder gets a stable receipt ID. Editing a form preserves existing submissions. |
| R3 | Give chapter leads a shared project review queue. Allow voting across geographies and recusal for conflicts of interest. | A lead can vote on a project from another country. A lead has one current vote per project, revisions are recorded, and recusals are visible separately from support totals. |
| R4 | Let local leads select projects and sign referrals with a rationale using their individual Blockradar child wallets. Support repeat referrals and follow-ons across intake periods. | Two leads in one chapter have distinct signers. Repeat login reuses each wallet. Verify the exact proposal version and rationale against the active lead’s assigned wallet. The head can see who referred each project and the count per chapter and period. |
| R5 | Record receipt hashes on Stellar Testnet during the pilot while storing application and referral details in the central database. | An authorized reviewer can recompute the hash from the corresponding record and verify the confirmed ledger anchor. Pending or failed anchors display their status. The central record and its signed evidence remain available after a Testnet reset. |
| R6 | Let the originating chapter lead or Head record the verified SDF decision and open the private builder portal. Give the builder a separate form for funded project updates. | The decision reference and recording account are retained. The assigned builder can sign in with Discord, save a private draft, and submit updates with milestone notes and evidence links. Another builder cannot read the record. |
| R7 | Deliver submitted milestone updates for SDF review and track their delivery state. | The chosen handoff delivers the correct update to an authorized reviewer and distinguishes a draft, a submitted update, and confirmed delivery. Retrying a failed handoff does not duplicate the update. |
| R8 | List selected projects publicly by their existing referral month. Update the listing when an SDF award is recorded. | Anyone can view the name, chapter, category, and selected or funded status. A later award stays in the original selection batch. |

## Records and operating rules

- Run the pilot API on Cloudflare Workers and store chapter memberships, form versions, proposals, votes, referrals, funded project access, milestone updates, and receipts in D1. Changes to signed or submitted records create a new version. Use R2 only if the pilot needs file uploads. [D1 Worker binding](https://developers.cloudflare.com/d1/worker-api/d1-database/)
- Treat a cross-chapter vote as advice for a referral. When ZK voting is enabled, require the verified on-chain tally before recording a selection. If voting is paused, projects with an active ZK round still require a verified tally. Record the referring lead, project version, rationale, chapter, and timestamp with the signature. Track actual referral counts by month.
- Keep Discord IDs, builder contact details, unpublished applications, rationales, and evidence links off-chain. Publish the digest and the opaque receipt metadata needed for verification on-chain. Save the signed record, proof, and transaction reference off-chain. Stellar Testnet resets on a regular cadence. [Stellar networks](https://developers.stellar.org/docs/networks)
- Require the lead to confirm the referral in their authenticated session, and save that approval alongside the resulting Blockradar signature. The provider signature identifies the assigned address. The workspace audit record identifies the Discord account that approved the exact referral. [Blockradar signing](https://docs.blockradar.co/en/essentials/signing)

## Pilot decisions and success measures

Confirm which chapters will participate, who can activate a funded project from a verified SDF decision, how SDF will receive milestone updates, and what receipt information can be shared. Define the scope of public verification before publishing any builder records.

Measure whether builders can find the correct chapter form, whether submissions arrive with receipts and appear in the head’s register, how many referrals have valid signatures, and whether funded builders can submit a milestone update and confirm it reached the agreed destination. Collect feedback from participating chapters and builders before expanding access.

## Encrypted chapter voting

### Outcome

Give chapter leads a private way to cast cross-chapter advisory votes and give reviewers a result they can verify on Stellar. Keep the existing intake, signed chapter referral, and funded project workflows. SDF makes final award decisions.

### What we can reuse from zkBallot

The MIT-licensed project demonstrates Merkle membership proofs, a frozen eligibility root, a proposal-specific nullifier that blocks duplicate votes, and Soroban proof verification. Its binary vote is a public input and its live tally updates as votes arrive. Instawards uses those eligibility and replay protection patterns with three encrypted choices, replaceable ballots, and a verified aggregate after close. [zkBallot source at the reviewed revision](https://github.com/maixuancanh/zkballot/tree/1c2688ffb6f20b28e911a90bee5afa7fa3f0c4c0) · [Reference ballot circuit](https://github.com/maixuancanh/zkballot/blob/1c2688ffb6f20b28e911a90bee5afa7fa3f0c4c0/circuits/ballot/src/main.nr)

The implementation uses Groth16 over BN254 and verifies actual proofs in deployed Soroban Wasm. A synthetic Testnet round verified six encrypted submissions from five voters and finalized 1 Support, 2 Needs more review, and 2 Recuse after close. [Stellar Groth16 example](https://github.com/stellar/soroban-examples/tree/main/groth16_verifier) · [Confirmed Testnet transactions](../contracts/zk-voting/testnet.json)

### Requirements

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| ZK1 | Enroll eligible chapter leads through Discord. The browser creates and holds a random voting secret. Worker and D1 enforce one credential per eligible Discord account for the round. Freeze and publish a reviewable eligibility snapshot before voting opens. | A lead with memberships in two chapters still gets one credential. A lead from another country can vote. An uninvited account cannot enroll or use a proof from a different round. |
| ZK2 | Freeze the project version, opening and closing times, eligibility root, proof verifier, and tally policy for each ballot. | A vote for one project version fails against a different version, deployment, or round. Changes to a project require a new ballot. The UI shows the exact version under review. |
| ZK3 | Support **Support**, **Needs more review**, and **Recuse**. Encrypt the choice in the browser and prove eligibility and correct encryption in Soroban. | A plain vote choice appears in neither calldata nor events, relay logs, or D1. The contract rejects malformed proofs, invalid choices, proof replay, and ballots outside the window. |
| ZK4 | Count one current ballot per lead per project and round. Use a project-scoped nullifier derived from the private credential and a proof-bound revision number. | Revisions replace the previous encrypted ballot. Older revisions and concurrent duplicates cannot count twice. Revisions to the same ballot are linkable by their nullifier. Separate project ballots use different nullifiers. |
| ZK5 | Verify the aggregate tally after close. The Head sees the three totals where the publication threshold is met. Treat the result as advice for the originating chapter’s separate signed referral. | A third party can reproduce the accepted ballot set and verify the aggregate result on Stellar. An altered aggregate, incorrect decryption proof, premature result, or result below the publication threshold is rejected. Recusals are reported separately from support and review totals. |
| ZK6 | Give voters a receipt with submission status and an on-chain reference. Sponsor transactions with an app relayer. | A lead can prove their ballot was recorded without revealing the choice. The public transaction uses the relayer account. An interrupted request can be retried without changing the result. |
| ZK7 | Keep the enrollment record and proposal details in D1. Keep voting secrets on the client. Keep Discord IDs, chapter membership, application text, and individual choices out of proof public inputs and ledger events. | A privacy review covers ledger data, relayer logs, browser persistence, and small voter cohorts. It documents timing correlation and the degree of access held by the tally trustees. |

### Proposed pilot policy

- Use one ballot per eligible lead per project, regardless of geography or chapter memberships. Freeze the voter list when the round opens. Staff access revokes immediately. Future voting rounds use the updated eligibility list. For a serious compromise during an open round, cancel and restart it with a new snapshot and a visible reason.
- Use encrypted choices and verifiable threshold decryption of the aggregate. A proposed pilot starts with independent trustees, two of three approvals, and at least five accepted ballots before publishing a project result. These are pilot policy choices. The quorum, trustee independence, and public versus staff-only release policy need program confirmation before testing with real projects. Any aggregate published on Stellar is publicly readable.
- Separate Discord enrollment from relaying ballots. Send a proof and ciphertext through the relay without attaching the lead’s account or referral wallet. Minimize correlation through request metadata and document the remaining timing and small-cohort risks.

### Delivery

1. Reproduce the reference flow using synthetic data. Prove a genuine private witness and verify the exact compiled circuit on Stellar Testnet. Measure proving time on desktop and mobile, fees, and Soroban resource use. Exercise tampered proofs with the real verifier.
2. Build the three-choice encrypted ballot, revision handling, and verifiable close-time tally. Use a separate Soroban ballot contract so its verification key and results are versioned independently from the receipt registry.
3. Run a synthetic five-voter round across multiple chapters. Verify replay rejection, recusal, vote revision, withheld publication below threshold, independent tally verification, and restoration or cancellation after a simulated Testnet reset.
4. Run one approved chapter round alongside the existing advisory process. Obtain review of the circuit, verifier integration, trustee controls, and privacy claims before using real results for chapter decisions.

The deployed synthetic contract uses two of two trustees and test verification keys. The proposed two-of-three policy remains open. Real chapter voting is disabled in the public workspace until a verified proof setup, trustee policy, and participant round are approved. [P1–P12 and ZK task tracker](TASKS.md) · [Operator setup](../pilot/README.md#encrypted-voting)

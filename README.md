# Instawards Chapter Workspace

A self-hostable **public good project for the Stellar ecosystem**. Builders can find a participating Ambassador Chapter’s application form, submit a project, and keep a receipt. Chapter Leads record recommendations and track funded projects. The Head of Chapters can review activity across chapters.

[Live pilot](https://instawards-pilot.essie-312.workers.dev) · [Video walkthrough](https://youtu.be/VWMU9GZpWjI) · [Official Instawards rules](https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules)

The workspace is an independent pilot. Under the programme rules, local Chapter Leads may make application opportunities available and refer projects. The Stellar Development Foundation (SDF) makes final award decisions and handles disbursements. [Official Instawards rules](https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules)

## Why this exists

The project began with a builder’s firsthand experience of being asked to share part of a potential award by someone who claimed they could secure a slot. When application links and referrals circulate in private messages, builders can struggle to tell who can receive a proposal, whether the chapter received it, and who can make a funding decision.

A chapter-managed application link gives builders a way to apply directly. A receipt records the version they sent, and a documented recommendation makes it possible to see what the chapter referred and why. These records support chapter-led review and give programme administrators a consistent view across participating chapters.

## How it works

1. **Find a chapter and submit.** A builder opens a participating chapter’s form, signs in with Discord, and submits a proposal. The workspace saves the form version and issues a receipt. With Testnet anchoring configured, the receipt gains a chain reference after the transaction is confirmed.
2. **Review and refer.** A Chapter Lead manages the chapter’s intake and records a recommendation with a rationale. Eligible leads can participate in cross-chapter advisory review. The originating chapter records the referral. The Head of Chapters can review submissions and referrals across chapters.
3. **Record the outcome.** The public listing groups projects by month. **Selected** means the chapter recorded a referral. **Funded** means an authorized staff member recorded a confirmed SDF award reference.
4. **Track funded work.** A recorded award unlocks the funded project portal for the original applicant’s Discord account. The builder can draft and submit milestone updates with evidence. The Head can export the submitted update for delivery through the agreed channel and record the reviewer’s acknowledgment.

| Capability | Implementation status |
| --- | --- |
| Chapter directory, versioned forms, and builder receipts | Available in the workspace |
| Discord sign-in, chapter-scoped roles, and lead invitations | Available. Discord DMs and email delivery require configuration. |
| Recommendations, public listings, and funded project updates | Available in the workspace |
| On-chain intake and signed referral commitments | Optional Stellar Testnet integration with synthetic transaction evidence |
| Encrypted advisory voting and aggregate tally | Experimental on Stellar Testnet with a reproduced sample round |
| Authoritative Soroban submission registry, dedicated compliance workflows, and institutional handover | Proposed |

## Technical architecture

[![Architecture showing the browser, Worker, D1, Discord, optional email and Blockradar integrations, and the Soroban receipt and voting contracts](docs/architecture.png)](docs/architecture.png)

- **Cloudflare Workers and D1** serve the application, enforce roles, and store the full applications, referral rationales, and milestone updates. Discord OAuth2 with S256 PKCE supplies the sign-in identity. Workspace grants determine access.
- **Soroban receipt registry** records salted commitments for exact versions of applications and referrals. An authorized holder with the record and its proof bundle can recompute the commitment and check it against Stellar Testnet. The ledger records the commitment, its signer, and the recording ledger. Application contents stay in D1. [Receipt architecture](docs/SOROBAN.md) · [Testnet receipt deployment](contracts/receipt-registry/testnet.json)
- **Chapter forms and lead invitations** use native intake fields adapted from Formloom. The Worker can send lead invitations by Discord DM, email, or both. The optional Blockradar integration signs Testnet referrals using a chapter lead’s assigned signing address. [Worker operations and Formloom attribution](pilot/README.md#chapter-intake)

### Zero-knowledge advisory voting

[![Voting architecture showing enrollment, browser-side encryption and proof generation, Soroban verification, and post-close tallying](docs/zk-voting-architecture.png)](docs/zk-voting-architecture.png)

1. **Enroll eligible leads.** Each lead signs in with Discord and registers a commitment to a credential generated on their device. The Head freezes the roster and opens a round with its eligibility root on Stellar.
2. **Cast or revise a ballot.** The browser encrypts **Support**, **Needs more review**, or **Recuse** and creates a Groth16 proof of eligibility and ballot validity. It sends the proof and encrypted ballot to the relay without the Discord session cookie. Soroban uses a project-specific nullifier to accept one current ballot per eligible lead and retain the latest valid revision.
3. **Verify the aggregate.** After the round closes, both trustees provide decryption-share proofs. Soroban verifies the published aggregate. The advisory tally informs review. The chapter’s signed referral is recorded separately.

**Testnet privacy limits.** In single-operator custody, one operator holds both trustee keys and can decrypt individual ballots. The workspace discloses this before enrollment. Production use would require independently verified setup contributions for both circuits, separate trustee custody, and a security review. [ZK setup and assumptions](zk-voting/README.md) · [Synthetic Testnet round and transaction hashes](contracts/zk-voting/testnet.json)

## Try the sample workspace

Run the bundled demo from the repository root. It uses sample accounts and data in the browser.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open [http://localhost:8080](http://localhost:8080).

## Run your own workspace

Use Node.js 22 or later, npm, and your own Discord developer application. The local Worker uses a local D1 database. [Discord Developer Portal](https://discord.com/developers/applications)

1. Install the dependencies, build the browser bundles, and copy the configuration templates.

   ```sh
   npm ci
   npm run build:signin
   npm run build:globe
   npm run build:zk-ballot
   cp pilot/wrangler.example.jsonc pilot/wrangler.local.jsonc
   cp pilot/.dev.vars.example pilot/.dev.vars
   ```

2. Add `http://localhost:8787/auth/discord/callback` under **OAuth2 → Redirects** in your Discord application. In `pilot/.dev.vars`, set the three values below. Keep the numeric IDs quoted as strings. Discord Developer Mode lets you copy the first administrator’s user ID. The sign-in flow requests the `identify` scope. [Discord OAuth2](https://docs.discord.com/developers/topics/oauth2)

   ```dotenv
   PILOT_ORIGIN="http://localhost:8787"
   DISCORD_CLIENT_ID="YOUR_DISCORD_APPLICATION_ID"
   PILOT_ADMIN_DISCORD_ID="YOUR_ADMIN_DISCORD_USER_ID"
   ```

3. Apply the migrations and start the local Worker.

   ```sh
   npx --yes wrangler@4.170.0 d1 migrations apply instawards-workspace --local --config pilot/wrangler.local.jsonc
   npx --yes wrangler@4.170.0 dev --local --port 8787 --config pilot/wrangler.local.jsonc
   ```

4. Open [http://localhost:8787](http://localhost:8787), sign in as the first Head of Chapters, and create a chapter under **Chapters & leads**. Configure an invitation channel to add a lead, then try the chapter link with a separate builder account. [Invitation setup](pilot/README.md#chapter-lead-invitations)

Wrangler also accepts `pilot/.env` in place of `pilot/.dev.vars`. Keep the file beside the Wrangler config and put deployment secrets in Cloudflare Worker secrets. [Environment template](pilot/.dev.vars.example) · [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

### Deploy to Cloudflare

1. Authenticate Wrangler, create a D1 database in your account, and copy the deployment template.

   ```sh
   npx --yes wrangler@4.170.0 login
   npx --yes wrangler@4.170.0 d1 create instawards-workspace
   cp pilot/wrangler.example.jsonc pilot/wrangler.selfhosted.jsonc
   ```

2. Set your Worker name, D1 database name and ID, `DISCORD_CLIENT_ID`, and `PILOT_ADMIN_DISCORD_ID` in `pilot/wrangler.selfhosted.jsonc`. Set `PILOT_ORIGIN` to your Worker’s HTTPS origin and register that exact origin followed by `/auth/discord/callback` in Discord.
3. Apply the migrations and deploy. Substitute your database name if you chose a different one.

   ```sh
   npx --yes wrangler@4.170.0 d1 migrations apply instawards-workspace --remote --config pilot/wrangler.selfhosted.jsonc
   npx --yes wrangler@4.170.0 deploy --config pilot/wrangler.selfhosted.jsonc
   ```

| Optional integration | Configuration guide |
| --- | --- |
| Discord lead lookup and DMs | Set `DISCORD_PILOT_GUILD_ID` and the `DISCORD_BOT_TOKEN` secret. [Bot and invitations](pilot/README.md#chapter-lead-invitations) |
| Cloudflare lead invite emails | Bind `INVITE_EMAIL`, set `INVITE_EMAIL_FROM`, and store `LEAD_INVITE_TOKEN_SECRET`. [Email sender setup](pilot/README.md#chapter-lead-invitations) |
| Stellar Testnet receipt anchoring | Set `STELLAR_TESTNET_CONTRACT` and use a funded `STELLAR_TESTNET_WRITER_SECRET`. [Contract deployment](pilot/README.md#stellar-testnet) |
| Blockradar Testnet referral signing | Set `BLOCKRADAR_TESTNET_WALLET` and `BLOCKRADAR_TESTNET_KEY`, and register `/api/webhooks/blockradar`. [Wallet and webhook setup](pilot/README.md#blockradar-webhook) |
| Encrypted Testnet voting | Set `STELLAR_ZK_TESTNET_CONTRACT`, `STELLAR_ZK_TESTNET_OPERATOR_SECRET`, and `STELLAR_ZK_TESTNET_RELAY_SECRET`. Serve the matching `ballot.wasm` and `ballot.zkey` under `dist/zk/`, then enable `STELLAR_ZK_BALLOTS_ENABLED`. [Voting deployment](pilot/README.md#encrypted-voting) |

The deployment template runs a scheduled job every minute to process configured invitation and receipt queues. Use `wrangler secret put NAME --config pilot/wrangler.selfhosted.jsonc` to add runtime secrets.

### Verify the setup

```sh
npm run test:pilot-auth
```

The suite uses in-memory SQLite and simulated Discord responses. For a hosted check, sign in as the Head, invite a lead, submit a sample application, and record a sample referral and award reference. If you enable Testnet voting, rehearse with at least five eligible leads and verify the tally against your own contract. [Worker verification guide](pilot/README.md#verification)

## Roadmap

- **Make Soroban authoritative for submissions.** Record public form versions, submission identifiers, timestamps, commitments, and allowed status transitions on-chain. Add wallet-authorized submissions so independent clients can use the same registry. Encrypt private application data for storage with independent operators and give builders a portable copy. Rehearse migration and Testnet recovery before making D1 an optional, rebuildable read cache.
- **Make verification easier.** Build a receipt verifier that works without a workspace account and an indexer that can rebuild public project listings from Stellar state and events.
- **Strengthen voting operations.** Rehearse independently contributed setup ceremonies, separate trustee custody, and tally recovery with participating chapters.
- **Design compliance tools with programme administrators.** Explore conflict-of-interest and referral compensation disclosures, a chapter allocation register, confidential reporting, team membership history, administrative audit logs, and reports that help reviewers identify patterns across chapters.
- **Validate an institutional pilot.** Invite a small group of authorised Chapter Leads to try the full workflow with sample data. Review permissions, data protection, contracts, and recovery before any institutional handover. Handover would place the domain, hosting, data, Discord application, and contract administration under programme control.

## Contributing

Good starting points include the independent receipt verifier, a public indexer with resumable ingestion, keyboard and screen-reader testing, and translated builder instructions. Other proposals include chapter intake deadlines and calculating funded update deadlines from confirmed receipt of payment, with an override for the agreed project plan.

Open an issue or pull request describing the change and how to verify it. [GitHub issues](https://github.com/JUSTICEESSIELP/Instaawards/issues) · [Product requirements](docs/PRD.md) · [Task tracker](docs/TASKS.md)

## Maintainer

Created and maintained by [@JUSTICEESSIELP](https://github.com/JUSTICEESSIELP).

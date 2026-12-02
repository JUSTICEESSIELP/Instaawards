# Instawards Chapter Workspace

Instawards Chapter Workspace is a **public good project for the Stellar ecosystem**. It provides a self-hostable workspace for chapter applications, referrals, and funded project updates. Builders find their chapter’s form and get a receipt. Chapter leads manage intake and make recommendations. The Head of Chapters can review submissions across chapters, and the public can see which projects were selected and which awards were confirmed. The Stellar Development Foundation (SDF) makes the final award decision. [Instawards Official Rules](https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules)

Created and maintained by [@JUSTICEESSIELP](https://github.com/JUSTICEESSIELP).

## Why it exists

The project began after a builder pursuing an Instaward was asked to share part of a potential award by someone who claimed they could secure a slot. The experience showed why builders need a chapter-managed application link and a way to verify that their submission reached the chapter. The workspace gives each chapter a shareable form and each applicant a receipt.

## Technical architecture

[![Instawards architecture showing the browser, Cloudflare, Discord, Blockradar and Stellar Testnet](docs/architecture.png)](docs/architecture.png)

D1 stores full applications, referral rationales, and private milestone updates. The receipt contract stores commitments for applications and referrals.

### How ZK voting works today

[![ZK voting architecture from Discord enrollment to browser-side encryption, Soroban proof verification, trustee shares, and the public tally](docs/zk-voting-architecture.png)](docs/zk-voting-architecture.png)

1. **Enrollment.** A lead signs in with Discord and registers a commitment to a credential generated on their device. D1 keeps the enrollment record. The Head freezes the list and opens the round on Stellar with its eligibility root.
2. **Encrypted ballot.** The browser encrypts the choice and creates a Groth16 proof of eligibility and ballot validity. It sends the ciphertext, proof, project-specific nullifier, and revision to the relay. The request carries no Discord session cookie. Soroban verifies the proof and keeps the latest valid revision for that nullifier.
3. **Aggregate tally.** After voting closes, two trustee decryption proofs let the contract check the aggregate tally. In the single-operator Testnet pilot, one operator holds both keys and can decrypt individual ballots. The portal discloses this before enrollment. [ZK implementation notes](zk-voting/README.md) · [Verified Testnet tally](https://stellar.expert/explorer/testnet/tx/e22624c614a7758b103174ed354cedd70eb979e2e89fd6f3f159d033585c1a94)

## Roadmap

### Move the submission register from D1 to Soroban

D1 is the source of truth for project submissions today. The goal is to make Soroban authoritative for form versions, submission IDs, timestamps, commitments, and permitted status changes. An independent client should be able to submit and verify a project without the original Worker or D1 database.

1. **Define the on-chain records.** Prototype versioned chapter forms and a submission registry. Start with compact fields approved for public visibility. Benchmark writes and reads on Testnet with realistic application sizes. Plan for storage expiry and archival recovery. [Soroban storage](https://developers.stellar.org/docs/learn/fundamentals/contract-development/storage)
2. **Give builders a direct write path.** Let builders authorize submissions from their own wallets. Have Soroban enforce chapter permissions and form versions. Offer a fee-paying relay for convenience, with signed requests that any compatible relay can submit.
3. **Protect private submissions.** Encrypt private forms and attachments on the client and store them with multiple independent operators. Record their versioned commitments on Soroban. Give builders a portable copy and a way to verify and recover it. Keep decryption keys with authorized recipients.
4. **Migrate and verify.** Reconcile existing D1 records with contract entries in a Testnet rehearsal. Preserve original receipts and record which ledger imported each entry. Build an indexer that can recreate the public register from contract state and events. Once proven, make D1 an optional, rebuildable read cache. Move administrative permissions to chapter-controlled signer grants so updates don’t depend on a single Worker credential. [Stellar indexing guides](https://developers.stellar.org/docs/data/indexers/build-your-own)

## Contribute

The following are proposed improvements. If you’d like to work on one, open an issue or pull request and describe how to verify the change. [GitHub issues](https://github.com/JUSTICEESSIELP/Instaawards/issues)

| Improvement | A first contribution |
| --- | --- |
| Soroban submission registry | Prototype versioned forms, wallet-authorized submissions, and contract-enforced status changes on Testnet. |
| Independent receipt verifier | Read an intake or referral proof and verify its commitment against Stellar without signing in to the workspace. |
| Public batch indexer | Rebuild the same public batch listing from Stellar events in a fresh database, including a test for resuming after an interruption. |
| ZK privacy and trustee operations | Improve the ceremony and trustee workflow so independent trustees can keep their keys separately. Add end-to-end tests for replacement ballots, invalid proofs, and tally recovery. |
| Deadlines and payment verification | Add per-chapter application deadlines. Set a funded update’s default due date to 30 days after verified receipt of payment, with an override for the agreed project plan. |
| Accessibility and translations | Test application, voting, and milestone forms with a keyboard and screen reader. Translate the builder instructions for participating chapters. |
| Self-hosting and recovery | Test deployment in a fresh account and document how to restore a workspace or recover from a Stellar Testnet reset. |

## Try the sample workspace

From the repository root, serve the bundled frontend and open `http://localhost:8080`. The sample workspace runs in the browser with demo accounts and data.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

## Run your own workspace

Use Node.js 22 or later, npm, and your own Discord developer application. Local D1 runs on your machine. Cloudflare account access is needed when you deploy. [Discord Developer Portal](https://discord.com/developers/applications)

1. Install dependencies, build the browser bundles, and copy the examples.

   ```sh
   npm ci
   npm run build:signin
   npm run build:globe
   npm run build:zk-ballot
   cp pilot/wrangler.example.jsonc pilot/wrangler.local.jsonc
   cp pilot/.dev.vars.example pilot/.dev.vars
   ```

2. In Discord’s **OAuth2 → Redirects**, add `http://localhost:8787/auth/discord/callback`. In `pilot/.dev.vars`, set `DISCORD_CLIENT_ID` to your application ID and `PILOT_ADMIN_DISCORD_ID` to the numeric Discord user ID of your first Head of Chapters. You can copy the user ID with Discord Developer Mode. The app uses Discord’s `identify` scope and S256 PKCE for the code exchange. [Discord OAuth2](https://docs.discord.com/developers/topics/oauth2)

3. Apply the migrations to local D1 and run the Worker.

   ```sh
   npx --yes wrangler@4.170.0 d1 migrations apply instawards-workspace --local --config pilot/wrangler.local.jsonc
   npx --yes wrangler@4.170.0 dev --local --port 8787 --config pilot/wrangler.local.jsonc
   ```

4. Open `http://localhost:8787` and sign in as the configured Head. Create your first chapter under **Chapters & leads**. Enable Discord bot invites or email invitations before adding leads through that screen. Open the chapter link with a separate builder account to test an application and receipt. [Invitation setup](pilot/README.md#chapter-lead-invitations)

The local template is [pilot/.dev.vars.example](pilot/.dev.vars.example). Wrangler can also read `pilot/.env` if you use that file in place of `pilot/.dev.vars`. Keep the file beside the Wrangler config. Both local secret formats are ignored by Git. [Cloudflare environment variables](https://developers.cloudflare.com/workers/configuration/environment-variables/)

## Deploy to Cloudflare

1. Run the commands below to authenticate and create a D1 database in your account. Copy the database ID from the output.

   ```sh
   npx --yes wrangler@4.170.0 login
   npx --yes wrangler@4.170.0 d1 create instawards-workspace
   cp pilot/wrangler.example.jsonc pilot/wrangler.selfhosted.jsonc
   ```

2. In `pilot/wrangler.selfhosted.jsonc`, set the Worker name, D1 database name and ID, `DISCORD_CLIENT_ID`, and `PILOT_ADMIN_DISCORD_ID`. Replace `PILOT_ORIGIN` with your Worker’s HTTPS origin, such as `https://instawards-workspace.your-subdomain.workers.dev`. Add the matching `/auth/discord/callback` URL in your Discord application.
3. Apply the D1 migrations and deploy your configuration.

   ```sh
   npx --yes wrangler@4.170.0 d1 migrations apply instawards-workspace --remote --config pilot/wrangler.selfhosted.jsonc
   npx --yes wrangler@4.170.0 deploy --config pilot/wrangler.selfhosted.jsonc
   ```

Use your own database name in those commands if you chose a different one. For CI, authenticate Wrangler with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the deployment environment. Add optional runtime secrets with `wrangler secret put NAME --config pilot/wrangler.selfhosted.jsonc`. The one-minute scheduled job processes invitations and on-chain receipt work when their integrations are configured. [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

## Optional integrations

Non-secret configuration goes in Wrangler’s `vars`. Put secrets in your local environment file or in Cloudflare Worker secrets when deployed.

| Feature | Runtime variables and bindings |
| --- | --- |
| Discord lead lookup and DMs | `DISCORD_BOT_TOKEN` (secret). Set `DISCORD_PILOT_GUILD_ID` to the Discord server ID, especially if the bot is in more than one server. |
| Lead invite emails | `INVITE_EMAIL` binding, `INVITE_EMAIL_FROM`, and `LEAD_INVITE_TOKEN_SECRET` (secret, 64 hex characters). |
| Stellar Testnet receipt anchors | `STELLAR_TESTNET_CONTRACT` and `STELLAR_TESTNET_WRITER_SECRET` (secret for a funded Testnet account). |
| Blockradar Testnet referral signing | `BLOCKRADAR_TESTNET_WALLET` and `BLOCKRADAR_TESTNET_KEY` (secret). Register your Worker’s `/api/webhooks/blockradar` URL. |
| Stellar Testnet encrypted voting | `STELLAR_ZK_BALLOTS_ENABLED`, `STELLAR_ZK_TESTNET_CONTRACT`, and `STELLAR_ZK_TESTNET_RELAY_SECRET` (secret). Serve that contract’s matching `ballot.wasm` and `ballot.zkey` under `dist/zk/`. Add `STELLAR_ZK_TESTNET_OPERATOR_SECRET` (secret) for Head-managed on-chain actions. `STELLAR_ZK_CUSTODY_MODE=single-operator` enables the custody disclosure when one operator holds both trustee keys. |

For bot installation, email setup, Blockradar wallet setup, contract deployment, and trustee proofs, see the [Worker operations guide](pilot/README.md) and [ZK setup guide](zk-voting/README.md). The chapter forms already include the adapted Formloom intake code. [Formloom attribution](pilot/README.md#chapter-intake)

## Verify your setup

```sh
npm run test:pilot-auth
```

The tests use local SQLite and simulated Discord responses. For a hosted check, sign in as the Head, invite a lead, and submit a sample application as a builder. If you enable Testnet voting, rehearse with at least five eligible leads and verify the tally against your own contract.

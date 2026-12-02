# Instawards Chapter Workspace

Instawards Chapter Workspace is a self-hostable pilot for chapter applications, referrals, and funded project updates on Stellar. Builders find their chapter’s form and get a receipt. Chapter leads manage intake and make recommendations. The Head of Chapters can review submissions across chapters, and the public can see which projects were selected and which awards were confirmed. The Stellar Development Foundation (SDF) makes the final award decision. [Instawards Official Rules](https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules)

## Why it exists

The project began after a builder pursuing an Instaward was asked to share part of a potential award by someone who claimed they could secure a slot. The experience showed why builders need a chapter-managed application link and a way to verify that their submission reached the chapter. The workspace gives each chapter a shareable form and each applicant a receipt.

## Technical architecture

```mermaid
flowchart LR
    Builder["Builder"] --> Portal
    Leads["Chapter leads"] --> Portal
    Head["Head of Chapters"] --> Portal
    Public["Public viewers"] --> Portal
    Portal["Browser workspace<br/>Intake, review, milestones, and public batches"]

    subgraph Cloudflare["Cloudflare"]
        Worker["Worker<br/>API, access checks, and scheduled jobs"]
        D1[("D1<br/>Submissions, roles, receipts, and milestones")]
    end

    Discord["Discord<br/>OAuth2 and bot invitations"]
    Email["Cloudflare Email Sending<br/>Optional lead invitations"]
    Blockradar["Blockradar Testnet<br/>Optional chapter lead wallet signing"]

    subgraph Stellar["Stellar Testnet · optional"]
        Registry["Soroban receipt registry"]
        Voting["Soroban ZK ballot contract"]
    end

    Portal <-->|HTTPS and browser-generated ballot proofs| Worker
    Worker <-->|Role checks and workspace records| D1
    Worker <-->|Sign-in and bot messages| Discord
    Worker -->|Email invites| Email
    Worker <-->|Child wallet signatures and webhookno s| Blockradar
    Worker -->|Receipt commitments| Registry
    Worker <-->|Encrypted ballots and verified tallies| Voting
```

D1 stores full applications, referral rationales, and private milestone updates. The receipt contract stores commitments for applications and referrals. With ZK voting enabled, the browser encrypts each choice and generates its proof before sending the ballot through the relay. The voting contract verifies proofs and records the aggregate tally.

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

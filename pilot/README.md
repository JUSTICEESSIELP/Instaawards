# Instawards Worker operations

Follow the [repository setup guide](../README.md#run-your-own-workspace) to run or deploy an independent instance. The Cloudflare Worker serves the workspace and the Discord authorization callback on the same origin. D1 holds sessions, access grants, chapters, intake forms, applications, referrals, votes, and milestone updates.

## Discord configuration

Under **OAuth2 → Redirects**, register your `PILOT_ORIGIN` followed by `/auth/discord/callback`. The Worker requests the `identify` scope and uses S256 PKCE for the authorization code exchange. It uses the Discord identity to create its own HTTP-only session and checks current grants on every workspace request. [Discord OAuth2](https://docs.discord.com/developers/topics/oauth2)

Configure `PILOT_ADMIN_DISCORD_ID` as a Worker runtime variable with the first Head of chapters’ Discord User ID. The Head can add chapters and grant chapter lead access. The Head or a lead from the referring chapter can choose **Record confirmed SDF award** after verifying the award and enter the agreed reference. The portal grants milestone access to the original applicant’s Discord account and updates the public listing. The Head can download a submitted milestone from project activity and record the authorized reviewer’s acknowledgment after delivery through the agreed channel.

## Verification

Run `npm run test:pilot-auth` with Node.js 22 or later. Tests use in-memory SQLite and mocked Discord responses to exercise the OAuth callback, session expiry, current grants, and authorization for workspace reads and writes. Complete a sign-in with the designated Discord account to verify the app’s registered redirect and Head of chapters access.

## Chapter lead invitations

Under **Bot** in [your Discord application](https://discord.com/developers/applications), configure a bot and get its token. Under **Installation**, enable **Guild Install** with the `bot` scope and use the installation link to add it to the server your chapter leads share. Copy the server ID into `DISCORD_PILOT_GUILD_ID`. Store the token as a Worker secret named `DISCORD_BOT_TOKEN`, or set it in `pilot/.dev.vars` for local development. The Worker uses Discord’s REST API to find members and send DMs. [Discord member search](https://docs.discord.com/developers/resources/guild#search-guild-members)

```sh
npx --yes wrangler@4.170.0 secret put DISCORD_BOT_TOKEN --config pilot/wrangler.selfhosted.jsonc
```

The Head enters the lead’s Discord username, with an optional `@`, and can add an email address. The Worker searches for the exact username in the pilot server and saves the returned account ID. If the bot joins multiple servers, set `DISCORD_PILOT_GUILD_ID` to the pilot server’s ID. The default delivery method tries Discord first and falls back to email when Discord cannot send. The Head can also choose email only or both channels. The Worker processes the delivery queues each minute and **Chapters & leads** shows their status.

For a lead outside the Discord server, the email contains a single-use link that expires after seven days. The lead signs in with the invited Discord username to activate chapter access. The Head can cancel the email invite before it is accepted. Cloudflare’s Free plan limits email sending to verified recipients. [Cloudflare Email Service](https://developers.cloudflare.com/email-service/)

To enable email, onboard your sending domain under **Cloudflare → Email Service → Email Sending**. Add this top-level `send_email` entry to your Wrangler config using your verified sender address. Set `INVITE_EMAIL_FROM` in `vars` to the same address. Use `openssl rand -hex 32` to generate the persistent Worker secret `LEAD_INVITE_TOKEN_SECRET` that signs invitation links. [Cloudflare Email Sending setup](https://developers.cloudflare.com/email-service/get-started/send-emails/)

```json
{
  "send_email": [
    { "name": "INVITE_EMAIL", "allowed_sender_addresses": ["invites@example.org"] }
  ]
}
```

## Chapter intake

Each chapter gets a built-in application link. Its lead can edit the title and instructions and add or reorder up to eight chapter-specific questions in **Intake forms**. Questions can use short text, long text, web links, or dropdowns. Instawards saves the application with its form version and issues the builder a receipt. The field model and answer validation adapt Formloom's MIT-licensed implementation. [Reviewed Formloom source](https://github.com/arjunkshah12345-hash/formloom/tree/5e8b0f1e27570c0b500d2d8c8ac658911eb6c10d) · [MIT license](FORMLOOM-LICENSE)

## Blockradar webhook

Create a Stellar Testnet master wallet in your Blockradar account. Copy its wallet ID and API key from the wallet settings. Set `BLOCKRADAR_TESTNET_WALLET` to the wallet ID in Wrangler `vars` and set `BLOCKRADAR_TESTNET_KEY` as a Worker secret. [Blockradar authentication](https://docs.blockradar.co/en/api-reference/authentication) · [Get Wallet](https://docs.blockradar.co/en/api-reference/wallet/get-wallet)

Set the wallet’s webhook URL to your `PILOT_ORIGIN` followed by `/api/webhooks/blockradar`. If selecting events, include `signed.success` and `signed.failed`. The Worker verifies the HMAC-SHA512 signature over the original body and keeps signing notifications separate from Stellar RPC confirmation. [Blockradar webhook documentation](https://docs.blockradar.co/en/utilities/webhooks)

## Stellar Testnet

Use the Stellar CLI and Rust’s `wasm32v1-none` target to deploy your own receipt registry. Run these commands from the repository root.

```sh
rustup target add wasm32v1-none
stellar keys generate receipt-admin --network testnet --fund
stellar keys generate receipt-writer --network testnet --fund
stellar contract build --manifest-path contracts/receipt-registry/Cargo.toml --out-dir zk-voting/build/contracts
stellar contract deploy --network testnet --source receipt-admin \
  --wasm zk-voting/build/contracts/instawards_receipt_registry.wasm \
  -- --admin "$(stellar keys address receipt-admin)" --writer "$(stellar keys address receipt-writer)"
```

Set `STELLAR_TESTNET_CONTRACT` in Wrangler `vars` to the new contract ID. Load the writer’s seed as a Worker secret. Keep the administrator in your local Stellar CLI configuration. The scheduled Worker processes intake jobs with the writer and signs referrals through each lead’s funded Blockradar child wallet.

```sh
stellar keys secret receipt-writer | npx --yes wrangler@4.170.0 secret put STELLAR_TESTNET_WRITER_SECRET --config pilot/wrangler.selfhosted.jsonc
```

The [example deployment manifest](../contracts/receipt-registry/testnet.json) contains the pilot’s reference transactions.

The administrator stays in the protected local Stellar configuration. After a lead has signed in, the Worker creates their Testnet child address. Before their first on-chain referral, fund that public address with Testnet XLM and register it on the contract for the chapter. The chapter key is the SHA-256 hex digest of `Instawards Testnet chapter v1:` followed immediately by the chapter’s ID from D1. The administrator calls `set_signer(chapter_key, signer, true)`. To revoke on-chain access, call the same method with `false`. Revoking the workspace grant immediately prevents new referral submissions from that account.

The Worker stores confirmed event proofs by receipt and contract. After a Testnet reset, an operator deploys a new contract, restores the writer and signer grants, and updates `STELLAR_TESTNET_CONTRACT`. The Head can submit `replay-testnet-receipt` with `receipt` and `previousContract` to `/api/workspace`. Replay an intake receipt before its referrals. Earlier confirmation proofs stay in the receipt history.

## Encrypted voting

The [synthetic Testnet evidence](../contracts/zk-voting/testnet.json) records a deployed Soroban contract and confirmed tally. Set up and verify your own proving files and trustee keys before deployment. The contract requires both shares. Anyone with both private keys can decrypt individual archived ballots. Use separate trustee custody for independent operation and agree on a publication policy. The single-operator mode is available for Testnet pilots with disclosed joint custody.

Prepare the ballot and share files using the [ZK setup guide](../zk-voting/README.md#setup-ceremony-workspace). Export each trustee’s public key and activation proof using `trustee-proof.mjs`. Build and deploy the ballot contract with those public keys and the verification keys from the same setup. Substitute your artifact directory and the two public key objects in this example.

```sh
stellar keys generate ballot-operator --network testnet --fund
stellar keys generate ballot-relay --network testnet --fund
stellar contract build --manifest-path contracts/zk-voting/Cargo.toml --out-dir zk-voting/build/contracts
artifacts=zk-voting/build/verified-ceremony
stellar contract deploy --network testnet --source ballot-operator \
  --wasm zk-voting/build/contracts/instawards_zk_voting.wasm \
  -- --admin "$(stellar keys address ballot-operator)" \
  --ballot_vk "$(cat "$artifacts/ballot.vk.hex")" \
  --share_vk "$(cat "$artifacts/share.vk.hex")" \
  --trustee1 '{"x":"TRUSTEE_1_X_HEX","y":"TRUSTEE_1_Y_HEX"}' \
  --trustee2 '{"x":"TRUSTEE_2_X_HEX","y":"TRUSTEE_2_Y_HEX"}'
mkdir -p dist/zk
cp "$artifacts/ballot_js/ballot.wasm" "$artifacts/ballot.zkey" dist/zk/
```

Use the returned contract ID and store the two Stellar wallet seeds as `STELLAR_ZK_TESTNET_OPERATOR_SECRET` and `STELLAR_ZK_TESTNET_RELAY_SECRET`. Keep trustee private scalars on their respective devices.

For an approved Testnet environment, bind `STELLAR_ZK_TESTNET_CONTRACT` to the verified ballot deployment, provision a funded `STELLAR_ZK_TESTNET_RELAY_SECRET`, and run `npm run build:zk-ballot`. Serve the matching proving artifacts as `dist/zk/ballot.wasm` and `dist/zk/ballot.zkey`, then set `STELLAR_ZK_BALLOTS_ENABLED=true`. Use the proving files from the same setup as the contract’s verifying keys. Keep synthetic ceremony keys, signing seeds, and sample projects in an isolated rehearsal environment. [Proof tooling](../zk-voting/README.md)

The Head schedules enrollment and freezes the commitments. Configure the contract administrator’s funded Testnet seed as `STELLAR_ZK_TESTNET_OPERATOR_SECRET` to enable Head-only on-chain actions in the ballot dialog. This signing account must differ from the anonymous relay. After registering each trustee’s public proof, the Head can open the ballot. After close, the Head can copy the public aggregate, publish each trustee’s decryption proof, and finalize the tally on Stellar. The contract requires at least five votes before it will accept trustee shares. For an interrupted round, cancel the ballot on Stellar before recording the cancellation reason and scheduling a replacement. The chapter referral continues through the existing signed workflow.

Set `STELLAR_ZK_CUSTODY_MODE=single-operator` for the Testnet pilot when one operator holds both decryption keys. The workspace discloses that the operator can decrypt individual ballots and requires each lead to acknowledge this when enrolling. Keep both decryption scalars off the Worker. This opt-in mode uses a coordinator setup. Moving to independently held keys requires closing old rounds and deploying a contract that uses the new ceremony artifacts and trustees.

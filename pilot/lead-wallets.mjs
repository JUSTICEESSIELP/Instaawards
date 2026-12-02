import { randomHex } from "./receipts.mjs";

const base = "https://api.blockradar.co/v1/wallets/";
const stellarAddress = /^G[A-Z2-7]{55}$/;
const guard = `EXISTS (SELECT 1 FROM chapter_lead_access AS access
  WHERE access.discord_id = pilot_lead_wallets.discord_id AND access.active = 1)`;

function childId(child) {
  return typeof child?.id === "string" && /^[a-f0-9-]{36}$/i.test(child.id)
    && stellarAddress.test(child.address || "") && child.network === "testnet"
    && child.blockchain?.slug === "stellar" && child.isActive === true ? child.id : null;
}

async function lookupChild(url, headers, name, upstream) {
  const response = await upstream(url + "?" + new URLSearchParams({ search: name, limit: "50" }),
    { headers, redirect: "error", signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw Error("Blockradar address lookup failed");
  const result = await response.json();
  const addresses = Array.isArray(result.data) ? result.data : result.data?.data;
  if (!Array.isArray(addresses)) throw Error("Unexpected Blockradar address result");
  return addresses.find(address => address.name === name);
}

export async function provisionLeadWallet(env, upstream = fetch) {
  const { DB: db, BLOCKRADAR_TESTNET_KEY: key, BLOCKRADAR_TESTNET_WALLET: wallet } = env;
  if (!key || !wallet) return;
  const now = Date.now();
  await db.prepare(`INSERT INTO pilot_lead_wallets (discord_id, wallet_id, reference)
    SELECT user.id, ?, ? FROM discord_users AS user WHERE EXISTS (
      SELECT 1 FROM chapter_lead_access AS access WHERE access.discord_id = user.id AND access.active = 1
    ) AND NOT EXISTS (SELECT 1 FROM pilot_lead_wallets AS existing WHERE existing.discord_id = user.id)
    ORDER BY user.last_sign_in_at LIMIT 1 ON CONFLICT(discord_id) DO NOTHING`)
    .bind(wallet, randomHex().slice(0, 32)).run();

  const job = await db.prepare(`UPDATE pilot_lead_wallets SET lease_until = ?
    WHERE discord_id = (SELECT discord_id FROM pilot_lead_wallets
      WHERE wallet_id = ? AND state = 'pending' AND lease_until <= ? AND next_attempt <= ? AND ${guard}
      ORDER BY next_attempt LIMIT 1) RETURNING *`)
    .bind(now + 45000, wallet, now, now).first();
  if (!job) return;
  const url = base + encodeURIComponent(job.wallet_id) + "/addresses";
  const headers = { "x-api-key": key, "Content-Type": "application/json" };
  const name = "Instawards lead " + job.reference;

  try {
    let child = await lookupChild(url, headers, name, upstream);
    if (!child && !job.request_at) {
      // Mark the provider request before sending it, so an interrupted request is reconciled by name.
      const eligible = await db.prepare(`UPDATE pilot_lead_wallets SET request_at = ?
        WHERE discord_id = ? AND request_at IS NULL AND ${guard} RETURNING discord_id`)
        .bind(now, job.discord_id).first();
      if (!eligible) return;
      const response = await upstream(url, {
        method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ name, disableAutoSweep: true, metadata: { instawardsReference: job.reference } }),
      });
      if (!response.ok) throw Error("Blockradar address creation did not complete");
      child = (await response.json()).data;
    }

    const id = childId(child);
    if (id) {
      await db.prepare("UPDATE pilot_lead_wallets SET state = 'ready', provider_address = ?, stellar_address = ? WHERE discord_id = ?")
        .bind(id, child.address, job.discord_id).run();
    } else if (child || (job.request_at && now - job.request_at > 1800000)) {
      await db.prepare("UPDATE pilot_lead_wallets SET state = 'failed' WHERE discord_id = ?").bind(job.discord_id).run();
    }
  } catch {
    console.warn("Blockradar Testnet child wallet provisioning awaits reconciliation");
  } finally {
    await db.prepare("UPDATE pilot_lead_wallets SET lease_until = 0, next_attempt = ? WHERE discord_id = ?")
      .bind(now + 60000, job.discord_id).run();
  }
}

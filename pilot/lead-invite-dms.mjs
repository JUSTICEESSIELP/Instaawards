const api = "https://discord.com/api/v10";
const snowflake = /^[0-9]{17,20}$/;
const retryDelay = 60_000;
const maxAttempts = 3;

export function leadDmsConfigured(env) {
  return typeof env.DISCORD_BOT_TOKEN === "string" && Boolean(env.DISCORD_BOT_TOKEN.trim());
}

async function discordPost(upstream, token, route, body) {
  const response = await upstream(api + route, {
    method: "POST",
    headers: { Authorization: "Bot " + token, "Content-Type": "application/json" },
    body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(8000),
  });
  const data = await response.json().catch(() => null);
  if (response.ok && typeof data?.id === "string" && snowflake.test(data.id)) return { id: data.id };
  if (response.status === 429) {
    const seconds = Number(response.headers.get("Retry-After") ?? data?.retry_after);
    const delay = Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds * 1000) : retryDelay;
    return { rateLimit: delay };
  }
  if (response.status === 401) return { failure: "bot_auth" };
  if (response.status >= 400 && response.status < 500) return { failure: "unavailable" };
  return { transient: true };
}

export async function processLeadInviteDm(env, upstream = fetch) {
  if (!leadDmsConfigured(env)) return;
  const { DB: db } = env;
  const now = Date.now();
  const lease = now + 25_000;
  const job = await db.prepare(`UPDATE pilot_lead_invite_dms SET lease_until = ?, attempts = attempts + 1
    WHERE nonce = (SELECT nonce FROM pilot_lead_invite_dms
      WHERE status = 'pending' AND next_attempt <= ? AND lease_until <= ?
      ORDER BY next_attempt, rowid LIMIT 1) RETURNING nonce, discord_id, chapter_id, attempts`)
    .bind(lease, now, now).first();
  if (!job) return;

  const stillActive = `SELECT chapter.title FROM pilot_lead_invite_dms AS invite
    JOIN chapter_lead_access AS grant ON grant.discord_id = invite.discord_id AND grant.chapter_id = invite.chapter_id
    JOIN pilot_chapters AS chapter ON chapter.id = grant.chapter_id
    WHERE invite.nonce = ? AND invite.status = 'pending' AND invite.lease_until = ? AND grant.active = 1`;
  const chapter = await db.prepare(stillActive).bind(job.nonce, lease).first();
  if (!chapter) return;

  let result;
  try {
    const token = env.DISCORD_BOT_TOKEN.trim();
    result = await discordPost(upstream, token, "/users/@me/channels", { recipient_id: job.discord_id });
    if (result.id) {
      if (!await db.prepare(stillActive).bind(job.nonce, lease).first()) return;
      const title = chapter.title.replace(/[\r\n]/g, " ");
      const link = new URL("/#signin", env.PILOT_ORIGIN).href;
      result = await discordPost(upstream, token, `/channels/${result.id}/messages`, {
        content: `You’ve been added as an Instawards chapter lead for ${title}.\n\nSign in with this Discord account to open your chapter workspace.\n<${link}>\n\nStart by reviewing the chapter application form before sharing it with builders.`,
        allowed_mentions: { parse: [] }, nonce: job.nonce, enforce_nonce: true,
      });
    }
  } catch {
    result = { transient: true };
  }

  const ready = Date.now();
  if (result.rateLimit) {
    const due = ready + result.rateLimit;
    await db.batch([
      db.prepare(`UPDATE pilot_lead_invite_dms SET lease_until = 0, attempts = attempts - 1
        WHERE nonce = ? AND lease_until = ? AND status = 'pending'`).bind(job.nonce, lease),
      db.prepare(`UPDATE pilot_lead_invite_dms SET next_attempt = MAX(next_attempt, ?) WHERE status = 'pending'`).bind(due),
    ]);
    return;
  }

  const failure = result.failure ?? (result.transient && job.attempts >= maxAttempts ? "delivery_failed" : null);
  const status = result.id ? "sent" : failure ? "failed" : "pending";
  await db.prepare(`UPDATE pilot_lead_invite_dms SET status = ?, failure = ?, lease_until = 0, next_attempt = ?
    WHERE nonce = ? AND lease_until = ? AND status = 'pending'`)
    .bind(status, failure, ready + retryDelay, job.nonce, lease).run();
}

import { findLeadDiscordAccount, normalizeDiscordUsername } from "./discord-leads.mjs";
import { leadDmsConfigured } from "./lead-invite-dms.mjs";

const expiry = 7 * 24 * 60 * 60 * 1000;
const uuid = /^[0-9a-f-]{36}$/;
const verificationKey = /^[0-9a-f]{64}$/;
const invitePath = /^\/invite\/lead\/([a-f0-9-]{36})\.([a-f0-9]{64})$/;
const encoder = new TextEncoder();
const error = (status, message) => ({ status, error: message });
const normalizeEmail = value => typeof value === "string" && value.length <= 254
  && /^[a-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value.trim()) ? value.trim() : null;

export function leadEmailConfigured(env) {
  return Boolean(env.INVITE_EMAIL?.send && normalizeEmail(env.INVITE_EMAIL_FROM) && verificationKey.test(env.LEAD_INVITE_TOKEN_SECRET || ""));
}

export function leadGrantStatement(db, { id, chapter, username, sendDm = true }) {
  return db.prepare(`INSERT INTO chapter_lead_access (discord_id, chapter_id, active, discord_username, dm_requested)
    SELECT ?, id, 1, ?, ? FROM pilot_chapters WHERE id = ?
    ON CONFLICT (discord_id, chapter_id) DO UPDATE SET active = 1, dm_requested = excluded.dm_requested,
      discord_username = COALESCE(excluded.discord_username, chapter_lead_access.discord_username)
    RETURNING chapter_id`).bind(id, username, sendDm ? 1 : 0, chapter);
}

export async function inviteLeadByContact(env, body, upstream) {
  const username = normalizeDiscordUsername(body.username);
  if (!username) return error(400, "Enter a Discord username like @chapter_lead.");
  const mode = body.delivery ?? "automatic";
  if (!["automatic", "email", "both"].includes(mode)) return error(400, "Choose an invite delivery option.");
  const hasEmail = body.email !== undefined && body.email !== "";
  const email = normalizeEmail(body.email);
  if ((hasEmail || mode !== "automatic") && !email) return error(400, "Enter a valid email address for the invite.");
  const db = env.DB;
  const chapter = typeof body.chapter === "string" && body.chapter.length <= 64 ? body.chapter : "";
  if (!await db.prepare("SELECT 1 FROM pilot_chapters WHERE id = ?").bind(chapter).first()) return error(404, "Chapter not found.");
  const account = await findLeadDiscordAccount(env, username, upstream);
  if (!email && account.error) return account;

  const jobs = [];
  if (account.id) jobs.push(leadGrantStatement(db, { id: account.id, chapter, username, sendDm: mode !== "email" }));
  if (email) {
    const now = Date.now();
    jobs.push(db.prepare(`INSERT INTO pilot_lead_invite_emails (id, chapter, username, email, discord_id, mode, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (chapter, username) DO UPDATE SET id = excluded.id, email = excluded.email, discord_id = excluded.discord_id,
        mode = excluded.mode, expires_at = excluded.expires_at, status = 'pending', attempts = 0, claimed_at = NULL,
        next_attempt = 0, lease_until = 0
      WHERE status = 'cancelled' OR expires_at <= ? OR email != excluded.email OR mode != excluded.mode
        OR discord_id IS NOT excluded.discord_id`)
      .bind(crypto.randomUUID(), chapter, username, email, account.id ?? null, mode, now + expiry, now));
  }
  await db.batch(jobs);
  if (!account.id && !leadEmailConfigured(env)) return { message: "Invite saved. Email delivery is waiting for Cloudflare setup." };
  return { message: account.id ? "Chapter lead access saved." : "Invitation queued. The lead can claim it by email." };
}

async function inviteKey(env) {
  return crypto.subtle.importKey("raw", encoder.encode(env.LEAD_INVITE_TOKEN_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function emailInvitePath(env, id) {
  const signature = await crypto.subtle.sign("HMAC", await inviteKey(env), encoder.encode(id));
  return `/invite/lead/${id}.${Buffer.from(signature).toString("hex")}`;
}

const openInvite = `id = ? AND username = ? AND discord_id IS NULL AND status IN ('pending', 'accepted') AND expires_at > ?`;

export async function readInviteLink(env, path) {
  const match = invitePath.exec(path);
  if (!match || !verificationKey.test(env.LEAD_INVITE_TOKEN_SECRET || "")) return null;
  const [, id, signature] = match;
  if (!await crypto.subtle.verify("HMAC", await inviteKey(env), Buffer.from(signature, "hex"), encoder.encode(id))) return null;
  return env.DB.prepare(`SELECT invite.id, invite.username, chapter.title FROM pilot_lead_invite_emails AS invite
    JOIN pilot_chapters AS chapter ON chapter.id = invite.chapter
    WHERE invite.id = ? AND invite.discord_id IS NULL AND invite.status IN ('pending', 'accepted') AND invite.expires_at > ?`)
    .bind(id, Date.now()).first();
}

export function acceptLeadEmailInvite(db, inviteId, identity, username, now) {
  return [
    db.prepare(`INSERT INTO chapter_lead_access (discord_id, chapter_id, active, discord_username, dm_requested)
      SELECT ?, chapter, 1, username, 0 FROM pilot_lead_invite_emails WHERE ${openInvite}
      ON CONFLICT (discord_id, chapter_id) DO UPDATE SET active = 1, discord_username = excluded.discord_username
      RETURNING chapter_id`).bind(identity.id, inviteId, username, now),
    db.prepare(`UPDATE pilot_lead_invite_emails SET discord_id = ?, claimed_at = ? WHERE ${openInvite} RETURNING chapter`)
      .bind(identity.id, now, inviteId, username, now),
  ];
}

export async function updateLeadEmailInvite(db, body) {
  if (typeof body.invite !== "string" || !uuid.test(body.invite)) return error(400, "Choose an email invite.");
  const retry = body.action === "retry-invite-email";
  const job = retry
    ? await db.prepare(`UPDATE pilot_lead_invite_emails SET status = 'pending', attempts = 0, next_attempt = 0
      WHERE id = ? AND status = 'failed' AND expires_at > ? RETURNING id`).bind(body.invite, Date.now()).first()
    : await db.prepare(`UPDATE pilot_lead_invite_emails SET status = 'cancelled' WHERE id = ? AND status != 'cancelled' RETURNING id`)
      .bind(body.invite).first();
  return job ? { message: retry ? "Email invite queued again." : "Email invite canceled." }
    : error(409, "This email invite is unavailable. Create a new one if it expired.");
}

const readyForEmail = `(mode != 'automatic' OR discord_id IS NULL OR NOT EXISTS (
  SELECT 1 FROM pilot_lead_invite_dms AS dm WHERE dm.chapter_id = email.chapter AND dm.discord_id = email.discord_id
    AND dm.status IN ('pending', 'sent')
))`;

export async function processLeadInviteEmail(env) {
  if (!leadEmailConfigured(env)) return;
  const db = env.DB;
  const now = Date.now();
  const lease = now + 50_000;
  const eligible = leadDmsConfigured(env) ? readyForEmail : "1";
  const job = await db.prepare(`UPDATE pilot_lead_invite_emails SET lease_until = ?, attempts = attempts + 1
    WHERE id = (SELECT email.id FROM pilot_lead_invite_emails AS email
      WHERE status = 'pending' AND expires_at > ? AND next_attempt <= ? AND lease_until <= ? AND ${eligible}
      ORDER BY next_attempt, rowid LIMIT 1) RETURNING *`).bind(lease, now, now, now).first();
  if (!job) return;
  const chapter = await db.prepare(`SELECT chapter.title FROM pilot_lead_invite_emails AS email
    JOIN pilot_chapters AS chapter ON chapter.id = email.chapter
    WHERE email.id = ? AND email.lease_until = ? AND email.status = 'pending' AND ${eligible}`)
    .bind(job.id, lease).first();
  if (!chapter) return;
  let status;
  try {
    const path = job.discord_id ? "/#signin" : await emailInvitePath(env, job.id);
    const url = new URL(path, env.PILOT_ORIGIN).href;
    const result = await env.INVITE_EMAIL.send({
      from: normalizeEmail(env.INVITE_EMAIL_FROM), to: job.email, subject: "Your Instawards chapter lead invitation",
      text: `You’ve been invited to lead the ${chapter.title} chapter in Instawards.\n\nOpen ${url} and sign in as @${job.username}.`,
    });
    status = result?.messageId ? "accepted" : "failed";
  } catch (failure) {
    status = ["E_RATE_LIMIT_EXCEEDED", "E_EMAIL_SENDING_NOT_READY", "E_INTERNAL_SERVER_ERROR"].includes(failure?.code)
      && job.attempts < 3 ? "pending" : "failed";
  }
  await db.prepare(`UPDATE pilot_lead_invite_emails SET status = ?, lease_until = 0, next_attempt = ?
    WHERE id = ? AND status = 'pending' AND lease_until = ?`).bind(status, Date.now() + 60_000, job.id, lease).run();
}

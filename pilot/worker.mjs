import { manageZkRound, readZkRound, reviewZkSelection, zkContract, zkCustody } from "./zk-rounds.mjs";
import { ceremonyStatus, startCeremony } from "./zk-ceremonies.mjs";
import { manageChainBallot, readPublicBallot, relayBallot } from "./zk-relay.mjs";
import { replayTestnetReceipt } from "./recovery.mjs";
import { readHandoff } from "./handoff.mjs";
import { provisionLeadWallet } from "./lead-wallets.mjs";
import { leadDmsConfigured, processLeadInviteDm } from "./lead-invite-dms.mjs";
import { normalizeDiscordUsername } from "./discord-leads.mjs";
import { acceptLeadEmailInvite, inviteLeadByContact, leadEmailConfigured, processLeadInviteEmail, readInviteLink, updateLeadEmailInvite } from "./lead-invite-emails.mjs";
import { processReceiptAnchor } from "./anchors.mjs";
import { receiveBlockradarEvent } from "./blockradar-webhook.mjs";
import { getReceipt } from "./receipts.mjs";
import { readWorkspace, writeWorkspace } from "./workspace.mjs";

const discordOrigin = "https://discord.com";
const callbackPath = "/auth/discord/callback";
const stateCookie = "__Host-instawards-oauth";
const sessionCookie = "__Host-instawards-session";
const oauthLifetime = 10 * 60;
const sessionLifetime = 8 * 60 * 60;
const discordIdPattern = /^[0-9]{17,20}$/;
const opaqueTokenPattern = /^[A-Za-z0-9_-]{43}$/;
const encoder = new TextEncoder();

const privateHeaders = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function randomToken() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function digest(value) {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

function cookie(name, token, age) {
  return `${name}=${token}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
}

function readCookie(request, name) {
  const prefix = name + "=";
  return request.headers.get("Cookie")?.split(";").map(value => value.trim()).find(value => value.startsWith(prefix))?.slice(prefix.length) || "";
}

function redirect(location, cookies = []) {
  const headers = new Headers({ ...privateHeaders, Location: location });
  for (const entry of cookies) headers.append("Set-Cookie", entry);
  return new Response(null, { status: 303, headers });
}

function pilotOrigin(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.href !== url.origin + "/") return null;
    return url.protocol === "https:" || (local && url.protocol === "http:") ? url.origin : null;
  } catch {
    return null;
  }
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function page(title, body) {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><main><h1>${title}</h1>${body}</main></html>`,
    {
      headers: {
        ...privateHeaders,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      },
    },
  );
}

async function startDiscord(env, origin, invite = null) {
  const state = randomToken();
  const verifier = randomToken();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM discord_oauth_attempts WHERE expires_at <= ?").bind(now),
    env.DB.prepare("INSERT INTO discord_oauth_attempts (state_hash, verifier, expires_at, lead_invite_id) VALUES (?, ?, ?, ?)")
      .bind(await digest(state), verifier, now + oauthLifetime * 1000, invite),
  ]);

  const authorize = new URL("/oauth2/authorize", discordOrigin);
  authorize.search = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    response_type: "code",
    redirect_uri: origin + callbackPath,
    scope: "identify",
    state,
    code_challenge_method: "S256",
    code_challenge: await digest(verifier),
  });
  return redirect(authorize.href, [cookie(stateCookie, state, oauthLifetime)]);
}

async function fetchDiscordIdentity(code, verifier, clientId, redirectUri, upstream) {
  const tokenResponse = await upstream(discordOrigin + "/api/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: clientId,
      code,
      code_verifier: verifier,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!tokenResponse.ok) {
    const body = await tokenResponse.json().catch(() => null);
    const error = ["invalid_grant", "invalid_client", "invalid_request", "unauthorized_client"].includes(body?.error) ? body.error : undefined;
    console.warn("Discord token exchange rejected", { status: tokenResponse.status, error });
    return null;
  }
  const token = await tokenResponse.json();
  if (typeof token.access_token !== "string" || !token.access_token ||
      token.token_type?.toLowerCase() !== "bearer") return null;

  const userResponse = await upstream(discordOrigin + "/api/v10/users/@me", {
    headers: { Accept: "application/json", Authorization: `Bearer ${token.access_token}` },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!userResponse.ok) {
    console.warn("Discord identity lookup rejected", { status: userResponse.status });
    return null;
  }
  const user = await userResponse.json();
  if (typeof user.id !== "string" || !discordIdPattern.test(user.id)) return null;
  const name = user.global_name || user.username;
  return {
    id: user.id,
    username: user.discriminator === "0" && typeof user.username === "string" ? user.username : null,
    displayName: typeof name === "string" ? name.slice(0, 100) : "Discord user",
  };
}

async function finishDiscord(request, url, env, origin, upstream) {
  const clearState = cookie(stateCookie, "", 0);
  const invalid = reason => {
    console.warn("Discord sign-in could not complete", { reason });
    return redirect("/auth/signin?error=retry", [clearState]);
  };
  const state = url.searchParams.get("state") || "";
  if (!opaqueTokenPattern.test(state)) return invalid("missing_state");
  if (state !== readCookie(request, stateCookie)) return invalid("browser_state_mismatch");

  const attempt = await env.DB.prepare(
    "DELETE FROM discord_oauth_attempts WHERE state_hash = ? AND expires_at > ? RETURNING verifier, lead_invite_id",
  ).bind(await digest(state), Date.now()).first();
  const code = url.searchParams.get("code");
  if (!attempt) return invalid("attempt_expired_or_used");
  if (!code || code.length > 512) return invalid("missing_authorization");
  const issuer = url.searchParams.get("iss");
  if (issuer !== null && issuer !== discordOrigin) return invalid("unexpected_issuer");

  let identity;
  try {
    identity = await fetchDiscordIdentity(code, attempt.verifier, env.DISCORD_CLIENT_ID, origin + callbackPath, upstream);
  } catch {
    return invalid("discord_unreachable");
  }
  if (!identity) return invalid("identity_missing");

  const now = Date.now();
  const token = randomToken();
  const writes = [
    env.DB.prepare("DELETE FROM discord_sessions WHERE expires_at <= ?").bind(now),
    env.DB.prepare(`INSERT INTO discord_users (id, display_name, last_sign_in_at) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name, last_sign_in_at = excluded.last_sign_in_at`)
      .bind(identity.id, identity.displayName, now),
    env.DB.prepare("INSERT INTO discord_sessions (token_hash, discord_id, expires_at) VALUES (?, ?, ?)")
      .bind(await digest(token), identity.id, now + sessionLifetime * 1000),
  ];
  const username = normalizeDiscordUsername(identity.username);
  if (username) writes.push(env.DB.prepare(`UPDATE chapter_lead_access SET discord_username = ?
    WHERE discord_id = ? AND discord_username IS NOT ?`).bind(username, identity.id, username));
  if (!env.PILOT_ADMIN_DISCORD_ID && identity.username && identity.username === env.PILOT_ADMIN_DISCORD_USERNAME) {
    writes.push(env.DB.prepare(
      "INSERT INTO pilot_head_assignment (singleton, discord_id, assigned_at) VALUES (1, ?, ?) ON CONFLICT(singleton) DO NOTHING",
    ).bind(identity.id, now));
  }
  if (attempt.lead_invite_id && username) writes.push(...acceptLeadEmailInvite(env.DB, attempt.lead_invite_id, identity, username, now));
  const saved = await env.DB.batch(writes);
  const cookies = [clearState, cookie(sessionCookie, token, sessionLifetime)];
  if (attempt.lead_invite_id && (!username || !saved.at(-1).results.length)) return redirect("/invite/lead/result", cookies);
  return redirect(env.ASSETS ? "/#workspace" : "/account", cookies);
}

async function getSession(request, env) {
  const token = readCookie(request, sessionCookie);
  if (!opaqueTokenPattern.test(token)) return null;
  const user = await env.DB.prepare(`SELECT user.id, user.display_name, head.discord_id AS enrolled_head
    FROM discord_sessions AS session JOIN discord_users AS user ON user.id = session.discord_id
    LEFT JOIN pilot_head_assignment AS head ON head.singleton = 1 AND head.discord_id = user.id
    WHERE session.token_hash = ? AND session.expires_at > ?`).bind(await digest(token), Date.now()).first();
  if (!user) return null;

  const [leads, funded] = await env.DB.batch([
    env.DB.prepare("SELECT chapter_id FROM chapter_lead_access WHERE discord_id = ? AND active = 1 ORDER BY chapter_id").bind(user.id),
    env.DB.prepare("SELECT project_id FROM funded_builder_access WHERE discord_id = ? AND active = 1 ORDER BY project_id").bind(user.id),
  ]);
  const roles = [];
  if (user.id === (env.PILOT_ADMIN_DISCORD_ID || user.enrolled_head)) roles.push("head");
  if (leads.results.length) roles.push("lead");
  if (funded.results.length) roles.push("builder");

  return {
    id: user.id,
    displayName: user.display_name,
    roles,
    chapterIds: leads.results.map(row => row.chapter_id),
    fundedProjectIds: funded.results.map(row => row.project_id),
  };
}

async function signOut(request, env, origin) {
  if (request.headers.get("Origin") !== origin) {
    return new Response("Forbidden", { status: 403, headers: privateHeaders });
  }
  const token = readCookie(request, sessionCookie);
  if (opaqueTokenPattern.test(token)) {
    await env.DB.prepare("DELETE FROM discord_sessions WHERE token_hash = ?").bind(await digest(token)).run();
  }
  return redirect(env.ASSETS ? "/#welcome" : "/auth/signin", [cookie(sessionCookie, "", 0)]);
}

const maxWorkspaceRequest = 80_000;

async function readBoundedJson(request, limit) {
  const reader = request.body?.getReader();
  if (!reader) return { status: 400, error: "Invalid request." };
  const decoder = new TextDecoder();
  let length = 0;
  let body = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      return { status: 413, error: "Request too large." };
    }
    body += decoder.decode(value, { stream: true });
  }
  try {
    const value = JSON.parse(body + decoder.decode());
    return value && typeof value === "object" && !Array.isArray(value)
      ? { value } : { status: 400, error: "Invalid request." };
  } catch {
    return { status: 400, error: "Invalid request." };
  }
}

async function updateWorkspace(request, env, origin, upstream) {
  if (request.headers.get("Origin") !== origin) {
    return Response.json({ error: "Forbidden." }, { status: 403, headers: privateHeaders });
  }
  const session = await getSession(request, env);
  if (!session) return Response.json({ error: "Sign in with Discord." }, { status: 401, headers: privateHeaders });
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
    return Response.json({ error: "Expected JSON." }, { status: 415, headers: privateHeaders });
  }
  const { value: body, status: parseStatus, error: parseError } = await readBoundedJson(request, maxWorkspaceRequest);
  if (parseStatus) return Response.json({ error: parseError }, { status: parseStatus, headers: privateHeaders });
  let output;
  if (body?.action === "replay-testnet-receipt") {
    output = await replayTestnetReceipt(env, session, String(body.receipt || ""), String(body.previousContract || ""));
  } else if (body?.action === "invite-form" && body.username !== undefined && session.roles.includes("head")) {
    output = await inviteLeadByContact(env, body, upstream);
  } else if (["retry-invite-email", "cancel-invite-email"].includes(body?.action)) {
    output = session.roles.includes("head") ? await updateLeadEmailInvite(env.DB, body)
      : { status: 403, error: "Only the Head of chapters can manage invites." };
  } else if (body?.action === "vote-form" && zkContract(env)) {
    output = { status: 409, error: "Use the encrypted ballot for chapter voting." };
  } else {
    output = await writeWorkspace(env.DB, session, body, project => reviewZkSelection(env, project, readPublicBallot));
  }
  const { status = 200, ...result } = output;
  return Response.json(result, { status, headers: privateHeaders });
}

function workspaceAssets(request, env) {
  return env.ASSETS.fetch(request).then(response => {
    if (!response.ok || !response.headers.get("Content-Type")?.includes("text/html")) return response;
    return new HTMLRewriter().on("html", {
      element: node => node.setAttribute("data-auth-mode", "discord"),
    }).transform(response);
  });
}

export async function handleRequest(request, env, upstream = fetch) {
  const url = new URL(request.url);
  const origin = pilotOrigin(env.PILOT_ORIGIN);
  if (!origin || !env.DB || !discordIdPattern.test(env.DISCORD_CLIENT_ID || "")) {
    return new Response("Pilot sign-in is not configured.", { status: 503, headers: privateHeaders });
  }
  if (url.origin !== origin) return new Response("Incorrect pilot hostname.", { status: 421, headers: privateHeaders });

  if (url.pathname.startsWith("/invite/lead/") && ["GET", "POST"].includes(request.method)) {
    if (request.method === "GET" && url.pathname === "/invite/lead/result") {
      return page("Chapter invite could not be accepted", "<p>Open the invitation from your email and sign in with the Discord username named there. Ask the Head for a new invite if it expired.</p>");
    }
    if (request.method === "POST" && request.headers.get("Origin") !== origin) return new Response(null, { status: 403, headers: privateHeaders });
    const invite = await readInviteLink(env, url.pathname);
    if (!invite) return page("Chapter invite unavailable", "<p>Ask the Head of chapters for a new invitation.</p>");
    if (request.method === "POST") return startDiscord(env, origin, invite.id);
    return page("Accept chapter lead invitation", '<p>You were invited to lead the ' + escapeHtml(invite.title)
      + ' chapter. Sign in to Discord as @' + escapeHtml(invite.username) + '.</p><form method="post"><button>Continue with Discord</button></form>');
  }

  const receiptId = request.method === "GET" && /^\/api\/receipts\/([a-f0-9]{64})$/.exec(url.pathname)?.[1];
  if (receiptId) {
    const session = await getSession(request, env);
    const receipt = await getReceipt(env.DB, session, receiptId);
    return Response.json(receipt || { error: "Receipt not found." }, { status: receipt ? 200 : 404, headers: privateHeaders });
  }

  if (request.method === "GET" && url.pathname === "/api/handoff") {
    const update = url.searchParams.get("update") || "";
    const session = await getSession(request, env);
    const record = update.length <= 160 && await readHandoff(env.DB, session, update);
    return Response.json(record || { error: "Milestone update not found." }, record
      ? { headers: { ...privateHeaders, "Content-Disposition": 'attachment; filename="instawards-milestone.json"' } }
      : { status: 404, headers: privateHeaders });
  }

  if (url.pathname === "/api/zk/ceremony" && ["GET", "POST"].includes(request.method)) {
    if (request.method === "POST" && request.headers.get("Origin") !== origin) {
      return Response.json({ error: "Forbidden." }, { status: 403, headers: privateHeaders });
    }
    const session = await getSession(request, env);
    let result;
    if (request.method === "POST") {
      const { value, ...parseError } = await readBoundedJson(request, 1024);
      result = value ? await startCeremony(env.DB, session, value.previous) : parseError;
    } else {
      result = await ceremonyStatus(env.DB, session);
    }
    const { status = 200, ...output } = result;
    return Response.json(output, { status, headers: privateHeaders });
  }

  if (url.pathname === "/api/zk/relay" && request.method === "POST") {
    if (request.headers.get("Origin") !== origin) {
      return Response.json({ error: "Invalid encrypted ballot request." }, { status: 400, headers: privateHeaders });
    }
    const { value, ...parseError } = await readBoundedJson(request, 4096);
    const { status = 200, ...output } = value ? await relayBallot(env, value) : parseError;
    return Response.json(output, { status, headers: privateHeaders });
  }
  if (url.pathname === "/api/zk/chain" && request.method === "GET") {
    const { status = 200, ...output } = await readPublicBallot(env, url.searchParams.get("round"), url.searchParams.get("nullifier"));
    return Response.json(output, { status, headers: privateHeaders });
  }
  if (url.pathname === "/api/zk/round" && request.method === "GET") {
    const session = await getSession(request, env);
    const { status = 200, ...output } = await readZkRound(env, session, (url.searchParams.get("project") || "").slice(0, 64));
    return Response.json(output, { status, headers: privateHeaders });
  }
  if (url.pathname === "/api/zk/round" && request.method === "POST") {
    const session = await getSession(request, env);
    if (!session || request.headers.get("Origin") !== origin) {
      return Response.json({ error: "Workspace access is required." }, { status: 403, headers: privateHeaders });
    }
    const { value, ...parseError } = await readBoundedJson(request, 2048);
    const { status = 200, ...output } = value ? await manageZkRound(env, session, value, readPublicBallot, manageChainBallot) : parseError;
    return Response.json(output, { status, headers: privateHeaders });
  }

  switch (request.method + " " + url.pathname) {
    case "GET /":
      return env.ASSETS ? workspaceAssets(request, env) : redirect("/auth/signin");
    case "GET /auth/signin":
      if (env.ASSETS) return redirect(url.searchParams.has("error") ? "/#signin?error=retry" : "/#signin");
      return page("Instawards pilot sign-in",
        (url.searchParams.has("error") ? '<p role="alert">Discord sign-in did not complete. Try again.</p>' : "") +
        '<p><a href="/auth/discord/start">Sign in with Discord</a></p>');
    case "GET /auth/discord/start":
      return startDiscord(env, origin);
    case "GET /auth/discord/callback":
      return finishDiscord(request, url, env, origin, upstream);
    case "GET /api/session": {
      const session = await getSession(request, env);
      const { id, ...publicSession } = session || {};
      return Response.json(session ? publicSession : { error: "not_signed_in" }, { status: session ? 200 : 401, headers: privateHeaders });
    }
    case "GET /api/workspace": {
      const session = await getSession(request, env);
      const workspace = await readWorkspace(env.DB, session);
      const contract = zkContract(env);
      const zkProjects = session?.roles.includes("head") || session?.roles.includes("lead")
        ? (await env.DB.prepare("SELECT DISTINCT project FROM pilot_zk_rounds WHERE root IS NOT NULL").all()).results.map(row => row.project) : [];
      const leadDmConfigured = Boolean(session?.roles.includes("head") && leadDmsConfigured(env));
      const leadEmailReady = Boolean(session?.roles.includes("head") && leadEmailConfigured(env));
      return Response.json({ ...workspace, leadDmConfigured, leadEmailReady, zkConfigured: Boolean(contract),
        zkCustody: zkCustody(env), zkProjects }, { headers: privateHeaders });
    }
    case "POST /api/workspace":
      return updateWorkspace(request, env, origin, upstream);
    case "POST /api/webhooks/blockradar": {
      const status = await receiveBlockradarEvent(request, env);
      return new Response(null, { status, headers: privateHeaders });
    }
    case "GET /account": {
      const session = await getSession(request, env);
      if (!session) return redirect("/auth/signin");
      const labels = { head: "Head of chapters", lead: "Chapter lead", builder: "Funded builder" };
      return page("Instawards pilot account", `<p>Signed in as ${escapeHtml(session.displayName)}.</p>` +
        (session.roles.length ? `<p>Assigned roles: ${session.roles.map(role => labels[role]).join(", ")}.</p>` : "<p>There is no pilot access assigned to this Discord account yet.</p>") +
        '<form method="post" action="/auth/signout"><button type="submit">Sign out</button></form>');
    }
    case "POST /auth/signout":
      return signOut(request, env, origin);
    default:
      if (env.ASSETS && ["GET", "HEAD"].includes(request.method)
          && !/^\/(?:auth|api)(?:\/|$)/.test(url.pathname)) return workspaceAssets(request, env);
      return new Response("Not found", { status: 404, headers: privateHeaders });
  }
}

export default {
  scheduled(_event, env, ctx) {
    ctx.waitUntil(Promise.all([processReceiptAnchor(env), provisionLeadWallet(env), processLeadInviteDm(env).finally(() => processLeadInviteEmail(env))]));
  },
  fetch(request, env) {
    return handleRequest(request, env);
  },
};

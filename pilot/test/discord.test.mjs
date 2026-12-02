import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { handleRequest } from "../worker.mjs";
import { provisionLeadWallet } from "../lead-wallets.mjs";
import { processLeadInviteDm } from "../lead-invite-dms.mjs";
import { processLeadInviteEmail } from "../lead-invite-emails.mjs";
import { reviewZkSelection } from "../zk-rounds.mjs";
import { writeWorkspace } from "../workspace.mjs";

const origin = "https://pilot.example";
const clientId = "111111111111111111";
const headId = "222222222222222222";
const leadId = "333333333333333333";
const builderId = "444444444444444444";
const migrationDirectory = new URL("../migrations/", import.meta.url);
const migrations = await Promise.all(
  (await readdir(migrationDirectory)).filter(name => name.endsWith(".sql")).sort()
    .map(name => readFile(new URL(name, migrationDirectory), "utf8")),
);
const stateName = "__Host-instawards-oauth";
const sessionName = "__Host-instawards-session";

function fixture(t, options = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const migration of migrations) sqlite.exec(migration);
  t.after(() => sqlite.close());

  const DB = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        all: async () => ({ results: statement.all() }),
        bind(...args) {
          return {
            first: async () => statement.get(...args) || null,
            run: async () => statement.run(...args),
            all: async () => ({ results: statement.all(...args) }),
          };
        },
      };
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = await Promise.all(statements.map(statement => statement.all()));
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const env = { DB, PILOT_ORIGIN: origin, DISCORD_CLIENT_ID: clientId, PILOT_ADMIN_DISCORD_ID: headId };
  const requests = [];
  const upstream = async (url, init) => {
    requests.push({ url, init });
    if (options.discordLookup && init.headers.Authorization?.startsWith("Bot ")) return options.discordLookup(url, init);
    if (url.endsWith("/api/oauth2/token")) {
      return options.deny ? Response.json({ error: "invalid_grant" }, { status: 400 }) :
        Response.json({ access_token: "test-access", token_type: "Bearer", refresh_token: "test-refresh" });
    }
    assert.equal(url, "https://discord.com/api/v10/users/@me");
    assert.equal(init.headers.Authorization, "Bearer test-access");
    const profile = options.profile?.() || {};
    return Response.json({
      id: (typeof options.discordId === "function" ? options.discordId() : options.discordId) || headId,
      global_name: options.displayName || "Test user",
      ...profile,
    });
  };
  const request = (path, init) => handleRequest(new Request(origin + path, init), env, upstream);
  return { request, env, sqlite, requests };
}

function issuedCookie(response, name) {
  return response.headers.getSetCookie().find(value => value.startsWith(name + "="));
}

async function start(fixture) {
  const response = await fixture.request("/auth/discord/start");
  assert.equal(response.status, 303);
  const details = new URL(response.headers.get("Location"));
  const cookie = issuedCookie(response, stateName);
  assert.ok(cookie);
  return { details, stateHeader: cookie.split(";")[0], cookie };
}

function finish(fixture, attempt, params = {}) {
  const query = new URLSearchParams({
    code: "test-code",
    state: attempt.details.searchParams.get("state"),
    iss: "https://discord.com",
    ...params,
  });
  return fixture.request("/auth/discord/callback?" + query, { headers: { Cookie: attempt.stateHeader } });
}

test("ceremony rounds support Head start and lead restart without opening voting", async t => {
  let identity = headId;
  const f = fixture(t, { discordId: () => identity });
  const head = await signIn(f);
  identity = leadId;
  const lead = await signIn(f);
  const ceremony = "/api/zk/ceremony";
  const post = (path, cookie, body, from = origin) => f.request(path, {
    method: "POST", headers: { Cookie: cookie, Origin: from, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const read = cookie => f.request(ceremony, { headers: { Cookie: cookie } });
  assert.equal((await read(lead)).status, 403);
  assert.equal((await post(ceremony, lead, { previous: "coordinator" })).status, 403);
  assert.equal((await post(ceremony, head, { previous: "coordinator" }, "https://elsewhere.example")).status, 403);
  assert.deepEqual(await (await read(head)).json(), { current: "coordinator", rounds: [] });

  const created = await post(ceremony, head, { previous: "coordinator" });
  assert.equal(created.status, 200);
  const { id } = await created.json();
  await post("/api/workspace", head, { action: "chapter-form", country: "GH", title: "", city: "" });
  const chapter = f.sqlite.prepare("SELECT id FROM pilot_chapters").get().id;
  await post("/api/workspace", head, { action: "invite-form", chapter, discord: leadId });
  const attempts = await Promise.all([
    post(ceremony, lead, { previous: id }),
    post(ceremony, head, { previous: id }),
  ]);
  assert.deepEqual(attempts.map(response => response.status).sort(), [200, 409]);
  const history = await (await read(lead)).json();
  assert.equal(history.rounds.length, 2);
  assert.equal(history.rounds[1].id, id);
  assert.equal(history.rounds[0].id, history.current);
  await post("/api/workspace", head, { action: "revoke-lead-form", chapter, discord: leadId });
  assert.equal((await post(ceremony, lead, { previous: history.current })).status, 403);
  const config = await (await f.request("/api/workspace", { headers: { Cookie: head } })).json();
  assert.equal(config.zkConfigured, false);
});

test("Chapter grants queue one Discord DM, retry rate limits, and cancel upon revocation", async t => {
  const f = fixture(t);
  const head = await signIn(f);
  const post = body => f.request("/api/workspace", {
    method: "POST", headers: { Cookie: head, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const invites = async () => (await (await f.request("/api/workspace", { headers: { Cookie: head } })).json()).invites;
  const job = () => f.sqlite.prepare("SELECT * FROM pilot_lead_invite_dms").get();
  const makeDue = () => f.sqlite.exec("UPDATE pilot_lead_invite_dms SET next_attempt = 0");
  assert.equal((await post({ action: "chapter-form", country: "GH", title: "Ghana test chapter", city: "" })).status, 200);
  const chapter = f.sqlite.prepare("SELECT id FROM pilot_chapters").get().id;
  const grant = { action: "invite-form", chapter, discord: leadId };
  assert.equal((await post(grant)).status, 200);
  const original = job().nonce;
  assert.equal((await post(grant)).status, 200);
  assert.equal(job().nonce, original);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS total FROM pilot_lead_invite_dms").get().total, 1);
  await processLeadInviteDm(f.env, () => assert.fail("Discord contacted without a bot token"));
  assert.equal((await invites())[0].dmStatus, "pending");

  f.env.DISCORD_BOT_TOKEN = "bot-token-fixture";
  const attempts = [];
  const channel = "555555555555555555";
  let response = Response.json({ retry_after: 90 }, { status: 429 });
  const upstream = async (url, options) => {
    assert.equal(options.headers.Authorization, "Bot bot-token-fixture");
    assert.equal(options.method, "POST");
    const payload = JSON.parse(options.body);
    if (url.endsWith("/users/@me/channels")) {
      assert.deepEqual(payload, { recipient_id: leadId });
      return Response.json({ id: channel });
    }
    assert.equal(url, `https://discord.com/api/v10/channels/${channel}/messages`);
    assert.ok(payload.content.includes("Ghana test chapter"));
    assert.ok(payload.content.includes(origin + "/#signin"));
    assert.deepEqual(payload.allowed_mentions, { parse: [] });
    assert.equal(payload.enforce_nonce, true);
    attempts.push(payload.nonce);
    return response;
  };
  const start = Date.now();
  await processLeadInviteDm(f.env, upstream);
  assert.equal(job().status, "pending");
  assert.ok(job().next_attempt >= start + 90_000);
  assert.equal(job().attempts, 0);
  await processLeadInviteDm(f.env, () => assert.fail("Early retry ignored the Discord rate limit"));

  makeDue();
  response = Response.json({ code: 50007 }, { status: 403 });
  await processLeadInviteDm(f.env, upstream);
  assert.equal((await invites())[0].dmStatus, "failed");
  assert.equal((await invites())[0].dmFailure, "unavailable");
  assert.equal((await post({ ...grant, action: "retry-invite-dm" })).status, 200);
  response = Response.json({ id: "666666666666666666" });
  await Promise.all([processLeadInviteDm(f.env, upstream), processLeadInviteDm(f.env, upstream)]);
  assert.deepEqual(attempts, [original, original, original]);
  assert.equal((await invites())[0].dmStatus, "sent");

  const revoke = () => post({ ...grant, action: "revoke-lead-form" });
  assert.equal((await revoke()).status, 200);
  assert.equal((await post(grant)).status, 200);
  assert.notEqual(job().nonce, original);
  assert.equal((await revoke()).status, 200);
  await processLeadInviteDm(f.env, () => assert.fail("Revoked lead was contacted"));
  assert.equal(job().status, "cancelled");
});

async function signIn(fixture) {
  const response = await finish(fixture, await start(fixture));
  assert.equal(response.headers.get("Location"), "/account");
  return issuedCookie(response, sessionName).split(";")[0];
}

test("adding a lead by username requires an exact member match and pins the Discord ID", async t => {
  let identity = headId;
  let found = false;
  let signedInUsername;
  const guild = "777777777777777777";
  const f = fixture(t, {
    discordId: () => identity,
    profile: () => ({ username: signedInUsername, discriminator: "0" }),
    discordLookup: async (url, init) => {
      assert.equal(init.headers.Authorization, "Bot test-bot");
      if (url.endsWith("/users/@me/guilds?limit=2")) return Response.json([{ id: guild }]);
      assert.equal(url, `https://discord.com/api/v10/guilds/${guild}/members/search?query=chapter_lead&limit=100`);
      const nickname = { nick: "chapter_lead", user: { id: "888888888888888888", username: "another_user" } };
      return Response.json(found ? [nickname, { user: { id: leadId, username: "chapter_lead" } }] : [nickname]);
    },
  });
  f.env.DISCORD_BOT_TOKEN = "test-bot";
  const head = await signIn(f);
  identity = builderId;
  const builder = await signIn(f);
  const post = (cookie, body) => f.request("/api/workspace", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  await post(head, { action: "chapter-form", country: "GH", title: "", city: "" });
  const chapter = f.sqlite.prepare("SELECT id FROM pilot_chapters").get().id;
  const invite = { action: "invite-form", chapter, username: "@Chapter_Lead" };
  const requestsBefore = f.requests.length;
  assert.equal((await post(builder, invite)).status, 403);
  assert.equal(f.requests.length, requestsBefore);
  assert.equal((await post(head, { ...invite, username: "two words" })).status, 400);
  assert.equal((await post(head, invite)).status, 404);
  assert.equal(f.sqlite.prepare("SELECT count(*) AS total FROM chapter_lead_access").get().total, 0);
  found = true;
  assert.equal((await post(head, invite)).status, 200);
  assert.equal(f.sqlite.prepare("SELECT discord_id FROM pilot_lead_invite_dms").get().discord_id, leadId);
  const read = async () => (await (await f.request("/api/workspace", { headers: { Cookie: head } })).json()).invites[0];
  assert.equal((await read()).username, "chapter_lead");
  identity = leadId;
  signedInUsername = "renamed_lead";
  const lead = await signIn(f);
  const session = await (await f.request("/api/session", { headers: { Cookie: lead } })).json();
  assert.deepEqual(session.chapterIds, [chapter]);
  assert.equal((await read()).username, "renamed_lead");
});

test("lead delivery selects Discord first, email only, or both, and skips duplicate emails", async t => {
  const accounts = { automatic_lead: leadId, email_lead: "555555555555555555", both_lead: "666666666666666666" };
  const f = fixture(t, { discordLookup: async url => {
    const username = new URL(url).searchParams.get("query");
    return Response.json(accounts[username] ? [{ user: { username, id: accounts[username] } }] : []);
  } });
  f.env.DISCORD_BOT_TOKEN = "test-bot";
  f.env.DISCORD_PILOT_GUILD_ID = "777777777777777777";
  f.env.LEAD_INVITE_TOKEN_SECRET = "a".repeat(64);
  f.env.INVITE_EMAIL_FROM = "invites@example.com";
  const messages = [];
  f.env.INVITE_EMAIL = { send: async message => { messages.push(message); return { messageId: "example" }; } };
  const head = await signIn(f);
  const post = body => f.request("/api/workspace", {
    method: "POST", headers: { Cookie: head, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  await post({ action: "chapter-form", country: "GH", title: "", city: "" });
  const chapter = f.sqlite.prepare("SELECT id FROM pilot_chapters").get().id;
  const input = (username, delivery) => ({ action: "invite-form", chapter, username, delivery, email: `${username}@example.com` });
  assert.equal((await post({ ...input("email_lead", "email"), email: "" })).status, 400);
  assert.equal((await post(input("automatic_lead", "automatic"))).status, 200);
  assert.equal((await post(input("email_lead", "email"))).status, 200);
  assert.equal((await post(input("both_lead", "both"))).status, 200);
  assert.deepEqual(f.sqlite.prepare("SELECT discord_id FROM pilot_lead_invite_dms ORDER BY discord_id").all().map(row => row.discord_id),
    [accounts.automatic_lead, accounts.both_lead]);
  await processLeadInviteEmail(f.env);
  await processLeadInviteEmail(f.env);
  assert.deepEqual(messages.map(message => message.to), ["email_lead@example.com", "both_lead@example.com"]);
  await post(input("both_lead", "both"));
  await processLeadInviteEmail(f.env);
  assert.equal(messages.length, 2);
  f.sqlite.prepare("UPDATE pilot_lead_invite_dms SET status = 'failed' WHERE discord_id = ?").run(leadId);
  await processLeadInviteEmail(f.env);
  assert.equal(messages[2].to, "automatic_lead@example.com");
  assert.ok(messages[2].text.includes(origin + "/#signin"));
  const anonymous = await (await f.request("/api/workspace")).json();
  assert.equal(anonymous.emailInvites, undefined);
});

test("email fallback outside the Discord server grants access once to the invited Discord username", async t => {
  let identity = headId;
  let username = "pilot_head";
  const f = fixture(t, { discordId: () => identity, profile: () => ({ username, discriminator: "0" }),
    discordLookup: async () => Response.json([]) });
  f.env.DISCORD_BOT_TOKEN = "test-bot";
  f.env.DISCORD_PILOT_GUILD_ID = "777777777777777777";
  f.env.LEAD_INVITE_TOKEN_SECRET = "b".repeat(64);
  f.env.INVITE_EMAIL_FROM = "invites@example.com";
  let link;
  f.env.INVITE_EMAIL = { send: async message => { link = new URL(message.text.match(/https:\/\/\S+/)[0]).pathname; return { messageId: "example" }; } };
  const head = await signIn(f);
  const post = body => f.request("/api/workspace", {
    method: "POST", headers: { Cookie: head, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  await post({ action: "chapter-form", country: "GH", title: "", city: "" });
  const chapter = f.sqlite.prepare("SELECT id FROM pilot_chapters").get().id;
  const invite = { action: "invite-form", chapter, username: "@new_lead", email: "lead@example.com" };
  assert.equal((await post(invite)).status, 200);
  await processLeadInviteEmail(f.env);
  assert.match(link, /^\/invite\/lead\//);
  assert.match(await (await f.request(link)).text(), /Continue with Discord/);
  assert.match(await (await f.request(link + "0")).text(), /Chapter invite unavailable/);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS total FROM chapter_lead_access").get().total, 0);
  const begin = async () => {
    const start = await f.request(link, { method: "POST", headers: { Origin: origin } });
    return { details: new URL(start.headers.get("Location")), stateHeader: issuedCookie(start, stateName).split(";")[0] };
  };
  username = "wrong_user";
  identity = builderId;
  assert.equal((await finish(f, await begin())).headers.get("Location"), "/invite/lead/result");
  const first = await begin();
  const second = await begin();
  username = "new_lead";
  identity = leadId;
  const claim = await finish(f, first);
  assert.equal(claim.headers.get("Location"), "/account");
  const session = await (await f.request("/api/session", { headers: { Cookie: issuedCookie(claim, sessionName).split(";")[0] } })).json();
  assert.deepEqual(session.chapterIds, [chapter]);
  assert.equal((await finish(f, second)).headers.get("Location"), "/invite/lead/result");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS total FROM pilot_lead_invite_dms").get().total, 0);
  assert.match(await (await f.request(link)).text(), /Chapter invite unavailable/);
});

test("Discord start and callback exchange only the short-lived code with S256 PKCE", async t => {
  const f = fixture(t);
  const attempt = await start(f);
  const params = attempt.details.searchParams;
  assert.equal(attempt.details.origin + attempt.details.pathname, "https://discord.com/oauth2/authorize");
  assert.equal(params.get("client_id"), clientId);
  assert.equal(params.get("response_type"), "code");
  assert.equal(params.get("scope"), "identify");
  assert.equal(params.get("redirect_uri"), origin + "/auth/discord/callback");
  assert.equal(params.get("code_challenge_method"), "S256");
  assert.match(attempt.cookie, /Secure; HttpOnly; SameSite=Lax/);
  const stored = f.sqlite.prepare("SELECT state_hash, verifier FROM discord_oauth_attempts").get();
  assert.notEqual(stored.state_hash, params.get("state"));
  assert.equal(params.get("code_challenge"), createHash("sha256").update(stored.verifier).digest("base64url"));

  const result = await finish(f, attempt);
  assert.equal(result.headers.get("Location"), "/account");
  assert.equal(result.headers.get("Cache-Control"), "no-store");
  assert.match(issuedCookie(result, stateName), /Max-Age=0/);
  assert.match(issuedCookie(result, sessionName), /Secure; HttpOnly; SameSite=Lax/);
  assert.equal(f.requests.length, 2);
  const payload = f.requests[0].init.body;
  assert.equal(payload.get("code_verifier"), stored.verifier);
  assert.equal(payload.get("client_id"), clientId);
  assert.equal(payload.get("redirect_uri"), params.get("redirect_uri"));
  assert.equal(payload.has("client_secret"), false);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS count FROM discord_oauth_attempts").get().count, 0);
  assert.notEqual(f.sqlite.prepare("SELECT token_hash FROM discord_sessions").get().token_hash,
    issuedCookie(result, sessionName).split(";")[0].slice(sessionName.length + 1));
});

test("state and issuer validation stop a callback before any upstream request", async t => {
  const f = fixture(t);
  const attempt = await start(f);
  const mismatched = await finish(f, { ...attempt, stateHeader: stateName + "=" + "a".repeat(43) });
  assert.equal(mismatched.headers.get("Location"), "/auth/signin?error=retry");
  const wrongIssuer = await finish(f, attempt, { iss: "https://other.example" });
  assert.equal(wrongIssuer.headers.get("Location"), "/auth/signin?error=retry");
  assert.equal(f.requests.length, 0);
});

test("concurrent callbacks consume a sign-in attempt exactly once", async t => {
  const f = fixture(t);
  const attempt = await start(f);
  const responses = await Promise.all([finish(f, attempt), finish(f, attempt)]);
  assert.deepEqual(responses.map(response => response.headers.get("Location")).sort(),
    ["/account", "/auth/signin?error=retry"]);
  assert.equal(f.requests.length, 2);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS count FROM discord_sessions").get().count, 1);
});

test("expired sign-in attempts and rejected provider grants do not create sessions", async t => {
  const f = fixture(t, { deny: true });
  const expired = await start(f);
  f.sqlite.exec("UPDATE discord_oauth_attempts SET expires_at = 0");
  assert.equal((await finish(f, expired)).headers.get("Location"), "/auth/signin?error=retry");
  assert.equal(f.requests.length, 0);

  const rejected = await finish(f, await start(f));
  assert.equal(rejected.headers.get("Location"), "/auth/signin?error=retry");
  assert.equal(f.requests.length, 1);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS count FROM discord_sessions").get().count, 0);
});

test("only the configured Discord user receives the head-of-chapters role", async t => {
  const admin = fixture(t);
  const adminSession = await signIn(admin);
  const info = await admin.request("/api/session", { headers: { Cookie: adminSession } });
  assert.deepEqual(await info.json(), { displayName: "Test user", roles: ["head"], chapterIds: [], fundedProjectIds: [] });

  const unknown = fixture(t, { discordId: builderId, displayName: "<External>" });
  const userSession = await signIn(unknown);
  const pending = await unknown.request("/api/session", { headers: { Cookie: userSession } });
  assert.deepEqual((await pending.json()).roles, []);
  const page = await unknown.request("/account", { headers: { Cookie: userSession } });
  assert.match(await page.text(), /Signed in as &lt;External&gt;.*no pilot access assigned/);
});

test("lead and builder grants remain scoped and revoked access disappears from a live session", async t => {
  const f = fixture(t, { discordId: leadId });
  f.sqlite.prepare("INSERT INTO chapter_lead_access (discord_id, chapter_id) VALUES (?, ?)").run(leadId, "ghana");
  f.sqlite.prepare("INSERT INTO funded_builder_access (discord_id, project_id) VALUES (?, ?)").run(leadId, "project-1");
  f.sqlite.prepare("INSERT INTO chapter_lead_access (discord_id, chapter_id) VALUES (?, ?)").run(builderId, "kenya");
  const session = await signIn(f);
  const headers = { Cookie: session };
  assert.deepEqual(await (await f.request("/api/session", { headers })).json(),
    { displayName: "Test user", roles: ["lead", "builder"], chapterIds: ["ghana"], fundedProjectIds: ["project-1"] });
  f.sqlite.prepare("UPDATE chapter_lead_access SET active = 0 WHERE discord_id = ?").run(leadId);
  assert.deepEqual(await (await f.request("/api/session", { headers })).json(),
    { displayName: "Test user", roles: ["builder"], chapterIds: [], fundedProjectIds: ["project-1"] });
});

test("anonymous, expired, and signed-out sessions cannot resolve permissions", async t => {
  const f = fixture(t);
  assert.equal((await f.request("/api/session")).status, 401);
  assert.equal((await f.request("/account")).headers.get("Location"), "/auth/signin");
  const session = await signIn(f);
  const denied = await f.request("/auth/signout", { method: "POST", headers: { Cookie: session, Origin: "https://other.example" } });
  assert.equal(denied.status, 403);
  assert.equal((await f.request("/api/session", { headers: { Cookie: session } })).status, 200);
  const signedOut = await f.request("/auth/signout", { method: "POST", headers: { Cookie: session, Origin: origin } });
  assert.equal(signedOut.status, 303);
  assert.match(issuedCookie(signedOut, sessionName), /Max-Age=0/);
  assert.equal((await f.request("/api/session", { headers: { Cookie: session } })).status, 401);

  const expired = await signIn(f);
  f.sqlite.exec("UPDATE discord_sessions SET expires_at = 0");
  assert.equal((await f.request("/api/session", { headers: { Cookie: expired } })).status, 401);
});

test("the configured callback origin is mandatory", async t => {
  const f = fixture(t);
  const other = new Request("https://wrong.example/auth/discord/start");
  assert.equal((await handleRequest(other, f.env)).status, 421);
  assert.equal((await handleRequest(new Request(origin), { ...f.env, PILOT_ORIGIN: origin + "/suffix" })).status, 503);
});

test("workspace keeps chapters shared while enforcing role and project permissions on the server", async t => {
  let identity = headId;
  const f = fixture(t, { discordId: () => identity });
  const createSession = async id => {
    identity = id;
    return signIn(f);
  };
  const head = await createSession(headId);
  const localLead = await createSession(leadId);
  const builder = await createSession(builderId);
  const otherLead = await createSession("555555555555555555");
  const read = async cookie => (await f.request("/api/workspace", { headers: cookie ? { Cookie: cookie } : {} })).json();
  const write = (cookie, payload, requestOrigin = origin) => f.request("/api/workspace", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: requestOrigin, Cookie: cookie },
    body: JSON.stringify(payload),
  });
  const add = country => ({ action: "chapter-form", country, title: "", city: "" });

  assert.equal((await write("", add("GH"))).status, 401);
  assert.equal((await write(builder, add("GH"))).status, 403);
  assert.equal((await write(head, add("GH"), "https://elsewhere.example")).status, 403);
  assert.equal((await write(head, add("GH"))).status, 200);
  assert.equal((await write(head, add("GH"))).status, 409);
  assert.equal((await write(head, add("JP"))).status, 200);
  const [ghana, japan] = (await read()).chapters.map(chapter => chapter.id);
  assert.match(ghana, /^gh-/);
  assert.match(japan, /^jp-/);

  const grant = (chapter, discord) => write(head, { action: "invite-form", chapter, discord });
  assert.equal((await grant(ghana, leadId)).status, 200);
  assert.equal((await grant(japan, "555555555555555555")).status, 200);
  const form = { action: "edit-form", chapter: ghana, title: "Ghana applications", instructions: "", question: "Local progress?" };
  assert.equal((await write(otherLead, form)).status, 403);
  assert.equal((await write(localLead, form)).status, 200);

  const application = await write(builder, {
    action: "apply-form", chapter: ghana, name: "Pilot project", summary: "Ship a Stellar prototype.",
    category: "Payments", answer: "Confidential chapter answer", formVersion: "1",
    submissionKey: "fe26d6a5-d46b-4f78-9f49-187768291eb5",
  });
  assert.equal(application.status, 200);
  const { project, receipt } = await application.json();
  assert.equal(receipt.state, "pending");
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS count FROM pilot_anchor_jobs").get().count, 1);
  const accessReceipt = cookie => f.request("/api/receipts/" + receipt.id, { headers: { Cookie: cookie } });
  assert.equal((await accessReceipt(otherLead)).status, 404);
  const proof = await (await accessReceipt(builder)).json();
  assert.equal(createHash("sha256").update(proof.payload).digest("hex"), receipt.digest);
  assert.equal(JSON.parse(proof.payload).record.form.version, 1);
  const duplicate = await write(builder, {
    action: "apply-form", chapter: ghana, name: "Pilot project", summary: "Ship a Stellar prototype.",
    category: "Payments", answer: "Confidential chapter answer", formVersion: "1",
    submissionKey: "fe26d6a5-d46b-4f78-9f49-187768291eb5",
  });
  assert.equal((await duplicate.json()).receipt.id, receipt.id);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS count FROM pilot_projects").get().count, 1);
  assert.equal(project.question, "Local progress?");
  assert.deepEqual((await read()).projects, []);
  assert.deepEqual((await read()).publicBatches, []);
  assert.equal((await read(head)).projects[0].answer, "Confidential chapter answer");
  assert.equal((await read(localLead)).projects[0].answer, "Confidential chapter answer");
  assert.equal((await read(otherLead)).projects[0].answer, undefined);

  const vote = { action: "vote-form", chapter: japan, project: project.id, vote: "Support" };
  assert.equal((await write(localLead, vote)).status, 403);
  assert.equal((await write(otherLead, vote)).status, 200);
  assert.deepEqual((await read(head)).votes[project.id], [[japan, "Support"]]);
  assert.equal((await write(otherLead, { ...vote, vote: "Recuse" })).status, 200);
  assert.deepEqual((await read(head)).votes[project.id], [[japan, "Recuse"]]);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS count FROM pilot_vote_revisions").get().count, 2);

  const referral = { action: "referral-form", chapter: ghana, project: project.id, reason: "Ready to build." };
  assert.equal((await write(otherLead, { ...referral, chapter: japan })).status, 409);
  assert.equal((await write(localLead, referral)).status, 200);
  assert.equal((await write(localLead, referral)).status, 409);
  assert.equal((await read(otherLead)).referrals[project.id], undefined);
  assert.equal((await read(head)).referrals[project.id].reason, "Ready to build.");
  f.sqlite.prepare("UPDATE pilot_projects SET referral_at = '2026-11-23T10:00:00.000Z' WHERE id = ?").run(project.id);
  const publicProject = { name: "Pilot project", chapter: "Ghana", category: "Payments", status: "selected" };
  assert.deepEqual((await read()).publicBatches, [{ month: "2026-11", projects: [publicProject] }]);

  const milestone = { action: "update-form", project: project.id, milestone: "Shipped a prototype.", demo: "", status: "Draft" };
  assert.equal((await write(builder, milestone)).status, 403);
  const award = { action: "activate-award-form", project: project.id, reference: "SDF fixture 001" };
  assert.equal((await write(otherLead, award)).status, 403);
  assert.equal((await write(builder, award)).status, 403);
  assert.equal((await write(localLead, award)).status, 200);
  assert.equal((await write(head, award)).status, 200);
  assert.equal((await write(head, { ...award, reference: "Different decision" })).status, 409);
  assert.equal(f.sqlite.prepare("SELECT recorded_by FROM pilot_award_activations WHERE project = ?").get(project.id).recorded_by, leadId);
  assert.deepEqual((await read()).publicBatches, [{ month: "2026-11", projects: [{ ...publicProject, status: "funded" }] }]);
  assert.equal((await write(builder, milestone)).status, 200);
  assert.equal((await read(builder)).updates[0].status, "Draft");
  assert.deepEqual((await read(head)).updates, []);
  const submitted = { ...milestone, status: "Submitted", submissionKey: "fe26d6a5-d46b-4f78-9f49-187768291eb5" };
  assert.equal((await write(builder, submitted)).status, 200);
  assert.equal((await write(builder, submitted)).status, 200);
  assert.equal((await read(head)).updates[0].status, "Submitted");
  assert.equal((await read(builder)).updates.length, 1);
  const update = (await read(head)).updates[0].updateId;
  assert.equal((await read(builder)).updates[0].delivery, "ready");
  const exported = cookie => f.request("/api/handoff?" + new URLSearchParams({ update }), { headers: { Cookie: cookie } });
  assert.equal((await exported(builder)).status, 404);
  const bundle = await (await exported(head)).json();
  assert.equal(bundle.awardReference, award.reference);
  assert.equal(bundle.milestone, milestone.milestone);
  assert.ok(!Object.hasOwn(bundle, "discordId"));
  const acknowledgment = { action: "acknowledge-handoff-form", update, reference: "Reviewer fixture 002" };
  assert.equal((await write(builder, acknowledgment)).status, 403);
  assert.equal((await write(head, acknowledgment)).status, 200);
  assert.equal((await read(builder)).updates[0].delivery, "acknowledged");
  f.sqlite.prepare("UPDATE funded_builder_access SET active = 0 WHERE discord_id = ?").run(builderId);
  assert.deepEqual((await read(builder)).projects, []);
  assert.equal((await write(builder, milestone)).status, 403);
  const revoke = { action: "revoke-lead-form", chapter: ghana, discord: leadId };
  assert.equal((await write(otherLead, revoke)).status, 403);
  assert.equal((await write(head, revoke)).status, 200);
  assert.equal((await write(localLead, form)).status, 403);
  assert.deepEqual((await read(localLead)).projects, []);
});

test("the first Head enrollment verifies the unique Discord username and keeps the permanent account ID", async t => {
  const expected = "justice0007";
  let profile = { id: leadId, username: "other", global_name: expected, discriminator: "0" };
  const f = fixture(t, { profile: () => profile });
  delete f.env.PILOT_ADMIN_DISCORD_ID;
  f.env.PILOT_ADMIN_DISCORD_USERNAME = expected;
  const roles = async cookie => (await (await f.request("/api/session", { headers: { Cookie: cookie } })).json()).roles;

  assert.deepEqual(await roles(await signIn(f)), []);
  profile = { id: leadId, username: expected, discriminator: "1234" };
  assert.deepEqual(await roles(await signIn(f)), []);

  profile = { id: headId, username: expected, discriminator: "0" };
  assert.deepEqual(await roles(await signIn(f)), ["head"]);
  assert.equal(f.sqlite.prepare("SELECT discord_id FROM pilot_head_assignment").get().discord_id, headId);

  profile = { id: builderId, username: expected, discriminator: "0" };
  assert.deepEqual(await roles(await signIn(f)), []);
  profile = { id: headId, username: "renamed", discriminator: "0" };
  assert.deepEqual(await roles(await signIn(f)), ["head"]);

  f.env.PILOT_ADMIN_DISCORD_ID = builderId;
  assert.deepEqual(await roles(await signIn(f)), []);
  profile = { id: builderId, username: expected, discriminator: "0" };
  assert.deepEqual(await roles(await signIn(f)), ["head"]);
});

test("the Blockradar webhook checks the exact signed bytes and records qualifying deliveries once", async t => {
  const f = fixture(t);
  f.env.BLOCKRADAR_TESTNET_WALLET = "pilot-wallet";
  f.env.BLOCKRADAR_TESTNET_KEY = "test-webhook-key";
  const event = { event: "signed.success", data: {
    id: "provider-event-id", wallet: { id: "pilot-wallet" }, network: "testnet", confirmed: false,
    reference: "a".repeat(64), hash: "b".repeat(64),
  } };
  const body = JSON.stringify(event, null, 2);
  const sign = value => createHmac("sha512", f.env.BLOCKRADAR_TESTNET_KEY).update(value).digest("hex");
  const deliver = (receivedBody, signature) => f.request("/api/webhooks/blockradar", {
    method: "POST", headers: { "x-blockradar-signature": signature }, body: receivedBody,
  });

  assert.equal((await deliver(body + " ", sign(body))).status, 401);
  assert.equal((await deliver(body, sign(body))).status, 200);
  assert.equal((await deliver(body, sign(body))).status, 200);
  event.data.confirmed = true;
  const broadcast = JSON.stringify(event);
  assert.equal((await deliver(broadcast, sign(broadcast))).status, 200);
  const stored = f.sqlite.prepare("SELECT provider_id, confirmed FROM pilot_blockradar_events").all();
  assert.deepEqual(stored.map(({ provider_id, confirmed }) => [provider_id, confirmed]), [["provider-event-id", 1]]);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS count FROM pilot_receipts").get().count, 0);
});

test("an invited Discord lead acquires one Testnet child wallet and reuses it", async t => {
  const f = fixture(t);
  await signIn(f);
  f.sqlite.prepare("INSERT INTO chapter_lead_access (discord_id, chapter_id) VALUES (?, 'ghana')").run(headId);
  const addresses = [];
  const requests = [];
  const upstream = async (_url, init) => {
    requests.push(init.method || "GET");
    if (!init.method) return Response.json({ data: addresses });
    const { name } = JSON.parse(init.body);
    const child = {
      id: "30367ddf-b249-47e6-8923-897e4c78daba",
      address: "GBUO6QPGP2KOWZRMWSNTYYLIN7JGGEL7XFUEDPF7TUQYZTLP2I6TNERO",
      name, isActive: true, network: "testnet", blockchain: { slug: "stellar" },
    };
    addresses.push(child);
    return Response.json({ data: child });
  };
  f.env.BLOCKRADAR_TESTNET_WALLET = "pilot-wallet";
  f.env.BLOCKRADAR_TESTNET_KEY = "test-wallet-key";
  await provisionLeadWallet(f.env, upstream);
  await signIn(f);
  await provisionLeadWallet(f.env, upstream);
  assert.deepEqual(requests, ["GET", "POST"]);
  const wallet = f.sqlite.prepare("SELECT discord_id, stellar_address, state FROM pilot_lead_wallets").get();
  assert.equal(wallet.discord_id, headId);
  assert.equal(wallet.stellar_address, addresses[0].address);
  assert.equal(wallet.state, "ready");
  f.sqlite.prepare("UPDATE chapter_lead_access SET active = 0").run();
  await provisionLeadWallet(f.env, upstream);
  assert.deepEqual(requests, ["GET", "POST"]);
});

test("native chapter forms validate typed answers and preserve the submitted form version", async t => {
  let identity = headId;
  const f = fixture(t, { discordId: () => identity });
  const as = async id => {
    identity = id;
    return signIn(f);
  };
  const head = await as(headId);
  const lead = await as(leadId);
  const builder = await as(builderId);
  const otherLeadId = "555555555555555555";
  const otherLead = await as(otherLeadId);
  const write = (cookie, body) => f.request("/api/workspace", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const read = async cookie => (await (await f.request("/api/workspace", { headers: { Cookie: cookie } })).json());
  await write(head, { action: "chapter-form", country: "GH", title: "", city: "" });
  await write(head, { action: "chapter-form", country: "JP", title: "", city: "" });
  const [chapter, otherChapter] = (await read(head)).chapters.map(item => item.id);
  await write(head, { action: "invite-form", chapter, discord: leadId });
  await write(head, { action: "invite-form", chapter: otherChapter, discord: otherLeadId });

  const fields = [
    { id: "progress", title: "What is ready today?", type: "dropdown", required: true, choices: ["Idea", "Prototype"] },
    { id: "team", title: "Team name", type: "short_text", required: true },
    { id: "demo", title: "Demo link", type: "url", required: false },
    { id: "notes", title: "Local plans", type: "long_text", required: false },
  ];
  const edit = { action: "edit-form", chapter, title: "Ghana intake", instructions: "", previousVersion: 0, fields };
  assert.equal((await write(otherLead, edit)).status, 403);
  assert.equal((await write(lead, { ...edit, fields: [...fields, fields[0]] })).status, 400);
  assert.equal((await write(lead, edit)).status, 200);
  assert.deepEqual((await read(builder)).forms[chapter].fields, fields);
  assert.equal((await write(lead, edit)).status, 409);

  const application = {
    action: "apply-form", chapter, name: "Native intake project", category: "Payments", summary: "Ship our test prototype.",
    formVersion: 1, submissionKey: "f5150b3e-e55e-4e3c-a111-43b5e7c879e5",
    responses: { progress: "Prototype", team: "Example team", demo: "https://demo.example/prototype" },
  };
  assert.equal((await write(builder, { ...application, responses: { team: "Example team" } })).status, 400);
  assert.equal((await write(builder, { ...application, responses: { ...application.responses, progress: "Invented" } })).status, 400);
  assert.equal((await write(builder, { ...application, responses: { ...application.responses, demo: "javascript:alert(1)" } })).status, 400);

  const response = await write(builder, application);
  assert.equal(response.status, 200);
  const { project, receipt } = await response.json();
  assert.equal(project.responses.length, fields.length);
  assert.equal(project.responses[3].value, "");
  assert.deepEqual((await read(head)).projects[0].responses, project.responses);
  assert.deepEqual((await read(lead)).projects[0].responses, project.responses);
  assert.equal((await read(otherLead)).projects[0].responses, undefined);
  const edited = { ...edit, previousVersion: 1, fields: fields.slice(1) };
  assert.equal((await write(lead, edited)).status, 200);
  const retry = await write(builder, application);
  assert.equal((await retry.json()).receipt.id, receipt.id);
  assert.equal((await write(builder, { ...application, submissionKey: crypto.randomUUID() })).status, 409);
  const proof = await (await f.request("/api/receipts/" + receipt.id, { headers: { Cookie: builder } })).json();
  assert.equal(createHash("sha256").update(proof.payload).digest("hex"), receipt.digest);
  const { form, responses } = JSON.parse(proof.payload).record;
  assert.equal(form.version, 1);
  assert.deepEqual(form.fields, fields);
  assert.deepEqual(responses, project.responses);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS count FROM pilot_projects").get().count, 1);
});

test("Testnet recovery preserves a prior deployment proof and requeues its receipt for a replacement registry", async t => {
  let identity = headId;
  const f = fixture(t, { discordId: () => identity });
  const head = await signIn(f);
  identity = builderId;
  const builder = await signIn(f);
  const post = (cookie, body) => f.request("/api/workspace", {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  await post(head, { action: "chapter-form", country: "GH", title: "", city: "" });
  const chapter = f.sqlite.prepare("SELECT id FROM pilot_chapters").get().id;
  const { receipt } = await (await post(builder, { action: "apply-form", chapter, name: "Replay fixture",
    category: "Payments", summary: "Synthetic recovery rehearsal.", formVersion: 0,
    submissionKey: "fe26d6a5-d46b-4f78-9f49-187768291eb5" })).json();
  const previousContract = "C" + "A".repeat(55);
  const transaction = "a".repeat(64);
  f.sqlite.prepare("UPDATE pilot_anchor_jobs SET state = 'confirmed', contract = ?, transaction_hash = ? WHERE receipt = ?")
    .run(previousContract, transaction, receipt.id);
  f.sqlite.prepare("INSERT INTO pilot_anchor_proofs VALUES (?, ?, ?, 'writer', 100, 'recorded-event')")
    .run(receipt.id, previousContract, transaction);
  const replay = { action: "replay-testnet-receipt", receipt: receipt.id, previousContract };
  f.env.STELLAR_TESTNET_CONTRACT = previousContract;
  assert.equal((await post(head, replay)).status, 409);
  f.env.STELLAR_TESTNET_CONTRACT = "C" + "B".repeat(55);
  assert.equal((await post(builder, replay)).status, 403);
  assert.equal((await post(head, replay)).status, 200);
  assert.equal((await post(head, replay)).status, 409);
  const details = await (await f.request("/api/receipts/" + receipt.id, { headers: { Cookie: builder } })).json();
  assert.equal(details.state, "pending");
  assert.equal(details.digest, receipt.digest);
  assert.equal(details.proofs[0].transactionHash, transaction);
});

test("ZK round enrollment stays scoped and project selection waits for a finalized tally", async t => {
  let identity = headId;
  const f = fixture(t, { discordId: () => identity });
  f.env.STELLAR_ZK_TESTNET_CONTRACT = "CCDFH5DGTJGZGFYBJHLAESJKOABNEBG4DHMCKBYEOMWH5N2HELZ3QJ26";
  f.env.STELLAR_ZK_BALLOTS_ENABLED = "true";
  f.env.STELLAR_ZK_CUSTODY_MODE = "single-operator";
  const head = await signIn(f);
  const write = (cookie, body, path = "/api/workspace") => f.request(path, {
    method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  await write(head, { action: "chapter-form", country: "GH", title: "", city: "" });
  const chapter = f.sqlite.prepare("SELECT id FROM pilot_chapters").get().id;
  const applied = await write(head, { action: "apply-form", chapter, name: "ZK fixture",
    category: "Payments", summary: "Synthetic project.", formVersion: 0,
    submissionKey: "fe26d6a5-d46b-4f78-9f49-187768291eb5" });
  const { project } = await applied.json();
  const selection = { action: "referral-form", project: project.id, chapter, reason: "Selection following the cross-chapter review." };
  const pendingSelection = await reviewZkSelection(f.env, project.id, () => assert.fail("No ballot was registered"));
  assert.equal(pendingSelection.status, 409);
  const round = (cookie, body) => write(cookie, { project: project.id, ...body }, "/api/zk/round");
  const now = Math.floor(Date.now() / 1000);
  assert.equal((await round(head, { action: "create", opensAt: now + 1800, closesAt: now + 3600 })).status, 200);
  assert.equal((await round(head, { action: "freeze" })).status, 409);
  assert.equal((await round(head, { action: "enroll", commitment: "1".padStart(64, "0") })).status, 403);
  const enrollments = [];
  for (let index = 1; index <= 5; index++) {
    identity = "66666666666666666" + index;
    await write(head, { action: "invite-form", chapter, discord: identity });
    const cookie = await signIn(f);
    const commitment = String(index).padStart(64, "0");
    assert.equal((await round(cookie, { action: "enroll", commitment })).status, 400);
    assert.equal((await round(cookie, { action: "enroll", commitment, custodyAcknowledged: true })).status, 200);
    assert.equal((await round(cookie, { action: "enroll", commitment, custodyAcknowledged: true })).status, 200);
    enrollments.push({ cookie, commitment });
  }
  assert.equal((await round(enrollments[0].cookie, { action: "enroll", commitment: "6".padStart(64, "0"), custodyAcknowledged: true })).status, 409);
  assert.equal((await round(enrollments[0].cookie, { action: "freeze" })).status, 403);
  assert.equal((await round(head, { action: "freeze" })).status, 200);
  assert.equal((await round(enrollments[0].cookie, { action: "enroll", commitment: enrollments[0].commitment })).status, 409);
  const result = await (await f.request("/api/zk/round?" + new URLSearchParams({ project: project.id }),
    { headers: { Cookie: enrollments[0].cookie } })).json();
  assert.ok(result.enrolled);
  assert.equal(result.custody, "single-operator");
  assert.equal(result.round.state, "frozen");
  assert.deepEqual(result.round.commitments, enrollments.map(entry => entry.commitment));
  assert.equal(result.round.enrolledCount, 5);
  const open = { action: "open-on-chain" };
  assert.equal((await round(enrollments[0].cookie, open)).status, 403);
  assert.equal((await round(head, open)).status, 503);
  const adminKey = Keypair.random();
  f.env.STELLAR_ZK_TESTNET_OPERATOR_SECRET = adminKey.secret();
  f.env.STELLAR_ZK_TESTNET_RELAY_SECRET = adminKey.secret();
  assert.equal((await round(head, open)).status, 503);
  f.env.STELLAR_ZK_TESTNET_RELAY_SECRET = Keypair.random().secret();
  const headRound = await (await f.request("/api/zk/round?project=" + project.id, { headers: { Cookie: head } })).json();
  assert.equal(headRound.canOperate, true);
  assert.equal((await round(head, { action: "activate-trustee", trustee: 1, proof: "bad" })).status, 400);
  assert.equal((await write(enrollments[0].cookie, { action: "vote-form", project: project.id, chapter, vote: "Support" })).status, 409);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS count FROM pilot_vote_revisions").get().count, 0);

  assert.equal((await write(enrollments[0].cookie, selection)).status, 409);
  const publicView = async () => (await f.request("/api/workspace")).json();
  assert.deepEqual((await publicView()).publicBatches, []);

  f.sqlite.prepare("UPDATE pilot_zk_rounds SET opens_at = ?, closes_at = ? WHERE id = ?")
    .run(now - 120, now - 60, result.round.id);
  const lead = { id: "666666666666666661", roles: ["lead"], chapterIds: [chapter], fundedProjectIds: [] };
  const selectWith = readChain => writeWorkspace(f.env.DB, lead, selection, id => reviewZkSelection(f.env, id, readChain));
  const tally = [{ support: 1, review: 2, recuse: 2 }];
  f.env.STELLAR_ZK_BALLOTS_ENABLED = "false";
  assert.equal((await write(enrollments[0].cookie, selection)).status, 503);
  const paused = await (await f.request("/api/workspace", { headers: { Cookie: head } })).json();
  assert.equal(paused.zkConfigured, false);
  assert.deepEqual(paused.zkProjects, [project.id]);
  f.env.STELLAR_ZK_BALLOTS_ENABLED = "true";
  assert.equal((await selectWith(async () => ({ ballot: { tally: [] } }))).status, 409);
  assert.equal((await selectWith(async () => ({ ballot: { cancelled: true, tally } }))).status, 409);
  assert.deepEqual((await publicView()).publicBatches, []);
  const accepted = await selectWith(async (_env, roundId) => {
    assert.equal(roundId, result.round.id);
    return { ballot: { cancelled: false, tally } };
  });
  assert.equal(accepted.message, "Chapter referral recorded.");
  assert.deepEqual((await publicView()).publicBatches[0].projects,
    [{ name: "ZK fixture", chapter: "Ghana", category: "Payments", status: "selected" }]);
});

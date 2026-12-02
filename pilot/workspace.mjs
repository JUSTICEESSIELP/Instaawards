import { activateConfirmedAward, acknowledgeHandoff } from "./handoff.mjs";
import { normalizeFields, validateIntakeResponses } from "./intake-fields.mjs";
import { leadGrantStatement } from "./lead-invite-emails.mjs";
import { createReceipt, queueReceipt, receiptOverview } from "./receipts.mjs";
import countryCenters from "../ui/chapter-countries.json" with { type: "json" };

const countryNames = new Intl.DisplayNames("en", { type: "region" });
const categories = ["Payments", "Infrastructure", "Developer tools", "Stablecoins", "Wallets", "Other"];
const votes = ["Support", "Needs more review", "Recuse"];
const discordId = /^[0-9]{17,20}$/;
const text = (value, limit) => typeof value === "string" && value.length <= limit ? value.trim() : null;
const hasRole = (session, role) => session.roles.includes(role);
const leadOf = (session, chapter) => session.chapterIds.includes(chapter);

function error(status, message) {
  return { status, error: message };
}

function projectView(project, privateFields = false) {
  const { id, chapter, name, category, summary, date, status, question, answer } = project;
  const responses = privateFields ? JSON.parse(project.responses_json) : [];
  return {
    id, chapter, name, category, summary, date, status, initials: name.slice(0, 2).toUpperCase(), color: "blue",
    ...(privateFields ? { question, answer } : {}),
    ...(responses.length ? { responses } : {}),
  };
}

export async function readWorkspace(db, session) {
  const staff = session && (hasRole(session, "head") || hasRole(session, "lead"));
  const head = staff && hasRole(session, "head");
  const chapterScope = JSON.stringify(session?.chapterIds || []);
  const projectScope = JSON.stringify(session?.fundedProjectIds || []);
  const [chapters, forms, selected] = (await db.batch([
    db.prepare("SELECT * FROM pilot_chapters ORDER BY title, id"),
    db.prepare("SELECT * FROM pilot_forms"),
    db.prepare(`SELECT project.name, chapter.title AS chapter, project.category,
      substr(COALESCE(project.referral_at, award.recorded_at), 1, 7) AS month,
      CASE WHEN project.status = 'funded' AND award.project IS NOT NULL THEN 'funded' ELSE 'selected' END AS status
      FROM pilot_projects AS project JOIN pilot_chapters AS chapter ON chapter.id = project.chapter
      LEFT JOIN pilot_award_activations AS award ON award.project = project.id
      WHERE project.status IN ('referred', 'funded') AND COALESCE(project.referral_at, award.recorded_at) IS NOT NULL
      ORDER BY month DESC, chapter.title, project.name, project.id`),
  ])).map(result => result.results);
  const publicBatches = Object.entries(Object.groupBy(selected, project => project.month)).map(([month, rows]) => ({
    month, projects: rows.map(({ month: _month, ...project }) => project),
  }));
  const data = {
    chapters: chapters.map(chapter => ({
      ...chapter, lead: "Chapter team", initials: chapter.countryCode, color: "lavender",
    })),
    forms: Object.fromEntries(forms.map(({ chapter, fields_json, ...form }) => [chapter, { ...form, fields: JSON.parse(fields_json) }])),
    publicBatches, projects: [], votes: {}, ownVotes: {}, referrals: {}, updates: [], invites: [], receipts: {},
  };
  if (!session || (!staff && !hasRole(session, "builder"))) return data;

  const projectFilter = staff ? "" : "WHERE status = 'funded' AND id IN (SELECT value FROM json_each(?))";
  const projects = db.prepare(`SELECT * FROM pilot_projects ${projectFilter} ORDER BY date DESC, rowid DESC`).bind(...(staff ? [] : [projectScope]));
  const updateFilter = `WHERE (status = 'Submitted' AND (? = 1 OR pilot_updates.project IN (
    SELECT id FROM pilot_projects WHERE chapter IN (SELECT value FROM json_each(?))
  ))) OR (discord_id = ? AND pilot_updates.project IN (SELECT value FROM json_each(?)))`;
  const updates = db.prepare(`SELECT pilot_updates.project AS id, pilot_updates.id AS updateId, milestone, demo, status, time,
      CASE WHEN handoff.update_id IS NOT NULL THEN 'acknowledged'
           WHEN status = 'Submitted' AND award.project IS NOT NULL THEN 'ready' END AS delivery
    FROM pilot_updates LEFT JOIN pilot_update_handoffs AS handoff ON handoff.update_id = pilot_updates.id
    LEFT JOIN pilot_award_activations AS award ON award.project = pilot_updates.project
      ${updateFilter} ORDER BY time DESC`)
    .bind(head ? 1 : 0, chapterScope, session.id, projectScope);
  const statements = [projects, updates];
  if (staff) statements.push(db.prepare(`SELECT revision.project, revision.chapter, revision.vote, revision.discord_id
    FROM pilot_vote_revisions AS revision WHERE revision.id = (
      SELECT MAX(current.id) FROM pilot_vote_revisions AS current
        WHERE current.project = revision.project AND current.discord_id = revision.discord_id
    ) ORDER BY revision.id`));
  if (head) statements.push(db.prepare(`SELECT grant.chapter_id AS chapter, grant.discord_id AS discord, grant.discord_username AS username,
    invite.status AS dmStatus, invite.failure AS dmFailure FROM chapter_lead_access AS grant
    LEFT JOIN pilot_lead_invite_dms AS invite ON invite.discord_id = grant.discord_id AND invite.chapter_id = grant.chapter_id
    WHERE grant.active = 1`));
  if (head) statements.push(db.prepare(`SELECT email.id, email.chapter, email.username, email.email, email.mode, email.status,
    email.expires_at AS expiresAt, email.discord_id IS NOT NULL AS hasAccount, dm.status AS dmStatus FROM pilot_lead_invite_emails AS email
    LEFT JOIN pilot_lead_invite_dms AS dm ON dm.discord_id = email.discord_id AND dm.chapter_id = email.chapter
    WHERE email.status != 'cancelled'`));
  const [projectRows, updateRows, voteRows, inviteRows, emailRows] = (await db.batch(statements)).map(result => result.results);

  for (const project of projectRows) {
    const canRead = head || leadOf(session, project.chapter) || session.fundedProjectIds.includes(project.id);
    data.projects.push(projectView(project, canRead));
    if (canRead && project.referral_at) {
      data.referrals[project.id] = { reason: project.referral_reason, chapter: project.chapter, time: project.referral_at };
    }
  }
  for (const { project, chapter, vote, discord_id } of voteRows || []) {
    data.votes[project] ||= [];
    data.votes[project].push([chapter, vote]);
    if (discord_id === session.id) data.ownVotes[project] = vote;
  }
  const receiptScope = JSON.stringify(projectRows.filter(project => head || leadOf(session, project.chapter)
    || session.fundedProjectIds.includes(project.id)).map(project => project.id));
  const receipts = await db.prepare(`SELECT receipt.id, receipt.project, receipt.kind, receipt.digest, receipt.created_at,
      job.state, job.contract, job.transaction_hash, job.ledger FROM pilot_receipts AS receipt
      JOIN pilot_anchor_jobs AS job ON job.receipt = receipt.id WHERE receipt.project IN (SELECT value FROM json_each(?))`)
    .bind(receiptScope).all();
  for (const receipt of receipts.results) {
    data.receipts[receipt.project] ||= {};
    data.receipts[receipt.project][receipt.kind] = receiptOverview(receipt);
  }
  data.updates = updateRows;
  data.invites = inviteRows || [];
  if (head) data.emailInvites = emailRows;
  return data;
}

export async function writeWorkspace(db, session, body, checkSelection) {
  if (!body || typeof body !== "object") return error(400, "Invalid request.");
  const { action } = body;
  const chapter = text(body.chapter, 64);
  const projectId = text(body.project, 64);
  const now = new Date().toISOString();

  if (["chapter-form", "invite-form", "revoke-lead-form", "retry-invite-dm"].includes(action) && !hasRole(session, "head")) {
    return error(403, "Only the Head of chapters can manage chapters and access.");
  }

  switch (action) {
    case "chapter-form": {
      const country = text(body.country, 2);
      const title = text(body.title, 80);
      const city = text(body.city, 80);
      if (!country || !Object.hasOwn(countryCenters, country) || title === null || city === null) {
        return error(400, "Choose a country and check the chapter details.");
      }
      const label = title || countryNames.of(country);
      const slug = label.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 42);
      const id = [country.toLowerCase(), slug, crypto.randomUUID().slice(0, 8)].filter(Boolean).join("-");
      const result = await db.prepare(`INSERT INTO pilot_chapters (id, countryCode, title, city) VALUES (?, ?, ?, ?)
        ON CONFLICT (countryCode, title) DO NOTHING RETURNING id`).bind(id, country, label, city).first();
      return result ? { message: "Chapter added to the globe." } : error(409, "A chapter with that name already exists in this country.");
    }
    case "invite-form": {
      if (!chapter || typeof body.discord !== "string" || !discordId.test(body.discord)) return error(400, "Select a chapter and enter a Discord username.");
      const active = await leadGrantStatement(db, { id: body.discord, chapter, username: null }).first();
      return active ? { message: "Chapter lead access saved." } : error(404, "Chapter not found.");
    }
    case "revoke-lead-form": {
      if (!chapter || typeof body.discord !== "string" || !discordId.test(body.discord)) return error(400, "Check the chapter and Discord User ID.");
      const revoked = await db.prepare(`UPDATE chapter_lead_access SET active = 0
        WHERE discord_id = ? AND chapter_id = ? AND active = 1 RETURNING chapter_id`).bind(body.discord, chapter).first();
      return revoked ? { message: "Chapter lead access revoked." } : error(404, "This account has no active access for that chapter.");
    }
    case "retry-invite-dm": {
      if (!chapter || typeof body.discord !== "string" || !discordId.test(body.discord)) return error(400, "Check the chapter and Discord User ID.");
      const queued = await db.prepare(`UPDATE pilot_lead_invite_dms SET status = 'pending', failure = NULL, attempts = 0, next_attempt = 0
        WHERE discord_id = ? AND chapter_id = ? AND status = 'failed' AND EXISTS (
          SELECT 1 FROM chapter_lead_access WHERE discord_id = ? AND chapter_id = ? AND active = 1
        ) RETURNING nonce`).bind(body.discord, chapter, body.discord, chapter).first();
      return queued ? { message: "Discord invite queued again." } : error(409, "This Discord invite is unavailable for retry.");
    }
    case "edit-form": {
      if (!leadOf(session, chapter)) return error(403, "This form belongs to another chapter.");
      const title = text(body.title, 90);
      const instructions = text(body.instructions, 300);
      const question = body.fields === undefined ? text(body.question, 100) : "";
      if (!title || instructions === null || question === null) return error(400, "Check the form title and instructions.");
      const fields = body.fields === undefined ? undefined : normalizeFields(body.fields);
      if (fields === null) return error(400, "Check question titles, types, and dropdown options. A form can have up to eight chapter questions.");
      const previous = body.previousVersion ?? null;
      if (previous !== null && (!Number.isSafeInteger(previous) || previous < 0)) return error(400, "Invalid form version.");
      const schema = fields === undefined ? null : JSON.stringify(fields);
      const saved = await db.prepare(`INSERT INTO pilot_forms (chapter, title, instructions, question, fields_json)
        SELECT ?, ?, ?, ?, COALESCE(?, '[]')
        WHERE ? IS NULL OR ? = COALESCE((SELECT version FROM pilot_forms WHERE chapter = ?), 0)
        ON CONFLICT (chapter) DO UPDATE SET title = excluded.title, instructions = excluded.instructions,
          question = excluded.question, fields_json = COALESCE(?, pilot_forms.fields_json), version = pilot_forms.version + 1
        RETURNING version`).bind(chapter, title, instructions, question, schema, previous, previous, chapter, schema).first();
      return saved ? { message: "Chapter form saved." } : error(409, "The chapter form changed. Reload it before saving.");
    }
    case "apply-form": {
      const name = text(body.name, 80);
      const summary = text(body.summary, 2000);
      const answer = text(body.answer ?? "", 1200);
      const submissionKey = body.submissionKey;
      const formVersion = Number(body.formVersion);
      if (!chapter || !name || !summary || answer === null || !categories.includes(body.category)
          || typeof submissionKey !== "string" || !/^[a-f0-9-]{36}$/.test(submissionKey)
          || !Number.isSafeInteger(formVersion) || formVersion < 0) return error(400, "Check the required application fields.");

      const recorded = () => db.prepare(`SELECT project.*, receipt.id AS receipt_id, receipt.digest, receipt.created_at,
          job.state, job.contract, job.transaction_hash, job.ledger
        FROM pilot_projects AS project JOIN pilot_receipts AS receipt ON receipt.project = project.id AND receipt.kind = 'intake'
          JOIN pilot_anchor_jobs AS job ON job.receipt = receipt.id
        WHERE project.applicant = ? AND project.submission_key = ? AND project.chapter = ?`)
        .bind(session.id, submissionKey, chapter).first();
      const result = row => ({
        message: "Application received.", project: projectView(row, true),
        receipt: receiptOverview({ ...row, id: row.receipt_id, kind: "intake" }),
      });
      const previous = await recorded();
      if (previous) return result(previous);

      const savedForm = await db.prepare(`SELECT chapter.id, chapter.title AS chapter_title, form.title, form.instructions, form.question, form.fields_json,
        COALESCE(form.version, 0) AS version FROM pilot_chapters AS chapter LEFT JOIN pilot_forms AS form ON form.chapter = chapter.id
        WHERE chapter.id = ?`).bind(chapter).first();
      if (!savedForm) return error(404, "Chapter not found.");
      const { fields_json, ...form } = savedForm;
      if (form.version !== formVersion) return error(409, "The chapter form changed. Reload it before submitting.");
      const fields = JSON.parse(fields_json ?? "[]");
      const validation = validateIntakeResponses(fields, body.responses);
      if (validation.error) return error(400, validation.error);
      const { responses } = validation;
      const id = "IA-" + crypto.randomUUID().replaceAll("-", "").toUpperCase();
      const date = now.slice(0, 10);
      const question = form.question || "";
      const response = question ? answer : "";
      const receipt = await createReceipt("intake", {
        project: id, chapter, applicant: session.id, name, category: body.category, summary, date, form, answer: response,
        ...(fields.length ? { form: { ...form, fields }, responses } : {}),
      }, now);
      await db.batch([
        db.prepare(`INSERT INTO pilot_projects
          (id, chapter, applicant, name, category, summary, date, question, answer, submission_key, form_version, responses_json)
          SELECT ?, chapter.id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM pilot_chapters AS chapter
            LEFT JOIN pilot_forms AS form ON form.chapter = chapter.id WHERE chapter.id = ? AND COALESCE(form.version, 0) = ?
          ON CONFLICT (applicant, submission_key) DO NOTHING`)
          .bind(id, session.id, name, body.category, summary, date, question, response, submissionKey, formVersion, JSON.stringify(responses), chapter, formVersion),
        ...queueReceipt(db, receipt, "project.id = ?", id),
      ]);
      const saved = await recorded();
      return saved ? result(saved) : error(409, "The chapter form changed. Reload it before submitting.");
    }
    case "vote-form": {
      if (!leadOf(session, chapter)) return error(403, "A chapter lead must cast this vote.");
      if (!projectId || !votes.includes(body.vote)) return error(400, "Choose a valid vote.");
      const hasEncryptedBallot = `SELECT 1 FROM pilot_zk_rounds WHERE project = ? AND root IS NOT NULL`;
      const vote = await db.prepare(`INSERT INTO pilot_vote_revisions (project, discord_id, chapter, vote, voted_at)
        SELECT id, ?, ?, ?, ? FROM pilot_projects WHERE id = ? AND NOT EXISTS (${hasEncryptedBallot}) RETURNING project`)
        .bind(session.id, chapter, body.vote, now, projectId, projectId).first();
      if (vote) return { message: "Chapter vote recorded." };
      const usesEncryptedBallot = await db.prepare(hasEncryptedBallot).bind(projectId).first();
      return usesEncryptedBallot ? error(409, "This project uses an encrypted ballot.") : error(404, "Project not found.");
    }
    case "referral-form": {
      if (!leadOf(session, chapter)) return error(403, "A chapter lead must record this referral.");
      const reason = text(body.reason, 1500);
      if (!projectId || !reason) return error(400, "Enter a referral reason.");
      const intake = await db.prepare(`SELECT id, digest FROM pilot_receipts WHERE project = ? AND kind = 'intake'`).bind(projectId).first();
      if (!intake) return error(409, "An intake receipt is required before recording a referral.");
      const ballot = await checkSelection(projectId);
      if (ballot.error) return ballot;
      const receipt = await createReceipt("referral", { project: projectId, chapter, lead: session.id, reason, intake }, now);
      const [change] = await db.batch([
        db.prepare(`UPDATE pilot_projects SET status = 'referred', referral_reason = ?, referral_at = ?, referral_by = ?
          WHERE id = ? AND chapter = ? AND status IN ('received', 'review')
          AND (SELECT round.id FROM pilot_zk_rounds AS round WHERE round.project = pilot_projects.id
            AND round.state != 'cancelled') IS ? RETURNING id`)
          .bind(reason, now, session.id, projectId, chapter, ballot.roundId),
        ...queueReceipt(db, receipt,
          "project.id = ? AND project.chapter = ? AND project.referral_at = ? AND project.referral_by = ? AND NOT EXISTS (SELECT 1 FROM pilot_receipts WHERE project = ? AND kind = 'referral')",
          projectId, chapter, now, session.id, projectId),
      ]);
      return change.results.length ? { message: "Chapter referral recorded." } : error(409, "This project cannot be referred by your chapter.");
    }
    case "activate-award-form":
      return activateConfirmedAward(db, session, projectId, body.reference, now);
    case "acknowledge-handoff-form":
      return acknowledgeHandoff(db, session, text(body.update, 160), body.reference, now);
    case "update-form": {
      if (!session.fundedProjectIds.includes(projectId)) return error(403, "This funded project is outside your account.");
      const milestone = text(body.milestone, 2500);
      const demo = text(body.demo, 300);
      const status = body.status;
      if (!milestone || demo === null || (demo && !URL.canParse(demo)) || (demo && !["http:", "https:"].includes(new URL(demo).protocol))
        || !["Draft", "Submitted"].includes(status)) return error(400, "Check the milestone and deliverable link.");
      const funded = await db.prepare("SELECT id FROM pilot_projects WHERE id = ? AND status = 'funded'").bind(projectId).first();
      if (!funded) return error(409, "This project is not funded.");
      const draftKey = projectId + "/" + session.id;
      const submissionKey = body.submissionKey;
      if (status === "Submitted" && (typeof submissionKey !== "string" || !/^[a-f0-9-]{36}$/.test(submissionKey))) {
        return error(400, "The update submission key is missing.");
      }
      const updateId = status === "Draft" ? draftKey : crypto.randomUUID();
      const conflict = status === "Draft"
        ? "(id) DO UPDATE SET milestone = excluded.milestone, demo = excluded.demo, time = excluded.time"
        : "(project, discord_id, submission_key) DO NOTHING";
      const insert = db.prepare(`INSERT INTO pilot_updates (id, project, discord_id, milestone, demo, status, time, submission_key)
        SELECT ?, id, ?, ?, ?, ?, ?, ? FROM pilot_projects AS project
        WHERE project.id = ? AND project.status = 'funded' AND EXISTS (
          SELECT 1 FROM funded_builder_access WHERE discord_id = ? AND project_id = project.id AND active = 1
        ) ON CONFLICT ${conflict}`).bind(updateId, session.id, milestone, demo, status, now, status === "Draft" ? null : submissionKey, projectId, session.id);
      if (status === "Draft") await insert.run();
      else await db.batch([insert, db.prepare(`DELETE FROM pilot_updates WHERE id = ?
        AND EXISTS (SELECT 1 FROM pilot_updates WHERE id = ? AND time = ?)`).bind(draftKey, updateId, now)]);
      const saved = status === "Draft"
        ? await db.prepare("SELECT id FROM pilot_updates WHERE id = ?").bind(updateId).first()
        : await db.prepare("SELECT id FROM pilot_updates WHERE project = ? AND discord_id = ? AND submission_key = ?")
          .bind(projectId, session.id, submissionKey).first();
      if (!saved) return error(403, "This funded project is outside your account.");
      return { message: status === "Draft" ? "Milestone draft saved." : "Milestone update recorded." };
    }
    default:
      return error(400, "Unknown workspace action.");
  }
}

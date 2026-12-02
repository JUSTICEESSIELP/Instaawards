const cleanReference = value => typeof value === "string" && value.length <= 240 ? value.trim() : "";
const headOnly = session => session?.roles.includes("head");

export async function activateConfirmedAward(db, session, project, reference, now) {
  const head = headOnly(session) ? 1 : 0;
  if (!head && !session?.roles.includes("lead")) return { status: 403, error: "Chapter lead access is required." };
  const decision = cleanReference(reference);
  if (!decision || !project) return { status: 400, error: "Enter the confirmed SDF decision reference." };
  const allowed = `(? = 1 OR EXISTS (SELECT 1 FROM chapter_lead_access AS access
    WHERE access.chapter_id = project.chapter AND access.discord_id = ? AND access.active = 1))`;
  if (!head && !await db.prepare(`SELECT 1 FROM pilot_projects AS project WHERE project.id = ? AND ${allowed}`)
    .bind(project, head, session.id).first()) return { status: 403, error: "Only the originating chapter or the Head can record this award." };
  await db.batch([
    db.prepare(`INSERT INTO pilot_award_activations (project, decision_reference, recorded_by, recorded_at)
      SELECT project.id, ?, ?, ? FROM pilot_projects AS project
      WHERE project.id = ? AND project.status = 'referred' AND ${allowed}
      ON CONFLICT (project) DO NOTHING`).bind(decision, session.id, now, project, head, session.id),
    db.prepare(`UPDATE pilot_projects SET status = 'funded' WHERE id = ? AND status = 'referred'
      AND EXISTS (SELECT 1 FROM pilot_award_activations WHERE project = ? AND decision_reference = ?)`)
      .bind(project, project, decision),
    db.prepare(`INSERT INTO funded_builder_access (discord_id, project_id, active)
      SELECT project.applicant, project.id, 1 FROM pilot_projects AS project
      JOIN pilot_award_activations AS award ON award.project = project.id
      WHERE project.id = ? AND award.decision_reference = ? AND award.recorded_at = ? AND project.status = 'funded'
      ON CONFLICT (discord_id, project_id) DO NOTHING`).bind(project, decision, now),
  ]);
  const activated = await db.prepare(`SELECT decision_reference FROM pilot_award_activations
    WHERE project = ?`).bind(project).first();
  return activated?.decision_reference === decision
    ? { message: "Confirmed award recorded and builder access activated." }
    : { status: 409, error: "This project cannot be activated with that decision reference." };
}

export async function readHandoff(db, session, update) {
  if (!headOnly(session)) return null;
  const row = await db.prepare(`SELECT update_row.id, update_row.project, update_row.milestone, update_row.demo,
      update_row.time, project.name, award.decision_reference
    FROM pilot_updates AS update_row JOIN pilot_projects AS project ON project.id = update_row.project
    JOIN pilot_award_activations AS award ON award.project = project.id
    WHERE update_row.id = ? AND update_row.status = 'Submitted'`).bind(update).first();
  if (!row) return null;
  return {
    updateId: row.id, projectId: row.project, projectName: row.name,
    awardReference: row.decision_reference, submittedAt: row.time, milestone: row.milestone, evidenceUrl: row.demo || null,
  };
}

export async function acknowledgeHandoff(db, session, update, reference, now) {
  if (!headOnly(session)) return { status: 403, error: "Head of chapters access is required." };
  const reviewer = cleanReference(reference);
  if (!update || !reviewer) return { status: 400, error: "Enter the reviewer’s acknowledgment reference." };
  await db.prepare(`INSERT INTO pilot_update_handoffs (update_id, acknowledged_by, acknowledged_at, reviewer_reference)
    SELECT update_row.id, ?, ?, ? FROM pilot_updates AS update_row
    JOIN pilot_award_activations AS award ON award.project = update_row.project
    WHERE update_row.id = ? AND update_row.status = 'Submitted'
    ON CONFLICT (update_id) DO NOTHING`).bind(session.id, now, reviewer, update).run();
  const row = await db.prepare("SELECT reviewer_reference FROM pilot_update_handoffs WHERE update_id = ?").bind(update).first();
  return row?.reviewer_reference === reviewer
    ? { message: "Reviewer acknowledgment recorded." }
    : { status: 409, error: "This update cannot be acknowledged with that reference." };
}

const initial = "coordinator";
const organizers = session => session?.roles.some(role => role === "head" || role === "lead");

export async function ceremonyStatus(db, session) {
  if (!organizers(session)) return { status: 403, error: "Chapter lead access is required." };
  const rounds = await db.prepare(`SELECT ceremony.id, ceremony.started_at AS startedAt, user.display_name AS organizer
    FROM pilot_zk_ceremonies AS ceremony JOIN discord_users AS user ON user.id = ceremony.started_by
    ORDER BY ceremony.rowid DESC LIMIT 20`).all();
  return { current: rounds.results[0]?.id || initial, rounds: rounds.results };
}

export async function startCeremony(db, session, previous) {
  if (!organizers(session)) return { status: 403, error: "Chapter lead access is required." };
  if (typeof previous !== "string" || (previous !== initial && !/^[a-f0-9-]{36}$/.test(previous))) {
    return { status: 400, error: "Choose a valid ceremony round." };
  }
  const saved = await db.prepare(`INSERT INTO pilot_zk_ceremonies (id, started_by, started_at, previous_id)
    SELECT ?, ?, ?, ? WHERE ? = COALESCE((SELECT id FROM pilot_zk_ceremonies ORDER BY rowid DESC LIMIT 1), ?)
    ON CONFLICT (previous_id) DO NOTHING RETURNING id`)
    .bind(crypto.randomUUID(), session.id, Date.now(), previous, previous, initial).first();
  return saved ? { id: saved.id } : { status: 409, error: "A new round already started. Refresh the ceremony page." };
}

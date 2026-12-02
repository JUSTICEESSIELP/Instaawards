CREATE TABLE pilot_zk_ceremonies (
  id TEXT PRIMARY KEY NOT NULL,
  started_by TEXT NOT NULL REFERENCES discord_users(id),
  started_at INTEGER NOT NULL,
  previous_id TEXT NOT NULL UNIQUE
);

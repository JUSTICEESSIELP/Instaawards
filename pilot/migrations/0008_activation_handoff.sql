CREATE TABLE pilot_award_activations (
  project TEXT PRIMARY KEY NOT NULL REFERENCES pilot_projects(id),
  decision_reference TEXT NOT NULL,
  recorded_by TEXT NOT NULL REFERENCES discord_users(id),
  recorded_at TEXT NOT NULL
);

CREATE TABLE pilot_update_handoffs (
  update_id TEXT PRIMARY KEY NOT NULL REFERENCES pilot_updates(id),
  acknowledged_by TEXT NOT NULL REFERENCES discord_users(id),
  acknowledged_at TEXT NOT NULL,
  reviewer_reference TEXT NOT NULL
);

ALTER TABLE pilot_updates ADD COLUMN submission_key TEXT;
CREATE UNIQUE INDEX pilot_update_submissions ON pilot_updates (project, discord_id, submission_key);

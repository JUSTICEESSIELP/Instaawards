ALTER TABLE pilot_forms ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE pilot_projects ADD COLUMN submission_key TEXT;
ALTER TABLE pilot_projects ADD COLUMN form_version INTEGER;
ALTER TABLE pilot_projects ADD COLUMN referral_by TEXT;

CREATE UNIQUE INDEX pilot_project_submissions ON pilot_projects (applicant, submission_key);

CREATE TABLE pilot_receipts (
  id TEXT PRIMARY KEY NOT NULL,
  project TEXT NOT NULL REFERENCES pilot_projects (id),
  kind TEXT NOT NULL CHECK (kind IN ('intake', 'referral')),
  digest TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (project, kind)
);

CREATE TABLE pilot_anchor_jobs (
  receipt TEXT PRIMARY KEY NOT NULL REFERENCES pilot_receipts (id),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'submitted', 'confirmed', 'failed')),
  contract TEXT,
  transaction_hash TEXT,
  ledger INTEGER,
  last_error TEXT
);

CREATE INDEX pilot_anchor_queue ON pilot_anchor_jobs (state, receipt);

CREATE TABLE pilot_vote_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project TEXT NOT NULL REFERENCES pilot_projects (id),
  discord_id TEXT NOT NULL REFERENCES discord_users (id),
  chapter TEXT NOT NULL REFERENCES pilot_chapters (id),
  vote TEXT NOT NULL CHECK (vote IN ('Support', 'Needs more review', 'Recuse')),
  voted_at TEXT NOT NULL
);

CREATE INDEX pilot_vote_current ON pilot_vote_revisions (project, discord_id, id DESC);

CREATE TABLE pilot_blockradar_events (
  provider_id TEXT NOT NULL,
  event TEXT NOT NULL,
  reference TEXT,
  transaction_hash TEXT,
  confirmed INTEGER NOT NULL,
  received_at TEXT NOT NULL,
  PRIMARY KEY (provider_id, event)
);

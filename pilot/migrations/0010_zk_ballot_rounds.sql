CREATE TABLE pilot_zk_rounds (
  id TEXT PRIMARY KEY NOT NULL,
  project TEXT NOT NULL REFERENCES pilot_projects(id),
  intake_digest TEXT NOT NULL,
  contract TEXT NOT NULL,
  opens_at INTEGER NOT NULL,
  closes_at INTEGER NOT NULL,
  created_by TEXT NOT NULL REFERENCES discord_users(id),
  state TEXT NOT NULL DEFAULT 'enrollment' CHECK (state IN ('enrollment', 'frozen', 'cancelled')),
  root TEXT,
  commitments TEXT,
  version_nonce TEXT NOT NULL,
  cancellation_reason TEXT
);

CREATE UNIQUE INDEX pilot_zk_round_current ON pilot_zk_rounds (project) WHERE state != 'cancelled';

CREATE TABLE pilot_zk_enrollments (
  round TEXT NOT NULL REFERENCES pilot_zk_rounds(id),
  discord_id TEXT NOT NULL REFERENCES discord_users(id),
  commitment TEXT NOT NULL,
  PRIMARY KEY (round, discord_id),
  UNIQUE (round, commitment)
);

CREATE TABLE pilot_zk_relay_lease (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  owner TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

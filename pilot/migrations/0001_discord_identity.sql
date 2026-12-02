CREATE TABLE discord_users (
  id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT NOT NULL,
  last_sign_in_at INTEGER NOT NULL
);

CREATE TABLE discord_oauth_attempts (
  state_hash TEXT PRIMARY KEY NOT NULL,
  verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX discord_oauth_attempts_expiry ON discord_oauth_attempts (expires_at);

CREATE TABLE discord_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  discord_id TEXT NOT NULL REFERENCES discord_users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE INDEX discord_sessions_expiry ON discord_sessions (expires_at);

CREATE TABLE chapter_lead_access (
  discord_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  PRIMARY KEY (discord_id, chapter_id)
);

CREATE TABLE funded_builder_access (
  discord_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  PRIMARY KEY (discord_id, project_id)
);

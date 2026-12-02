CREATE TABLE pilot_formloom_bindings (
  chapter TEXT PRIMARY KEY NOT NULL REFERENCES pilot_chapters(id),
  form_id TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL,
  name_field TEXT NOT NULL,
  category_field TEXT NOT NULL,
  summary_field TEXT NOT NULL,
  answer_field TEXT
);

CREATE TABLE pilot_formloom_intents (
  token_hash TEXT PRIMARY KEY NOT NULL,
  submission_key TEXT NOT NULL UNIQUE,
  applicant TEXT NOT NULL REFERENCES discord_users(id),
  chapter TEXT NOT NULL REFERENCES pilot_chapters(id),
  form_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

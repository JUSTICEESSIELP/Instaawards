CREATE TABLE pilot_chapters (
  id TEXT PRIMARY KEY NOT NULL,
  countryCode TEXT NOT NULL,
  title TEXT NOT NULL,
  city TEXT NOT NULL,
  UNIQUE (countryCode, title COLLATE NOCASE)
);

CREATE TABLE pilot_forms (
  chapter TEXT PRIMARY KEY NOT NULL REFERENCES pilot_chapters (id),
  title TEXT NOT NULL,
  instructions TEXT NOT NULL,
  question TEXT NOT NULL
);

CREATE TABLE pilot_projects (
  id TEXT PRIMARY KEY NOT NULL,
  chapter TEXT NOT NULL REFERENCES pilot_chapters (id),
  applicant TEXT NOT NULL REFERENCES discord_users (id),
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  summary TEXT NOT NULL,
  date TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'review', 'referred', 'funded')),
  referral_reason TEXT,
  referral_at TEXT
);
CREATE INDEX pilot_projects_chapter ON pilot_projects (chapter, date);

CREATE TABLE pilot_votes (
  project TEXT NOT NULL REFERENCES pilot_projects (id),
  chapter TEXT NOT NULL REFERENCES pilot_chapters (id),
  vote TEXT NOT NULL,
  PRIMARY KEY (project, chapter)
);

CREATE TABLE pilot_updates (
  id TEXT PRIMARY KEY NOT NULL,
  project TEXT NOT NULL REFERENCES pilot_projects (id),
  discord_id TEXT NOT NULL REFERENCES discord_users (id),
  milestone TEXT NOT NULL,
  demo TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Draft', 'Submitted')),
  time TEXT NOT NULL
);
CREATE INDEX pilot_updates_project ON pilot_updates (project, time);

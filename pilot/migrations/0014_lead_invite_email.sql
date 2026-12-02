ALTER TABLE chapter_lead_access ADD COLUMN dm_requested INTEGER NOT NULL DEFAULT 1 CHECK (dm_requested IN (0, 1));
ALTER TABLE discord_oauth_attempts ADD COLUMN lead_invite_id TEXT;

CREATE TABLE pilot_lead_invite_emails (
  id TEXT PRIMARY KEY NOT NULL,
  chapter TEXT NOT NULL REFERENCES pilot_chapters (id),
  username TEXT NOT NULL,
  email TEXT NOT NULL,
  discord_id TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('automatic', 'email', 'both')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'failed', 'cancelled')),
  expires_at INTEGER NOT NULL,
  claimed_at INTEGER,
  next_attempt INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  UNIQUE (chapter, username)
);

CREATE INDEX pilot_lead_invite_emails_due ON pilot_lead_invite_emails (status, next_attempt);

DROP TRIGGER pilot_queue_new_lead_dm;
DROP TRIGGER pilot_queue_reactivated_lead_dm;
DROP TRIGGER pilot_cancel_revoked_lead_dm;

CREATE TRIGGER pilot_queue_new_lead_dm AFTER INSERT ON chapter_lead_access
WHEN NEW.active = 1 AND NEW.dm_requested = 1 AND EXISTS (SELECT 1 FROM pilot_chapters WHERE id = NEW.chapter_id)
BEGIN
  INSERT INTO pilot_lead_invite_dms (discord_id, chapter_id) VALUES (NEW.discord_id, NEW.chapter_id);
END;

CREATE TRIGGER pilot_queue_reactivated_lead_dm AFTER UPDATE OF active, dm_requested ON chapter_lead_access
WHEN NEW.active = 1 AND NEW.dm_requested = 1 AND (OLD.active = 0 OR OLD.dm_requested = 0)
  AND EXISTS (SELECT 1 FROM pilot_chapters WHERE id = NEW.chapter_id)
BEGIN
  INSERT INTO pilot_lead_invite_dms (discord_id, chapter_id) VALUES (NEW.discord_id, NEW.chapter_id)
  ON CONFLICT (discord_id, chapter_id) DO UPDATE SET nonce = excluded.nonce,
    status = 'pending', failure = NULL, attempts = 0, next_attempt = 0, lease_until = 0;
END;

CREATE TRIGGER pilot_cancel_revoked_lead_dm AFTER UPDATE OF active, dm_requested ON chapter_lead_access
WHEN (NEW.active = 0 AND OLD.active = 1) OR (NEW.dm_requested = 0 AND OLD.dm_requested = 1)
BEGIN
  UPDATE pilot_lead_invite_dms SET status = 'cancelled'
    WHERE discord_id = NEW.discord_id AND chapter_id = NEW.chapter_id AND status = 'pending';
END;

CREATE TRIGGER pilot_cancel_revoked_lead_email AFTER UPDATE OF active ON chapter_lead_access
WHEN NEW.active = 0 AND OLD.active = 1
BEGIN
  UPDATE pilot_lead_invite_emails SET status = 'cancelled' WHERE discord_id = NEW.discord_id AND chapter = NEW.chapter_id;
END;

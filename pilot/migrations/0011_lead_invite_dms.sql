CREATE TABLE pilot_lead_invite_dms (
  discord_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  nonce TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(12)))),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'cancelled')),
  failure TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (discord_id, chapter_id),
  FOREIGN KEY (discord_id, chapter_id) REFERENCES chapter_lead_access (discord_id, chapter_id) ON DELETE CASCADE
);

CREATE INDEX pilot_lead_invite_dms_due ON pilot_lead_invite_dms (status, next_attempt);

CREATE TRIGGER pilot_queue_new_lead_dm AFTER INSERT ON chapter_lead_access
WHEN NEW.active = 1 AND EXISTS (SELECT 1 FROM pilot_chapters WHERE id = NEW.chapter_id)
BEGIN
  INSERT INTO pilot_lead_invite_dms (discord_id, chapter_id) VALUES (NEW.discord_id, NEW.chapter_id);
END;

CREATE TRIGGER pilot_queue_reactivated_lead_dm AFTER UPDATE OF active ON chapter_lead_access
WHEN OLD.active = 0 AND NEW.active = 1 AND EXISTS (SELECT 1 FROM pilot_chapters WHERE id = NEW.chapter_id)
BEGIN
  INSERT INTO pilot_lead_invite_dms (discord_id, chapter_id) VALUES (NEW.discord_id, NEW.chapter_id)
  ON CONFLICT (discord_id, chapter_id) DO UPDATE SET nonce = excluded.nonce,
    status = 'pending', failure = NULL, attempts = 0, next_attempt = 0, lease_until = 0;
END;

CREATE TRIGGER pilot_cancel_revoked_lead_dm AFTER UPDATE OF active ON chapter_lead_access
WHEN NEW.active = 0 AND OLD.active = 1
BEGIN
  UPDATE pilot_lead_invite_dms SET status = 'cancelled'
    WHERE discord_id = NEW.discord_id AND chapter_id = NEW.chapter_id AND status = 'pending';
END;

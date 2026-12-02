CREATE TABLE pilot_head_assignment (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  discord_id TEXT NOT NULL,
  assigned_at INTEGER NOT NULL
);

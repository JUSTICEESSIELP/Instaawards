ALTER TABLE pilot_forms ADD COLUMN fields_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE pilot_projects ADD COLUMN responses_json TEXT NOT NULL DEFAULT '[]';

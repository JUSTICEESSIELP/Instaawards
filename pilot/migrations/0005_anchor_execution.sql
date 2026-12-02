ALTER TABLE pilot_anchor_jobs ADD COLUMN lease_owner TEXT;
ALTER TABLE pilot_anchor_jobs ADD COLUMN lease_until INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pilot_anchor_jobs ADD COLUMN next_attempt INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pilot_anchor_jobs ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pilot_anchor_jobs ADD COLUMN signed_xdr TEXT;
ALTER TABLE pilot_anchor_jobs ADD COLUMN expires_at INTEGER;
ALTER TABLE pilot_anchor_jobs ADD COLUMN signer TEXT;
ALTER TABLE pilot_anchor_jobs ADD COLUMN proof_xdr TEXT;

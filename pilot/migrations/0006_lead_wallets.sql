CREATE TABLE pilot_lead_wallets (
  discord_id TEXT PRIMARY KEY NOT NULL REFERENCES discord_users (id),
  wallet_id TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  provider_address TEXT UNIQUE,
  stellar_address TEXT UNIQUE,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'ready', 'failed')),
  request_at INTEGER,
  lease_until INTEGER NOT NULL DEFAULT 0,
  next_attempt INTEGER NOT NULL DEFAULT 0
);

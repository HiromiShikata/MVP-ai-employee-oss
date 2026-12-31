CREATE TABLE two_factor_credentials (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  tenant_id TEXT REFERENCES tenants(id),
  sealed_secret TEXT NOT NULL,
  enabled_at TEXT,
  last_used_time_step INTEGER,
  failed_attempt_count INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE two_factor_recovery_codes (
  user_id TEXT NOT NULL REFERENCES users(id),
  tenant_id TEXT REFERENCES tenants(id),
  code_hash TEXT NOT NULL,
  used_at TEXT,
  PRIMARY KEY (user_id, code_hash)
);
CREATE TABLE two_factor_login_challenges (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  tenant_id TEXT REFERENCES tenants(id),
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX two_factor_login_challenges_user_id ON two_factor_login_challenges(user_id);

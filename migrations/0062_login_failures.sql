CREATE TABLE login_failures (
  scope_key TEXT NOT NULL,
  failed_at TEXT NOT NULL
);
CREATE INDEX login_failures_scope_key_failed_at ON login_failures (scope_key, failed_at);

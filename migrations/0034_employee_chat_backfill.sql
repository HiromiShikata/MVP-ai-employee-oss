CREATE TABLE employee_chat_backfills (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  account_id TEXT NOT NULL REFERENCES employee_external_service_accounts(id),
  channel_id TEXT NOT NULL,
  disconnected_at TEXT NOT NULL,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(account_id, channel_id)
);

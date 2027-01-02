CREATE TABLE tenant_payment_requirements (tenant_id TEXT PRIMARY KEY REFERENCES tenants(id), created_at TEXT NOT NULL);

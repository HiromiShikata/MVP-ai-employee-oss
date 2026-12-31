CREATE TABLE task_type_checks (id TEXT PRIMARY KEY, task_type_id TEXT NOT NULL REFERENCES task_types(id), name TEXT NOT NULL, position INTEGER NOT NULL);
CREATE TABLE user_notifications_next (id TEXT PRIMARY KEY, tenant_id TEXT REFERENCES tenants(id), user_id TEXT NOT NULL, message TEXT NOT NULL, read_at TEXT, created_at TEXT NOT NULL);
INSERT INTO user_notifications_next (id, tenant_id, user_id, message, read_at, created_at) SELECT id, tenant_id, user_id, message, read_at, created_at FROM user_notifications;
DROP TABLE user_notifications;
ALTER TABLE user_notifications_next RENAME TO user_notifications;

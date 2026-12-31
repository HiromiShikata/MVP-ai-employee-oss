ALTER TABLE employee_chats ADD COLUMN direct_user_id TEXT;
CREATE UNIQUE INDEX employee_chats_direct_user ON employee_chats(tenant_id, employee_id, direct_user_id);

ALTER TABLE employee_chat_messages ADD COLUMN response_status TEXT NOT NULL DEFAULT 'completed' CHECK(response_status IN ('pending','processing','completed'));
ALTER TABLE employee_chat_messages ADD COLUMN response_claimed_until TEXT;
ALTER TABLE external_service_received_events ADD COLUMN processing_status TEXT NOT NULL DEFAULT 'completed' CHECK(processing_status IN ('pending','processing','completed'));
ALTER TABLE external_service_received_events ADD COLUMN processing_claimed_until TEXT;
ALTER TABLE chat_identity_prompts ADD COLUMN processing_status TEXT NOT NULL DEFAULT 'completed' CHECK(processing_status IN ('pending','processing','completed'));
ALTER TABLE chat_identity_prompts ADD COLUMN processing_claimed_until TEXT;

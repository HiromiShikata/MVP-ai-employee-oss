ALTER TABLE employees ADD COLUMN selected_ai_model TEXT CHECK (selected_ai_model IN ('gpt-6-luna', 'gpt-6.1-terra', 'claude-sonnet-5.6'));

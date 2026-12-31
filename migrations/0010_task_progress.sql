ALTER TABLE task_results ADD COLUMN created_at TEXT NOT NULL DEFAULT '';
ALTER TABLE task_result_revision_requests ADD COLUMN start_line INTEGER;
ALTER TABLE task_result_revision_requests ADD COLUMN end_line INTEGER;
ALTER TABLE task_result_revision_requests ADD COLUMN requested_by_user_id TEXT;
ALTER TABLE task_result_revision_requests ADD COLUMN resolved_task_result_id TEXT;

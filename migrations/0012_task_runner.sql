ALTER TABLE tasks ADD COLUMN operator_guided INTEGER NOT NULL DEFAULT 0;
ALTER TABLE task_steps ADD COLUMN kind TEXT NOT NULL DEFAULT 'work';
ALTER TABLE task_step_runs ADD COLUMN output TEXT;
ALTER TABLE task_result_reviews ADD COLUMN created_at TEXT NOT NULL DEFAULT '';
ALTER TABLE operator_consultations ADD COLUMN reason TEXT NOT NULL DEFAULT 'repeatedStepFailure';
CREATE TABLE tenant_ai_budgets (tenant_id TEXT PRIMARY KEY REFERENCES tenants(id), monthly_cap_yen INTEGER NOT NULL, benefit_program TEXT NOT NULL DEFAULT 'none' CHECK(benefit_program IN ('none','venueHalfMonthly')));

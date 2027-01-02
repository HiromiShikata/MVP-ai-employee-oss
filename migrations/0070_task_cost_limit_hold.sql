ALTER TABLE tasks ADD COLUMN cost_limit_held INTEGER NOT NULL DEFAULT 0 CHECK (cost_limit_held IN (0, 1));

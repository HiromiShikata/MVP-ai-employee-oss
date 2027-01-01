ALTER TABLE users ADD COLUMN notify_in_app INTEGER NOT NULL DEFAULT 1 CHECK(notify_in_app IN (0,1));
ALTER TABLE users ADD COLUMN notify_email INTEGER NOT NULL DEFAULT 0 CHECK(notify_email IN (0,1));

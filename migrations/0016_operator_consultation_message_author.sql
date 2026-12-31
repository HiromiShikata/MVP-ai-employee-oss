ALTER TABLE operator_consultation_messages ADD COLUMN author TEXT NOT NULL DEFAULT 'employee' CHECK(author IN ('employee','operator'));

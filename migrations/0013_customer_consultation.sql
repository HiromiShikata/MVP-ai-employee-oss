ALTER TABLE customer_consultations ADD COLUMN operator_consultation_id TEXT;
ALTER TABLE customer_consultations ADD COLUMN status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','answered'));
ALTER TABLE customer_consultation_options ADD COLUMN position INTEGER NOT NULL DEFAULT 0;

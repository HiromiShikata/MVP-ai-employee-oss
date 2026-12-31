ALTER TABLE employees ADD COLUMN photo_key TEXT;
CREATE TABLE occupation_employee_costs (occupation_id TEXT PRIMARY KEY REFERENCES occupations(id), monthly_pay_yen INTEGER NOT NULL, bonus_yen INTEGER NOT NULL, social_insurance_yen INTEGER NOT NULL, welfare_yen INTEGER NOT NULL, seat_and_tools_yen INTEGER NOT NULL, recruiting_yen INTEGER NOT NULL, monthly_work_hours INTEGER NOT NULL);

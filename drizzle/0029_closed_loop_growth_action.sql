ALTER TABLE growth_actions ADD COLUMN implementation_json text DEFAULT '{}' NOT NULL;
ALTER TABLE growth_actions ADD COLUMN cost_json text DEFAULT '{}' NOT NULL;
ALTER TABLE growth_actions ADD COLUMN measurement_plan_json text DEFAULT '{}' NOT NULL;

CREATE TABLE IF NOT EXISTS `resource_allocation_scenarios` (
  `id` text PRIMARY KEY NOT NULL,
  `workspace_id` text NOT NULL,
  `business_id` text NOT NULL,
  `strategy_compiler_run_id` text DEFAULT '' NOT NULL,
  `scenario_hash` text NOT NULL,
  `goal` text DEFAULT 'balanced' NOT NULL,
  `horizon_days` integer DEFAULT 30 NOT NULL,
  `budget_amount` real,
  `budget_currency` text DEFAULT 'EUR' NOT NULL,
  `available_hours` real,
  `max_actions` integer,
  `input_json` text DEFAULT '{}' NOT NULL,
  `result_json` text DEFAULT '{}' NOT NULL,
  `created_by` text NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS `resource_allocation_scenario_hash_idx` ON `resource_allocation_scenarios` (`workspace_id`,`business_id`,`scenario_hash`);
CREATE INDEX IF NOT EXISTS `resource_allocation_business_time_idx` ON `resource_allocation_scenarios` (`business_id`,`created_at`);
CREATE INDEX IF NOT EXISTS `resource_allocation_run_time_idx` ON `resource_allocation_scenarios` (`strategy_compiler_run_id`,`created_at`);

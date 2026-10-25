CREATE TABLE `strategy_compiler_runs` (
  `id` text PRIMARY KEY NOT NULL,
  `workspace_id` text NOT NULL,
  `business_id` text NOT NULL,
  `schema_version` integer DEFAULT 1 NOT NULL,
  `opportunity_count` integer DEFAULT 0 NOT NULL,
  `next_best_opportunity_id` text DEFAULT '' NOT NULL,
  `next_best_action_id` text DEFAULT '' NOT NULL,
  `evidence_claim_ids_json` text DEFAULT '[]' NOT NULL,
  `missing_evidence_json` text DEFAULT '[]' NOT NULL,
  `boundary` text DEFAULT '' NOT NULL,
  `compiler_version` text DEFAULT '9.27' NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
CREATE INDEX `strategy_compiler_run_business_time_idx` ON `strategy_compiler_runs` (`business_id`,`updated_at`);
CREATE INDEX `strategy_compiler_run_workspace_time_idx` ON `strategy_compiler_runs` (`workspace_id`,`updated_at`);

CREATE TABLE `growth_opportunities` (
  `id` text PRIMARY KEY NOT NULL,
  `workspace_id` text NOT NULL,
  `business_id` text NOT NULL,
  `compiler_run_id` text NOT NULL,
  `rule_id` text NOT NULL,
  `category` text NOT NULL,
  `title` text NOT NULL,
  `objective` text NOT NULL,
  `problem` text NOT NULL,
  `reason` text NOT NULL,
  `evidence_claim_ids_json` text DEFAULT '[]' NOT NULL,
  `evidence_providers_json` text DEFAULT '[]' NOT NULL,
  `components_json` text DEFAULT '{}' NOT NULL,
  `component_coverage_percent` real DEFAULT 0 NOT NULL,
  `opportunity_score` real DEFAULT 0 NOT NULL,
  `execution_modifier` real DEFAULT 0 NOT NULL,
  `priority_score` real DEFAULT 0 NOT NULL,
  `expected_value_json` text DEFAULT '{}' NOT NULL,
  `status` text DEFAULT 'prioritized' NOT NULL,
  `source_json` text DEFAULT '{}' NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
CREATE INDEX `growth_opportunity_business_priority_idx` ON `growth_opportunities` (`business_id`,`priority_score`);
CREATE INDEX `growth_opportunity_run_idx` ON `growth_opportunities` (`compiler_run_id`);

CREATE TABLE `growth_actions` (
  `id` text PRIMARY KEY NOT NULL,
  `workspace_id` text NOT NULL,
  `business_id` text NOT NULL,
  `opportunity_id` text NOT NULL,
  `compiler_run_id` text NOT NULL,
  `action_type` text NOT NULL,
  `target` text DEFAULT '' NOT NULL,
  `objective` text NOT NULL,
  `reason` text NOT NULL,
  `evidence_claim_ids_json` text DEFAULT '[]' NOT NULL,
  `expected_value_json` text DEFAULT '{}' NOT NULL,
  `confidence` real DEFAULT 0 NOT NULL,
  `risk` real DEFAULT 0 NOT NULL,
  `effort` real DEFAULT 0 NOT NULL,
  `dependencies_json` text DEFAULT '[]' NOT NULL,
  `reversible` integer DEFAULT true NOT NULL,
  `rollback_json` text DEFAULT '{}' NOT NULL,
  `approval_policy` text DEFAULT 'human-approval-required-v9.27' NOT NULL,
  `execution_connector` text DEFAULT 'manual' NOT NULL,
  `verification_plan_json` text DEFAULT '{}' NOT NULL,
  `idempotency_key` text NOT NULL,
  `status` text DEFAULT 'ready' NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
CREATE UNIQUE INDEX `growth_action_idempotency_idx` ON `growth_actions` (`idempotency_key`);
CREATE INDEX `growth_action_business_status_idx` ON `growth_actions` (`business_id`,`status`);
CREATE INDEX `growth_action_run_idx` ON `growth_actions` (`compiler_run_id`);

-- Scan archive (Growth Decisions phase A, decisions G1-G2): every provider result as its own dated row, indexed by what was
-- asked, so later runs and new clients can find and reuse it. Rows are never updated in place; a new answer is a new row.
-- scope 'market' rows are shared within the workspace; 'private' rows belong to one business only. Full raw responses
-- live in R2 under raw_key; rows_json keeps the normalized, bounded rows.
CREATE TABLE `market_observations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`scope` text NOT NULL,
	`business_id` text,
	`request_hash` text NOT NULL,
	`provider` text NOT NULL,
	`endpoint` text NOT NULL,
	`capability` text NOT NULL,
	`adapter_version` text NOT NULL,
	`subject_kind` text NOT NULL,
	`subject_key` text NOT NULL,
	`location_code` text NOT NULL DEFAULT '',
	`language` text NOT NULL DEFAULT '',
	`device` text NOT NULL DEFAULT '',
	`request_json` text NOT NULL,
	`status` text NOT NULL,
	`item_count` integer NOT NULL DEFAULT 0,
	`cost_usd` real NOT NULL DEFAULT 0,
	`task_id` text NOT NULL DEFAULT '',
	`rows_json` text NOT NULL DEFAULT '[]',
	`raw_key` text,
	`raw_sha256` text,
	`source` text NOT NULL,
	`captured_at` text NOT NULL,
	`fresh_until` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `market_observation_request_idx` ON `market_observations` (`workspace_id`,`request_hash`,`captured_at`);--> statement-breakpoint
CREATE INDEX `market_observation_subject_idx` ON `market_observations` (`workspace_id`,`subject_kind`,`subject_key`,`captured_at`);--> statement-breakpoint
CREATE INDEX `market_observation_market_idx` ON `market_observations` (`workspace_id`,`location_code`,`language`,`capability`,`captured_at`);--> statement-breakpoint
CREATE INDEX `market_observation_business_idx` ON `market_observations` (`workspace_id`,`business_id`,`captured_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `market_observation_source_idx` ON `market_observations` (`workspace_id`,`source`,`request_hash`);--> statement-breakpoint
-- Every time a run used an observation: paid for it, or reused it at no cost. This is the spend ledger per provider and run.
CREATE TABLE `observation_uses` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text,
	`run_id` text NOT NULL,
	`observation_id` text NOT NULL,
	`provider` text NOT NULL,
	`capability` text NOT NULL,
	`mode` text NOT NULL,
	`cost_usd` real NOT NULL DEFAULT 0,
	`used_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `observation_use_run_idx` ON `observation_uses` (`workspace_id`,`run_id`);--> statement-breakpoint
CREATE INDEX `observation_use_spend_idx` ON `observation_uses` (`workspace_id`,`provider`,`used_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `observation_use_once_idx` ON `observation_uses` (`run_id`,`observation_id`);

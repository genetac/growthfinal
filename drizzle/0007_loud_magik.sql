CREATE TABLE `provider_connection_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text,
	`provider_id` text NOT NULL,
	`status` text NOT NULL,
	`message` text NOT NULL,
	`capabilities_json` text DEFAULT '[]' NOT NULL,
	`evidence_state` text DEFAULT 'not-measured' NOT NULL,
	`latency_ms` integer DEFAULT 0 NOT NULL,
	`checked_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `provider_checks_workspace_provider_time_idx` ON `provider_connection_checks` (`workspace_id`,`provider_id`,`checked_at`);--> statement-breakpoint
CREATE TABLE `provider_measurements` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`metric` text NOT NULL,
	`value` real NOT NULL,
	`unit` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`evidence_state` text NOT NULL,
	`source` text NOT NULL,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`captured_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `provider_measurements_business_time_idx` ON `provider_measurements` (`business_id`,`captured_at`);--> statement-breakpoint
CREATE INDEX `provider_measurements_provider_metric_idx` ON `provider_measurements` (`provider_id`,`metric`);
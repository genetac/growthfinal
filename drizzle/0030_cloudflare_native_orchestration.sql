CREATE TABLE `orchestration_dispatches` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`workflow_id` text NOT NULL,
	`action_id` text NOT NULL,
	`action_contract_hash` text NOT NULL,
	`authorization_snapshot_hash` text NOT NULL,
	`native_instance_id` text NOT NULL,
	`coordinator_key` text NOT NULL,
	`dispatch_fingerprint` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`expected_attempt_number` integer NOT NULL,
	`mode` text DEFAULT 'd1-fallback' NOT NULL,
	`status` text DEFAULT 'created' NOT NULL,
	`envelope_json` text DEFAULT '{}' NOT NULL,
	`result_json` text DEFAULT '{}' NOT NULL,
	`queue_attempt_count` integer DEFAULT 0 NOT NULL,
	`workflow_instance_id` text DEFAULT '' NOT NULL,
	`last_error` text DEFAULT '' NOT NULL,
	`requested_by` text DEFAULT 'system' NOT NULL,
	`started_at` text,
	`completed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orchestration_dispatch_idempotency_idx` ON `orchestration_dispatches` (`idempotency_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX `orchestration_dispatch_native_instance_idx` ON `orchestration_dispatches` (`native_instance_id`);
--> statement-breakpoint
CREATE INDEX `orchestration_dispatch_business_status_time_idx` ON `orchestration_dispatches` (`business_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE INDEX `orchestration_dispatch_workflow_time_idx` ON `orchestration_dispatches` (`workflow_id`,`updated_at`);

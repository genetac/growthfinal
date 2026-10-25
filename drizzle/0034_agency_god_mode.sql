CREATE TABLE `agency_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`operation` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`request_hash` text NOT NULL,
	`requested_business_ids_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`item_count` integer DEFAULT 0 NOT NULL,
	`succeeded_count` integer DEFAULT 0 NOT NULL,
	`skipped_count` integer DEFAULT 0 NOT NULL,
	`failed_count` integer DEFAULT 0 NOT NULL,
	`cancelled_count` integer DEFAULT 0 NOT NULL,
	`requested_by` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`completed_at` text,
	`cancelled_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_batch_workspace_idempotency_idx` ON `agency_batches` (`workspace_id`,`idempotency_key`);
--> statement-breakpoint
CREATE INDEX `agency_batch_workspace_status_time_idx` ON `agency_batches` (`workspace_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE TABLE `agency_batch_items` (
	`id` text PRIMARY KEY NOT NULL,
	`batch_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`operation` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 3 NOT NULL,
	`next_attempt_at` text,
	`lease_token` text DEFAULT '' NOT NULL,
	`lease_expires_at` text,
	`result_json` text DEFAULT '{}' NOT NULL,
	`last_error` text DEFAULT '' NOT NULL,
	`completed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_batch_item_batch_business_idx` ON `agency_batch_items` (`batch_id`,`business_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_batch_item_idempotency_idx` ON `agency_batch_items` (`idempotency_key`);
--> statement-breakpoint
CREATE INDEX `agency_batch_item_due_idx` ON `agency_batch_items` (`status`,`next_attempt_at`);
--> statement-breakpoint
CREATE INDEX `agency_batch_item_lease_idx` ON `agency_batch_items` (`status`,`lease_expires_at`);
--> statement-breakpoint
CREATE INDEX `agency_batch_item_workspace_time_idx` ON `agency_batch_items` (`workspace_id`,`updated_at`);

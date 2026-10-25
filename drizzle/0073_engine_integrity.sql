-- Additive engine integrity tables. Existing migration history is unchanged.
CREATE TABLE `billing_object_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`provider_created_at` integer NOT NULL,
	`terminal` integer DEFAULT 0 NOT NULL,
	`last_event_id` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `client_delivery_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`manifest_hash` text NOT NULL,
	`stage` text NOT NULL,
	`state` text NOT NULL,
	`artifact_key` text DEFAULT '' NOT NULL,
	`details_json` text NOT NULL,
	`actor` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `client_delivery_business_idx` ON `client_delivery_receipts` (`workspace_id`,`business_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `engine_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`kind` text NOT NULL,
	`payload_json` text NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text NOT NULL,
	`lease_token` text DEFAULT '' NOT NULL,
	`last_error` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `engine_outbox_due_idx` ON `engine_outbox` (`state`,`next_attempt_at`);
--> statement-breakpoint
CREATE TABLE `operation_reservations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`meter` text NOT NULL,
	`operation_key` text NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`reserved_cost` real DEFAULT 0 NOT NULL,
	`actual_cost` real DEFAULT 0 NOT NULL,
	`state` text DEFAULT 'reserved' NOT NULL,
	`lease_token` text NOT NULL,
	`period_start` text NOT NULL,
	`expires_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `operation_reservation_key_idx` ON `operation_reservations` (`workspace_id`,`meter`,`operation_key`);
--> statement-breakpoint
CREATE INDEX `operation_reservation_quota_idx` ON `operation_reservations` (`workspace_id`,`meter`,`state`,`expires_at`);
--> statement-breakpoint
CREATE TABLE `stripe_event_inbox` (
	`id` text PRIMARY KEY NOT NULL,
	`event_type` text NOT NULL,
	`provider_object_id` text NOT NULL,
	`provider_created_at` integer NOT NULL,
	`payload_hash` text NOT NULL,
	`state` text NOT NULL,
	`received_at` text NOT NULL,
	`processed_at` text
);

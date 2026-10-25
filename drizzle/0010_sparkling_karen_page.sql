CREATE TABLE `delivery_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`content_item_id` text NOT NULL,
	`campaign_task_id` text,
	`channel` text NOT NULL,
	`status` text DEFAULT 'awaiting_approval' NOT NULL,
	`target_url` text DEFAULT '' NOT NULL,
	`external_id` text DEFAULT '' NOT NULL,
	`request_json` text NOT NULL,
	`response_json` text DEFAULT '{}' NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	`approved_by` text DEFAULT '' NOT NULL,
	`approved_at` text,
	`published_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `delivery_business_time_idx` ON `delivery_jobs` (`business_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `delivery_content_channel_idx` ON `delivery_jobs` (`content_item_id`,`channel`);--> statement-breakpoint
CREATE TABLE `outreach_drafts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`authority_prospect_id` text NOT NULL,
	`publisher_name` text NOT NULL,
	`publisher_url` text NOT NULL,
	`contact_channel` text NOT NULL,
	`contact_value` text DEFAULT '' NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`approval_note` text DEFAULT '' NOT NULL,
	`approved_by` text DEFAULT '' NOT NULL,
	`approved_at` text,
	`sent_at` text,
	`placement_state` text DEFAULT 'not-claimed' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `outreach_business_time_idx` ON `outreach_drafts` (`business_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `usage_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text,
	`meter` text NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`unit_cost` real DEFAULT 0 NOT NULL,
	`total_cost` real DEFAULT 0 NOT NULL,
	`source` text NOT NULL,
	`reference_id` text DEFAULT '' NOT NULL,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `usage_workspace_meter_time_idx` ON `usage_events` (`workspace_id`,`meter`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `usage_reference_meter_idx` ON `usage_events` (`workspace_id`,`meter`,`reference_id`);--> statement-breakpoint
DELETE FROM `subscriptions`
	WHERE rowid NOT IN (
		SELECT MAX(rowid) FROM `subscriptions` GROUP BY `workspace_id`
	);--> statement-breakpoint
CREATE UNIQUE INDEX `subscriptions_workspace_idx` ON `subscriptions` (`workspace_id`);

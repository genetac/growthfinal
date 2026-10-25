CREATE TABLE `content_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`content_item_id` text NOT NULL,
	`revision` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`generator` text NOT NULL,
	`model` text NOT NULL,
	`title` text NOT NULL,
	`slug` text NOT NULL,
	`meta_title` text NOT NULL,
	`meta_description` text NOT NULL,
	`excerpt` text NOT NULL,
	`content_json` text NOT NULL,
	`content_html` text NOT NULL,
	`schema_json` text DEFAULT '{}' NOT NULL,
	`claims_json` text DEFAULT '[]' NOT NULL,
	`quality_json` text DEFAULT '[]' NOT NULL,
	`approval_note` text DEFAULT '' NOT NULL,
	`approved_by` text DEFAULT '' NOT NULL,
	`approved_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `content_revision_business_time_idx` ON `content_revisions` (`business_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `content_revision_number_idx` ON `content_revisions` (`content_item_id`,`revision`);--> statement-breakpoint
DROP INDEX `delivery_content_channel_idx`;--> statement-breakpoint
ALTER TABLE `delivery_jobs` ADD `content_revision_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `delivery_revision_channel_idx` ON `delivery_jobs` (`content_revision_id`,`channel`);
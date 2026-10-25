CREATE TABLE `site_studio_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`kind` text NOT NULL,
	`slot` text NOT NULL,
	`file_name` text NOT NULL,
	`content_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`artifact_key` text NOT NULL,
	`alt_text` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'ready' NOT NULL,
	`rights_confirmed_by` text NOT NULL,
	`rights_confirmed_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `site_studio_asset_business_slot_idx` ON `site_studio_assets` (`business_id`,`slot`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `site_studio_asset_artifact_idx` ON `site_studio_assets` (`artifact_key`);--> statement-breakpoint
CREATE TABLE `site_studio_menu_items` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`source_asset_id` text,
	`category` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`price` text DEFAULT '' NOT NULL,
	`dietary_json` text DEFAULT '[]' NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`approved_by` text DEFAULT '' NOT NULL,
	`approved_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `site_studio_menu_business_status_idx` ON `site_studio_menu_items` (`business_id`,`status`,`category`);--> statement-breakpoint
CREATE TABLE `site_studio_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`template_id` text NOT NULL,
	`language` text DEFAULT 'en' NOT NULL,
	`brief_json` text DEFAULT '{}' NOT NULL,
	`design_tokens_json` text DEFAULT '{}' NOT NULL,
	`use_ai` integer DEFAULT true NOT NULL,
	`facts_confirmed` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`updated_by` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `site_studio_profile_business_idx` ON `site_studio_profiles` (`business_id`);--> statement-breakpoint
CREATE INDEX `site_studio_profile_workspace_idx` ON `site_studio_profiles` (`workspace_id`,`updated_at`);--> statement-breakpoint
ALTER TABLE `website_revisions` ADD `template_id` text DEFAULT 'local-service-trust' NOT NULL;--> statement-breakpoint
ALTER TABLE `website_revisions` ADD `generator` text DEFAULT 'local-template' NOT NULL;--> statement-breakpoint
ALTER TABLE `website_revisions` ADD `model` text DEFAULT 'Growth OS template engine' NOT NULL;--> statement-breakpoint
ALTER TABLE `website_revisions` ADD `brief_json` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `website_revisions` ADD `content_json` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `website_revisions` ADD `asset_manifest_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `website_revisions` ADD `design_tokens_json` text DEFAULT '{}' NOT NULL;
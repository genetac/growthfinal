CREATE TABLE `managed_site_releases` (
	`id` text PRIMARY KEY NOT NULL,
	`managed_site_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`website_revision_id` text NOT NULL,
	`release_number` integer NOT NULL,
	`status` text DEFAULT 'prepared' NOT NULL,
	`checks_json` text DEFAULT '[]' NOT NULL,
	`approval_note` text DEFAULT '' NOT NULL,
	`approved_by` text DEFAULT '' NOT NULL,
	`approved_at` text,
	`activated_at` text,
	`rollback_of_release_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `managed_site_release_number_idx` ON `managed_site_releases` (`managed_site_id`,`release_number`);--> statement-breakpoint
CREATE INDEX `managed_site_release_business_time_idx` ON `managed_site_releases` (`business_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `managed_site_release_status_idx` ON `managed_site_releases` (`managed_site_id`,`status`);--> statement-breakpoint
CREATE TABLE `managed_sites` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`public_slug` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`active_release_id` text,
	`custom_domain` text DEFAULT '' NOT NULL,
	`custom_domain_status` text DEFAULT 'not_connected' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `managed_site_business_idx` ON `managed_sites` (`business_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `managed_site_public_slug_idx` ON `managed_sites` (`public_slug`);--> statement-breakpoint
CREATE INDEX `managed_site_workspace_status_idx` ON `managed_sites` (`workspace_id`,`status`);
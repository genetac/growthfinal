CREATE TABLE `dossier_feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`share_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`decision` text NOT NULL,
	`reviewer_name` text NOT NULL,
	`reviewer_email` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`identity_state` text DEFAULT 'unverified-link-holder' NOT NULL,
	`snapshot_hash` text NOT NULL,
	`snapshot_json` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `dossier_feedback_business_time_idx` ON `dossier_feedback` (`business_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `dossier_feedback_share_time_idx` ON `dossier_feedback` (`share_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `dossier_shares` ADD `label` text DEFAULT 'Client dossier' NOT NULL;--> statement-breakpoint
ALTER TABLE `dossier_shares` ADD `permission` text DEFAULT 'view' NOT NULL;--> statement-breakpoint
ALTER TABLE `dossier_shares` ADD `client_name` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `dossier_shares` ADD `client_email` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `dossier_shares` ADD `revoked_by` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `dossier_shares` ADD `revocation_note` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `dossier_shares` ADD `updated_at` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `dossier_shares` SET `updated_at` = `created_at` WHERE `updated_at` = '';--> statement-breakpoint
CREATE INDEX `dossier_share_business_time_idx` ON `dossier_shares` (`business_id`,`created_at`);

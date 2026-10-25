CREATE TABLE `authority_follow_ups` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`outreach_draft_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`due_at` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'planned' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`completed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `authority_follow_up_business_due_idx` ON `authority_follow_ups` (`business_id`,`due_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `authority_follow_up_sequence_idx` ON `authority_follow_ups` (`outreach_draft_id`,`sequence`);--> statement-breakpoint
CREATE TABLE `authority_placements` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`authority_target_id` text NOT NULL,
	`outreach_draft_id` text,
	`evidence_type` text NOT NULL,
	`source_url` text NOT NULL,
	`destination_url` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'unverified' NOT NULL,
	`http_status` integer DEFAULT 0 NOT NULL,
	`anchor_text` text DEFAULT '' NOT NULL,
	`rel_attributes` text DEFAULT '' NOT NULL,
	`evidence_json` text DEFAULT '{}' NOT NULL,
	`checked_at` text,
	`first_verified_at` text,
	`last_verified_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `authority_placement_business_status_time_idx` ON `authority_placements` (`business_id`,`status`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `authority_placement_evidence_idx` ON `authority_placements` (`authority_target_id`,`evidence_type`,`source_url`,`destination_url`);--> statement-breakpoint
CREATE TABLE `authority_targets` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`authority_prospect_id` text NOT NULL,
	`opportunity_type` text NOT NULL,
	`publisher_name` text NOT NULL,
	`publisher_url` text NOT NULL,
	`contact_channel` text NOT NULL,
	`contact_value` text NOT NULL,
	`discovery_source` text NOT NULL,
	`evidence_note` text NOT NULL,
	`qualification_json` text DEFAULT '{}' NOT NULL,
	`status` text DEFAULT 'candidate' NOT NULL,
	`risk` text DEFAULT 'review' NOT NULL,
	`review_note` text DEFAULT '' NOT NULL,
	`qualified_by` text DEFAULT '' NOT NULL,
	`qualified_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `authority_target_business_status_time_idx` ON `authority_targets` (`business_id`,`status`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `authority_target_business_url_idx` ON `authority_targets` (`business_id`,`publisher_url`);--> statement-breakpoint
ALTER TABLE `outreach_drafts` ADD `authority_target_id` text;
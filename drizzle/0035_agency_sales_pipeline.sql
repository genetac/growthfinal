CREATE TABLE `business_lifecycle_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`mode` text DEFAULT 'unclassified' NOT NULL,
	`stage` text DEFAULT 'new' NOT NULL,
	`evidence_boundary` text DEFAULT 'public-only' NOT NULL,
	`contact_name` text DEFAULT '' NOT NULL,
	`contact_email` text DEFAULT '' NOT NULL,
	`assigned_to` text DEFAULT '' NOT NULL,
	`next_action` text DEFAULT '' NOT NULL,
	`next_action_at` text,
	`source` text DEFAULT 'operator' NOT NULL,
	`converted_at` text,
	`converted_by` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `business_lifecycle_business_idx` ON `business_lifecycle_profiles` (`business_id`);
--> statement-breakpoint
CREATE INDEX `business_lifecycle_workspace_mode_stage_idx` ON `business_lifecycle_profiles` (`workspace_id`,`mode`,`stage`,`updated_at`);
--> statement-breakpoint
CREATE TABLE `agency_service_catalog_items` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`price_type` text DEFAULT 'custom' NOT NULL,
	`amount` real,
	`billing_cadence` text DEFAULT 'one-time' NOT NULL,
	`deliverables_json` text DEFAULT '[]' NOT NULL,
	`eligibility_json` text DEFAULT '{}' NOT NULL,
	`created_by` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_service_catalog_workspace_code_idx` ON `agency_service_catalog_items` (`workspace_id`,`code`);
--> statement-breakpoint
CREATE INDEX `agency_service_catalog_workspace_status_idx` ON `agency_service_catalog_items` (`workspace_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE TABLE `agency_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`proposal_number` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`request_hash` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`audience_mode` text DEFAULT 'prospect' NOT NULL,
	`evidence_boundary` text DEFAULT 'prospect-public-only' NOT NULL,
	`title` text NOT NULL,
	`client_name` text DEFAULT '' NOT NULL,
	`client_email` text DEFAULT '' NOT NULL,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`service_lines_json` text DEFAULT '[]' NOT NULL,
	`opportunity_lines_json` text DEFAULT '[]' NOT NULL,
	`evidence_snapshot_json` text DEFAULT '[]' NOT NULL,
	`pricing_json` text DEFAULT '{}' NOT NULL,
	`expected_value_json` text DEFAULT '{}' NOT NULL,
	`snapshot_hash` text NOT NULL,
	`terms` text DEFAULT '' NOT NULL,
	`valid_until` text NOT NULL,
	`share_token_hash` text,
	`share_expires_at` text,
	`sent_at` text,
	`accepted_at` text,
	`declined_at` text,
	`withdrawn_at` text,
	`created_by` text NOT NULL,
	`updated_by` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_proposal_workspace_idempotency_idx` ON `agency_proposals` (`workspace_id`,`idempotency_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_proposal_workspace_number_idx` ON `agency_proposals` (`workspace_id`,`proposal_number`);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_proposal_share_token_idx` ON `agency_proposals` (`share_token_hash`);
--> statement-breakpoint
CREATE INDEX `agency_proposal_business_status_time_idx` ON `agency_proposals` (`business_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE INDEX `agency_proposal_workspace_status_time_idx` ON `agency_proposals` (`workspace_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE TABLE `agency_proposal_responses` (
	`id` text PRIMARY KEY NOT NULL,
	`proposal_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`decision` text NOT NULL,
	`proposal_snapshot_hash` text NOT NULL,
	`reviewer_name` text DEFAULT '' NOT NULL,
	`reviewer_email` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`source` text DEFAULT 'shared-proposal' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_proposal_response_proposal_idx` ON `agency_proposal_responses` (`proposal_id`);
--> statement-breakpoint
CREATE INDEX `agency_proposal_response_workspace_time_idx` ON `agency_proposal_responses` (`workspace_id`,`created_at`);

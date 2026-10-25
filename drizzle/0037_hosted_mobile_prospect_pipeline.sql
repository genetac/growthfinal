CREATE TABLE `hosted_mobile_prospects` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text,
	`scout_lead_id` text NOT NULL,
	`source_run_id` text DEFAULT '' NOT NULL,
	`name` text DEFAULT 'Business' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`city` text DEFAULT '' NOT NULL,
	`country` text DEFAULT '' NOT NULL,
	`maps_url` text DEFAULT '' NOT NULL,
	`website_url` text DEFAULT '' NOT NULL,
	`contact_email` text DEFAULT '' NOT NULL,
	`contact_phone` text DEFAULT '' NOT NULL,
	`contact_provenance_json` text DEFAULT '[]' NOT NULL,
	`opportunity_score` real,
	`opportunity_reasons_json` text DEFAULT '[]' NOT NULL,
	`outreach_copy_json` text DEFAULT '{}' NOT NULL,
	`stage` text DEFAULT 'new' NOT NULL,
	`owner` text DEFAULT '' NOT NULL,
	`outcome` text DEFAULT '' NOT NULL,
	`next_action` text DEFAULT '' NOT NULL,
	`follow_up_at` text,
	`notes` text DEFAULT '' NOT NULL,
	`workflow_updated_at` text DEFAULT '' NOT NULL,
	`do_not_contact` integer DEFAULT 0 NOT NULL,
	`do_not_contact_reason` text DEFAULT '' NOT NULL,
	`do_not_contact_at` text,
	`last_outreach_intent_channel` text DEFAULT '' NOT NULL,
	`last_outreach_intent_at` text,
	`snapshot_json` text DEFAULT '{}' NOT NULL,
	`snapshot_hash` text DEFAULT '' NOT NULL,
	`source_observed_at` text NOT NULL,
	`source_updated_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hosted_mobile_prospect_workspace_lead_idx` ON `hosted_mobile_prospects` (`workspace_id`,`scout_lead_id`);
--> statement-breakpoint
CREATE INDEX `hosted_mobile_prospect_workspace_stage_time_idx` ON `hosted_mobile_prospects` (`workspace_id`,`stage`,`updated_at`);
--> statement-breakpoint
CREATE INDEX `hosted_mobile_prospect_workspace_followup_idx` ON `hosted_mobile_prospects` (`workspace_id`,`follow_up_at`);
--> statement-breakpoint
CREATE TABLE `hosted_mobile_prospect_activities` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`prospect_id` text NOT NULL,
	`business_id` text,
	`source_event_id` text DEFAULT '' NOT NULL,
	`idempotency_key` text NOT NULL,
	`activity_type` text NOT NULL,
	`channel` text DEFAULT '' NOT NULL,
	`outcome` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`actor` text DEFAULT 'scout' NOT NULL,
	`occurred_at` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hosted_mobile_prospect_activity_idempotency_idx` ON `hosted_mobile_prospect_activities` (`workspace_id`,`idempotency_key`);
--> statement-breakpoint
CREATE INDEX `hosted_mobile_prospect_activity_prospect_time_idx` ON `hosted_mobile_prospect_activities` (`prospect_id`,`occurred_at`);

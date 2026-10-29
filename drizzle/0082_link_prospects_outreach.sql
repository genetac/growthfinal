-- Growth Decisions phase G: link-gap prospects drawn from archived backlink intersections, each with its stated reason
-- and flags. A shortlisted prospect is handed to the existing authority pipeline (authority_targets → outreach_drafts),
-- where a message needs explicit approval and is sent by a person, never by Growth OS.
CREATE TABLE `link_prospects` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`domain` text NOT NULL,
	`reason` text NOT NULL,
	`evidence_json` text NOT NULL,
	`flags_json` text NOT NULL DEFAULT '[]',
	`observation_id` text NOT NULL,
	`status` text NOT NULL,
	`status_reason` text NOT NULL DEFAULT '',
	`authority_target_id` text,
	`revision` integer NOT NULL DEFAULT 1,
	`created_at` text NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `link_prospect_domain_idx` ON `link_prospects` (`business_id`,`domain`);--> statement-breakpoint
CREATE INDEX `link_prospect_status_idx` ON `link_prospects` (`workspace_id`,`business_id`,`status`);

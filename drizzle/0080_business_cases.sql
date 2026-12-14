-- Business Case (engine M3): one persisted case per business in a workspace. It holds the module selection,
-- runtime, direction and references to the versioned website-assessment and module-proposal artifacts, each
-- with the evidence hash and confirmed-identity reference it was produced from. Stage states are derived from
-- these persisted records when read; nothing is stored as a free-standing "done" flag.
CREATE TABLE IF NOT EXISTS `business_cases` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`direction` text NOT NULL DEFAULT '',
	`runtime` text NOT NULL DEFAULT 'node',
	`selection_json` text NOT NULL DEFAULT '{"explicit":[],"existing":[]}',
	`assessment_artifact_id` text NOT NULL DEFAULT '',
	`assessment_evidence_hash` text NOT NULL DEFAULT '',
	`assessment_identity_ref` text NOT NULL DEFAULT '',
	`proposal_artifact_id` text NOT NULL DEFAULT '',
	`proposal_evidence_hash` text NOT NULL DEFAULT '',
	`proposal_identity_ref` text NOT NULL DEFAULT '',
	`proposal_selection_hash` text NOT NULL DEFAULT '',
	`revision` integer NOT NULL DEFAULT 1,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `business_case_business_idx` ON `business_cases` (`workspace_id`,`business_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `business_case_updated_idx` ON `business_cases` (`workspace_id`,`updated_at`);
--> statement-breakpoint
-- Append-only receipts: one row per accepted command, numbered by the case revision it produced.
CREATE TABLE IF NOT EXISTS `business_case_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`case_id` text NOT NULL,
	`revision` integer NOT NULL,
	`command` text NOT NULL,
	`actor` text NOT NULL,
	`attribution` text NOT NULL DEFAULT 'worker',
	`payload_hash` text NOT NULL,
	`payload_json` text NOT NULL DEFAULT '{}',
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `business_case_event_revision_idx` ON `business_case_events` (`case_id`,`revision`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `business_case_event_workspace_idx` ON `business_case_events` (`workspace_id`,`created_at`);

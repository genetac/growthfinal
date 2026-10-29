-- Growth Decisions (phase D): one traceable record per proposed action for a business. Content is versioned; scores keep
-- their scoring version, weights and input snapshot; every state change and approval is an append-only event; execution
-- leaves receipts with idempotency keys. Nothing here is overwritten: a change is a new version, score or event.
CREATE TABLE `growth_decisions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`state` text NOT NULL,
	`version` integer NOT NULL DEFAULT 1,
	`revision` integer NOT NULL DEFAULT 1,
	`action_type` text NOT NULL,
	`title` text NOT NULL,
	`latest_score_id` text,
	`approved_version` integer,
	`opportunity_ids_json` text NOT NULL DEFAULT '[]',
	`cluster_id` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `growth_decision_business_idx` ON `growth_decisions` (`workspace_id`,`business_id`,`state`,`updated_at`);--> statement-breakpoint
CREATE TABLE `growth_decision_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`decision_id` text NOT NULL,
	`version` integer NOT NULL,
	`content_json` text NOT NULL,
	`content_hash` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `growth_decision_version_idx` ON `growth_decision_versions` (`decision_id`,`version`);--> statement-breakpoint
CREATE TABLE `growth_decision_scores` (
	`id` text PRIMARY KEY NOT NULL,
	`decision_id` text NOT NULL,
	`version` integer NOT NULL,
	`scoring_version` text NOT NULL,
	`weights_json` text NOT NULL,
	`inputs_json` text NOT NULL,
	`components_json` text NOT NULL,
	`score` real,
	`coverage` real NOT NULL,
	`provisional` integer NOT NULL,
	`confidence` text NOT NULL,
	`risk` text NOT NULL,
	`risk_reasons_json` text NOT NULL DEFAULT '[]',
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `growth_decision_score_idx` ON `growth_decision_scores` (`decision_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `growth_decision_events` (
	`id` text PRIMARY KEY NOT NULL,
	`decision_id` text NOT NULL,
	`version` integer NOT NULL,
	`kind` text NOT NULL,
	`from_state` text NOT NULL,
	`to_state` text NOT NULL,
	`actor` text NOT NULL,
	`reason` text NOT NULL DEFAULT '',
	`detail_json` text NOT NULL DEFAULT '{}',
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `growth_decision_event_idx` ON `growth_decision_events` (`decision_id`,`at`);--> statement-breakpoint
CREATE TABLE `growth_decision_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`decision_id` text NOT NULL,
	`version` integer NOT NULL,
	`idempotency_key` text NOT NULL,
	`action` text NOT NULL,
	`status` text NOT NULL,
	`external_ref` text NOT NULL DEFAULT '',
	`error` text NOT NULL DEFAULT '',
	`actor` text NOT NULL,
	`at` text NOT NULL,
	`completed_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `growth_decision_receipt_key_idx` ON `growth_decision_receipts` (`decision_id`,`idempotency_key`);

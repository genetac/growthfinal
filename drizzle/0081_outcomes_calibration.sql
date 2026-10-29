-- Growth Decisions phase F: measured outcomes of executed decisions (append-only; a later measurement is a new row) and
-- scoring versions proposed from the calibration report. A scoring version becomes active only by approval; the previous
-- one is retired, never edited, so every past score stays explainable.
CREATE TABLE `decision_outcomes` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`decision_id` text NOT NULL,
	`decision_version` integer NOT NULL,
	`score_id` text,
	`scoring_version` text NOT NULL,
	`predicted_score` real,
	`confidence` text NOT NULL,
	`action_type` text NOT NULL,
	`window_json` text NOT NULL,
	`metrics_json` text NOT NULL,
	`verdict` text NOT NULL,
	`observation_ids_json` text NOT NULL DEFAULT '[]',
	`note` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `decision_outcome_idx` ON `decision_outcomes` (`workspace_id`,`decision_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `decision_outcome_version_idx` ON `decision_outcomes` (`workspace_id`,`scoring_version`);--> statement-breakpoint
CREATE TABLE `scoring_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`status` text NOT NULL,
	`weights_json` text NOT NULL,
	`based_on` text NOT NULL,
	`report_json` text NOT NULL,
	`note` text NOT NULL,
	`proposed_by` text NOT NULL,
	`proposed_at` text NOT NULL,
	`decided_by` text,
	`decided_at` text,
	`decision_reason` text
);
--> statement-breakpoint
CREATE INDEX `scoring_version_status_idx` ON `scoring_versions` (`workspace_id`,`status`);

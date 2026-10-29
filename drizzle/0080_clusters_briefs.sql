-- Growth Decisions phase E: keyword cluster sets (each run or operator edit is a new, kept set) and structured briefs
-- with their QA result (each edit is a new brief version). Nothing is updated in place.
CREATE TABLE `keyword_cluster_sets` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`algorithm_version` text NOT NULL,
	`market_json` text NOT NULL,
	`clusters_json` text NOT NULL,
	`derived_from` text,
	`edit_json` text,
	`reason` text NOT NULL DEFAULT '',
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `keyword_cluster_set_business_idx` ON `keyword_cluster_sets` (`workspace_id`,`business_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `decision_briefs` (
	`id` text PRIMARY KEY NOT NULL,
	`decision_id` text NOT NULL,
	`decision_version` integer NOT NULL,
	`brief_version` integer NOT NULL,
	`content_json` text NOT NULL,
	`qa_json` text NOT NULL,
	`qa_status` text NOT NULL,
	`source` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `decision_brief_version_idx` ON `decision_briefs` (`decision_id`,`brief_version`);

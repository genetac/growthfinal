CREATE TABLE `campaign_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`campaign_id` text NOT NULL,
	`article_key` text NOT NULL,
	`artifact_key` text NOT NULL,
	`alt_text` text NOT NULL,
	`model` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `campaign_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`model` text NOT NULL,
	`plan_json` text NOT NULL,
	`evidence_json` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);

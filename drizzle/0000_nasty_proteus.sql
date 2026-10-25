CREATE TABLE `activity_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`detail` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `authority_prospects` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`opportunity_type` text NOT NULL,
	`name` text NOT NULL,
	`rationale` text NOT NULL,
	`status` text DEFAULT 'research' NOT NULL,
	`risk` text DEFAULT 'low' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `businesses` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`city` text NOT NULL,
	`country` text NOT NULL,
	`website` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`primary_goal` text NOT NULL,
	`status` text DEFAULT 'ready' NOT NULL,
	`is_demo` integer DEFAULT false NOT NULL,
	`visibility_score` integer DEFAULT 0 NOT NULL,
	`website_score` integer DEFAULT 0 NOT NULL,
	`local_score` integer DEFAULT 0 NOT NULL,
	`authority_score` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `business_workspace_name_idx` ON `businesses` (`workspace_id`,`name`,`city`);--> statement-breakpoint
CREATE TABLE `content_items` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`title` text NOT NULL,
	`content_type` text NOT NULL,
	`target_query` text NOT NULL,
	`intent` text NOT NULL,
	`status` text DEFAULT 'brief' NOT NULL,
	`brief` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `findings` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`scan_id` text NOT NULL,
	`pillar` text NOT NULL,
	`severity` text NOT NULL,
	`title` text NOT NULL,
	`detail` text NOT NULL,
	`evidence_state` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `metrics` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`metric` text NOT NULL,
	`value` real NOT NULL,
	`evidence_state` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `scans` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`status` text NOT NULL,
	`evidence_state` text NOT NULL,
	`source` text NOT NULL,
	`summary` text NOT NULL,
	`competitors_json` text DEFAULT '[]' NOT NULL,
	`visibility_score` integer NOT NULL,
	`website_score` integer NOT NULL,
	`local_score` integer NOT NULL,
	`authority_score` integer NOT NULL,
	`provider_cost` real DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `strategies` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`headline` text NOT NULL,
	`positioning` text NOT NULL,
	`roadmap_json` text NOT NULL,
	`approved_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`provider_customer_id` text,
	`provider_subscription_id` text,
	`plan` text NOT NULL,
	`status` text NOT NULL,
	`renewal_at` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`title` text NOT NULL,
	`rationale` text NOT NULL,
	`priority` text NOT NULL,
	`owner` text DEFAULT 'Growth team' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`due_at` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `website_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`strategy_id` text NOT NULL,
	`revision` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`artifact_key` text NOT NULL,
	`page_count` integer NOT NULL,
	`checks_json` text NOT NULL,
	`deployed_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`name` text NOT NULL,
	`plan` text DEFAULT 'trial' NOT NULL,
	`scan_credits` integer DEFAULT 20 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspaces_owner_idx` ON `workspaces` (`owner_email`);
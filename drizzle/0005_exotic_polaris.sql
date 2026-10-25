CREATE TABLE `privacy_analytics_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`session_hash` text NOT NULL,
	`event_name` text NOT NULL,
	`path` text DEFAULT '/' NOT NULL,
	`referrer_host` text DEFAULT '' NOT NULL,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`consent_state` text DEFAULT 'granted' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `privacy_analytics_business_time_idx` ON `privacy_analytics_events` (`business_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `privacy_analytics_workspace_time_idx` ON `privacy_analytics_events` (`workspace_id`,`created_at`);
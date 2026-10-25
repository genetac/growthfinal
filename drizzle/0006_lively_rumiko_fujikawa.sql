ALTER TABLE `privacy_analytics_events` RENAME COLUMN "created_at" TO "occurred_at";--> statement-breakpoint
DROP INDEX `privacy_analytics_business_time_idx`;--> statement-breakpoint
DROP INDEX `privacy_analytics_workspace_time_idx`;--> statement-breakpoint
CREATE INDEX `privacy_analytics_business_time_idx` ON `privacy_analytics_events` (`business_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `privacy_analytics_workspace_time_idx` ON `privacy_analytics_events` (`workspace_id`,`occurred_at`);
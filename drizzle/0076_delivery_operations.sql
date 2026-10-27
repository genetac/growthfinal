CREATE TABLE `delivery_project_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_key` text NOT NULL,
	`command_id` text NOT NULL,
	`command_hash` text NOT NULL,
	`revision` integer NOT NULL,
	`event_type` text NOT NULL,
	`payload_json` text NOT NULL,
	`actor` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `delivery_event_command_idx` ON `delivery_project_events` (`workspace_id`,`project_key`,`command_id`);--> statement-breakpoint
CREATE INDEX `delivery_event_project_idx` ON `delivery_project_events` (`workspace_id`,`project_key`,`revision`);--> statement-breakpoint
CREATE TABLE `delivery_project_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_key` text NOT NULL,
	`member_email` text NOT NULL,
	`capabilities_json` text DEFAULT '[]' NOT NULL,
	`expires_at` text,
	`updated_by` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `delivery_grant_member_idx` ON `delivery_project_grants` (`workspace_id`,`project_key`,`member_email`);--> statement-breakpoint
CREATE INDEX `delivery_grant_workspace_member_idx` ON `delivery_project_grants` (`workspace_id`,`member_email`);--> statement-breakpoint
CREATE TABLE `delivery_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_key` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`settings_json` text DEFAULT '{}' NOT NULL,
	`portal_version` integer DEFAULT 1 NOT NULL,
	`portal_revoked` integer DEFAULT false NOT NULL,
	`last_command_id` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `delivery_project_workspace_key_idx` ON `delivery_projects` (`workspace_id`,`project_key`);
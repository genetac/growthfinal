CREATE TABLE `engagement_blueprints` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`intake_id` text NOT NULL,
	`business_type` text NOT NULL,
	`type_confirmed` integer DEFAULT 0 NOT NULL,
	`version` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`config_json` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`regulated_confirmation_json` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` text NOT NULL,
	`approved_by` text,
	`approved_at` text,
	`exported_at` text,
	`export_hash` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `engagement_blueprint_version_idx` ON `engagement_blueprints` (`workspace_id`,`intake_id`,`version`);--> statement-breakpoint
CREATE INDEX `engagement_blueprint_status_idx` ON `engagement_blueprints` (`workspace_id`,`intake_id`,`status`);
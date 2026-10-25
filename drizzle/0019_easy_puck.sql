CREATE TABLE `ai_provider_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`mode` text DEFAULT 'cloud' NOT NULL,
	`model` text NOT NULL,
	`base_url` text DEFAULT '' NOT NULL,
	`auth_type` text DEFAULT 'bearer' NOT NULL,
	`secret_encrypted` text DEFAULT '' NOT NULL,
	`credential_fingerprint` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'saved' NOT NULL,
	`last_error` text DEFAULT '' NOT NULL,
	`connected_by` text DEFAULT '' NOT NULL,
	`verified_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_provider_connection_workspace_idx` ON `ai_provider_connections` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `ai_provider_connection_provider_status_idx` ON `ai_provider_connections` (`provider_id`,`status`);--> statement-breakpoint

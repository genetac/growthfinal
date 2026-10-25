CREATE TABLE `provider_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`status` text DEFAULT 'authorizing' NOT NULL,
	`access_token_encrypted` text DEFAULT '' NOT NULL,
	`refresh_token_encrypted` text DEFAULT '' NOT NULL,
	`access_token_expires_at` text,
	`scopes_json` text DEFAULT '[]' NOT NULL,
	`token_type` text DEFAULT 'Bearer' NOT NULL,
	`external_account_id` text DEFAULT '' NOT NULL,
	`external_location_name` text DEFAULT '' NOT NULL,
	`external_location_label` text DEFAULT '' NOT NULL,
	`last_error` text DEFAULT '' NOT NULL,
	`connected_by` text DEFAULT '' NOT NULL,
	`connected_at` text,
	`refreshed_at` text,
	`revoked_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `provider_connection_business_provider_idx` ON `provider_connections` (`workspace_id`,`business_id`,`provider_id`);--> statement-breakpoint
CREATE INDEX `provider_connection_workspace_status_idx` ON `provider_connections` (`workspace_id`,`status`);--> statement-breakpoint
CREATE TABLE `provider_oauth_states` (
	`id` text PRIMARY KEY NOT NULL,
	`state_hash` text NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`redirect_uri` text NOT NULL,
	`expires_at` text NOT NULL,
	`consumed_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `provider_oauth_state_hash_idx` ON `provider_oauth_states` (`state_hash`);--> statement-breakpoint
CREATE INDEX `provider_oauth_state_expiry_idx` ON `provider_oauth_states` (`expires_at`);
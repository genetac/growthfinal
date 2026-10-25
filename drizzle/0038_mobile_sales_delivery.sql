CREATE TABLE `workspace_outreach_email_connections` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`provider_id` text DEFAULT 'gmail-send' NOT NULL,
	`status` text DEFAULT 'disconnected' NOT NULL,
	`sender_email` text DEFAULT '' NOT NULL,
	`access_token_encrypted` text DEFAULT '' NOT NULL,
	`refresh_token_encrypted` text DEFAULT '' NOT NULL,
	`access_token_expires_at` text,
	`scopes_json` text DEFAULT '[]' NOT NULL,
	`token_type` text DEFAULT 'Bearer' NOT NULL,
	`daily_send_limit` integer DEFAULT 15 NOT NULL,
	`last_error` text DEFAULT '' NOT NULL,
	`connected_by` text DEFAULT '' NOT NULL,
	`connected_at` text,
	`refreshed_at` text,
	`revoked_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `workspace_outreach_email_connection_status_idx` ON `workspace_outreach_email_connections` (`status`,`updated_at`);
--> statement-breakpoint
CREATE TABLE `workspace_outreach_oauth_states` (
	`id` text PRIMARY KEY NOT NULL,
	`state_hash` text NOT NULL,
	`workspace_id` text NOT NULL,
	`provider_id` text DEFAULT 'gmail-send' NOT NULL,
	`redirect_uri` text NOT NULL,
	`expires_at` text NOT NULL,
	`consumed_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_outreach_oauth_state_hash_idx` ON `workspace_outreach_oauth_states` (`state_hash`);
--> statement-breakpoint
CREATE INDEX `workspace_outreach_oauth_state_expiry_idx` ON `workspace_outreach_oauth_states` (`expires_at`);
--> statement-breakpoint
CREATE TABLE `hosted_prospect_email_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`prospect_id` text NOT NULL,
	`business_id` text,
	`idempotency_key` text NOT NULL,
	`provider_id` text DEFAULT 'gmail-send' NOT NULL,
	`sender_email` text DEFAULT '' NOT NULL,
	`recipient_email` text NOT NULL,
	`subject` text NOT NULL,
	`body_hash` text NOT NULL,
	`provider_message_id` text DEFAULT '' NOT NULL,
	`provider_thread_id` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`requested_by` text DEFAULT 'operator' NOT NULL,
	`requested_at` text NOT NULL,
	`accepted_at` text,
	`failed_at` text,
	`last_error` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hosted_prospect_email_delivery_idempotency_idx` ON `hosted_prospect_email_deliveries` (`workspace_id`,`idempotency_key`);
--> statement-breakpoint
CREATE INDEX `hosted_prospect_email_delivery_prospect_time_idx` ON `hosted_prospect_email_deliveries` (`prospect_id`,`requested_at`);
--> statement-breakpoint
CREATE INDEX `hosted_prospect_email_delivery_workspace_status_time_idx` ON `hosted_prospect_email_deliveries` (`workspace_id`,`status`,`requested_at`);

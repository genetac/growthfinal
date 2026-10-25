CREATE TABLE `product_licenses` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text,
	`email` text NOT NULL,
	`product` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`provider_session_id` text NOT NULL,
	`provider_customer_id` text,
	`issued_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_license_session_idx` ON `product_licenses` (`provider_session_id`);--> statement-breakpoint
CREATE INDEX `product_license_email_product_idx` ON `product_licenses` (`email`,`product`,`status`);--> statement-breakpoint
CREATE TABLE `workspace_invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`email` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`business_scope_json` text DEFAULT '["*"]' NOT NULL,
	`token_hash` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`invited_by` text NOT NULL,
	`expires_at` text NOT NULL,
	`accepted_at` text,
	`revoked_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_invitation_token_idx` ON `workspace_invitations` (`token_hash`);--> statement-breakpoint
CREATE INDEX `workspace_invitation_workspace_status_idx` ON `workspace_invitations` (`workspace_id`,`status`);--> statement-breakpoint
CREATE INDEX `workspace_invitation_email_status_idx` ON `workspace_invitations` (`email`,`status`);--> statement-breakpoint
CREATE TABLE `workspace_members` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`email` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`business_scope_json` text DEFAULT '["*"]' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`invited_by` text DEFAULT '' NOT NULL,
	`joined_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_member_email_idx` ON `workspace_members` (`workspace_id`,`email`);--> statement-breakpoint
CREATE INDEX `workspace_member_lookup_idx` ON `workspace_members` (`email`,`status`);
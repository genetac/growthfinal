CREATE TABLE `dossier_shares` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`revoked_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dossier_share_token_idx` ON `dossier_shares` (`token_hash`);
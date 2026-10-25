CREATE TABLE `real_client_activation_sessions` (
  `id` text PRIMARY KEY NOT NULL,
  `workspace_id` text NOT NULL,
  `business_id` text NOT NULL,
  `program_id` text NOT NULL,
  `release_version` text NOT NULL,
  `production_certification_run_id` text NOT NULL,
  `activation_hash` text NOT NULL,
  `snapshot_json` text DEFAULT '{}' NOT NULL,
  `armed_by` text NOT NULL,
  `armed_at` text NOT NULL,
  `boundary` text DEFAULT '' NOT NULL,
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `real_client_activation_hash_idx` ON `real_client_activation_sessions` (`activation_hash`);
--> statement-breakpoint
CREATE INDEX `real_client_activation_business_time_idx` ON `real_client_activation_sessions` (`business_id`,`armed_at`);
--> statement-breakpoint
CREATE INDEX `real_client_activation_workspace_program_idx` ON `real_client_activation_sessions` (`workspace_id`,`program_id`,`armed_at`);

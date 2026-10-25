CREATE TABLE `real_client_closed_loop_certifications` (
  `id` text PRIMARY KEY NOT NULL,
  `workspace_id` text NOT NULL,
  `business_id` text NOT NULL,
  `program_id` text DEFAULT '' NOT NULL,
  `status` text NOT NULL,
  `strength` text NOT NULL,
  `trace_hash` text NOT NULL,
  `snapshot_json` text DEFAULT '{}' NOT NULL,
  `requested_by` text DEFAULT '' NOT NULL,
  `certified_at` text NOT NULL,
  `boundary` text DEFAULT '' NOT NULL,
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `real_client_closed_loop_trace_idx` ON `real_client_closed_loop_certifications` (`trace_hash`);
--> statement-breakpoint
CREATE INDEX `real_client_closed_loop_business_time_idx` ON `real_client_closed_loop_certifications` (`business_id`,`certified_at`);
--> statement-breakpoint
CREATE INDEX `real_client_closed_loop_workspace_status_idx` ON `real_client_closed_loop_certifications` (`workspace_id`,`status`,`certified_at`);

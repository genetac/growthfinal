CREATE TABLE `campaign_approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_task_id` text NOT NULL,
	`business_id` text NOT NULL,
	`decision` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`actor` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `campaign_executions` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_task_id` text NOT NULL,
	`business_id` text NOT NULL,
	`status` text NOT NULL,
	`connector` text NOT NULL,
	`input_json` text DEFAULT '{}' NOT NULL,
	`output_json` text DEFAULT '{}' NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`completed_at` text
);
--> statement-breakpoint
CREATE TABLE `campaign_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`business_id` text NOT NULL,
	`phase` text NOT NULL,
	`week` integer NOT NULL,
	`workstream` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`priority` text NOT NULL,
	`execution_mode` text NOT NULL,
	`connector` text NOT NULL,
	`state` text NOT NULL,
	`approval_status` text NOT NULL,
	`blocking_reason` text DEFAULT '' NOT NULL,
	`source_evidence_json` text DEFAULT '[]' NOT NULL,
	`dependency_ids_json` text DEFAULT '[]' NOT NULL,
	`action_json` text DEFAULT '{}' NOT NULL,
	`verification_json` text DEFAULT '{}' NOT NULL,
	`result_json` text DEFAULT '{}' NOT NULL,
	`scheduled_at` text NOT NULL,
	`completed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);

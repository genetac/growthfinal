CREATE TABLE `agency_order_portals` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`headline` text NOT NULL,
	`introduction` text DEFAULT '' NOT NULL,
	`catalog_item_ids_json` text DEFAULT '[]' NOT NULL,
	`default_country` text DEFAULT 'Lithuania' NOT NULL,
	`share_token_hash` text,
	`valid_until` text NOT NULL,
	`activated_at` text,
	`revoked_at` text,
	`created_by` text NOT NULL,
	`updated_by` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_order_portal_share_token_idx` ON `agency_order_portals` (`share_token_hash`);
--> statement-breakpoint
CREATE INDEX `agency_order_portal_workspace_status_idx` ON `agency_order_portals` (`workspace_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE TABLE `agency_order_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`portal_id` text NOT NULL,
	`public_reference` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`request_hash` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`linked_business_id` text,
	`qualification_run_id` text,
	`proposal_id` text,
	`contact_name` text NOT NULL,
	`contact_email` text NOT NULL,
	`contact_phone` text DEFAULT '' NOT NULL,
	`business_name` text NOT NULL,
	`category` text NOT NULL,
	`city` text NOT NULL,
	`country` text NOT NULL,
	`website` text DEFAULT '' NOT NULL,
	`goal` text NOT NULL,
	`budget_amount` real,
	`budget_currency` text DEFAULT 'EUR' NOT NULL,
	`budget_cadence` text DEFAULT 'unknown' NOT NULL,
	`autonomy_preference` text DEFAULT 'approve-before-changes' NOT NULL,
	`selected_service_ids_json` text DEFAULT '[]' NOT NULL,
	`intake_snapshot_json` text NOT NULL,
	`intake_hash` text NOT NULL,
	`consent_version` text NOT NULL,
	`source` text DEFAULT 'public-order-portal' NOT NULL,
	`submitted_at` text NOT NULL,
	`linked_at` text,
	`linked_by` text DEFAULT '' NOT NULL,
	`proposal_at` text,
	`closed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_order_request_portal_idempotency_idx` ON `agency_order_requests` (`portal_id`,`idempotency_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_order_request_reference_idx` ON `agency_order_requests` (`public_reference`);
--> statement-breakpoint
CREATE INDEX `agency_order_request_workspace_status_idx` ON `agency_order_requests` (`workspace_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE INDEX `agency_order_request_business_idx` ON `agency_order_requests` (`linked_business_id`,`updated_at`);
--> statement-breakpoint
CREATE TABLE `agency_order_qualification_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`order_request_id` text NOT NULL,
	`business_id` text,
	`engine_version` text NOT NULL,
	`input_hash` text NOT NULL,
	`outcome` text NOT NULL,
	`service_results_json` text DEFAULT '[]' NOT NULL,
	`recommended_service_ids_json` text DEFAULT '[]' NOT NULL,
	`missing_prerequisites_json` text DEFAULT '[]' NOT NULL,
	`proposal_ready` integer DEFAULT false NOT NULL,
	`qualification_hash` text NOT NULL,
	`boundary` text NOT NULL,
	`created_by` text DEFAULT 'system' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agency_order_qualification_request_input_idx` ON `agency_order_qualification_runs` (`order_request_id`,`input_hash`);
--> statement-breakpoint
CREATE INDEX `agency_order_qualification_workspace_outcome_idx` ON `agency_order_qualification_runs` (`workspace_id`,`outcome`,`created_at`);

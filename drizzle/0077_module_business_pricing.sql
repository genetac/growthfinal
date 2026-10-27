CREATE TABLE `intake_business_types` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`request_id` text NOT NULL,
	`business_type` text NOT NULL,
	`detected_type` text NOT NULL,
	`matched` text DEFAULT '' NOT NULL,
	`confirmed_by` text NOT NULL,
	`confirmed_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `intake_business_type_request_idx` ON `intake_business_types` (`workspace_id`,`request_id`);--> statement-breakpoint
CREATE TABLE `module_business_prices` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`business_type` text NOT NULL,
	`amount_cents` integer,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `module_business_price_idx` ON `module_business_prices` (`workspace_id`,`module_id`,`business_type`);
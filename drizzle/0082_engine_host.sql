-- Engine host (Host Integration Port v1, lib/engine-host.ts): the records Growth OS keeps when it hosts the
-- engine. The engine plans and routes; Growth OS owns identity, approvals, budgets, run state, artifacts and the
-- activity log. Engine events go to activity_events through lib/activity-log.ts, so there is no event table here.
--
-- 1. Approvals bound to scope, requesting credential, command id and version, and the exact input digest, with an
--    expiry. Decided once by the workspace owner or an admin, never by the requester.
CREATE TABLE IF NOT EXISTS `engine_command_approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text,
	`project_id` text,
	`scope_key` text NOT NULL,
	`command_id` text NOT NULL,
	`command_version` text NOT NULL,
	`input_digest` text NOT NULL,
	`risk` text NOT NULL,
	`permissions_json` text NOT NULL DEFAULT '[]',
	`status` text NOT NULL DEFAULT 'pending',
	`requested_by` text NOT NULL,
	`decided_by` text NOT NULL DEFAULT '',
	`decision_note` text NOT NULL DEFAULT '',
	`expires_at` text NOT NULL,
	`decided_at` text,
	`created_at` text NOT NULL,
	CHECK (`status` IN ('pending', 'approved', 'rejected'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `engine_approval_binding_idx` ON `engine_command_approvals` (`workspace_id`,`scope_key`,`command_id`,`command_version`,`input_digest`,`status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `engine_approval_workspace_idx` ON `engine_command_approvals` (`workspace_id`,`created_at`);
--> statement-breakpoint
-- 2. Per-workspace engine budget, set by the owner. Amounts are integer micro-USD.
CREATE TABLE IF NOT EXISTS `engine_budgets` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`per_run_usd_micros` integer NOT NULL,
	`period_total_usd_micros` integer NOT NULL,
	`updated_by` text NOT NULL DEFAULT '',
	`updated_at` text NOT NULL,
	CHECK (`per_run_usd_micros` >= 0 AND `period_total_usd_micros` >= 0)
);
--> statement-breakpoint
-- 3. Budget reservations: one per reservation key and workspace, so a retried run never reserves twice.
CREATE TABLE IF NOT EXISTS `engine_budget_reservations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text,
	`scope_key` text NOT NULL,
	`reservation_key` text NOT NULL,
	`command_id` text NOT NULL,
	`cost_usd_micros` integer NOT NULL,
	`period_start` text NOT NULL,
	`status` text NOT NULL DEFAULT 'reserved',
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	CHECK (`status` IN ('reserved', 'settled', 'released')),
	CHECK (`cost_usd_micros` >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `engine_budget_reservation_key_idx` ON `engine_budget_reservations` (`workspace_id`,`reservation_key`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `engine_budget_reservation_period_idx` ON `engine_budget_reservations` (`workspace_id`,`period_start`,`status`);
--> statement-breakpoint
-- 4. Engine runs: the plan as enqueued (immutable), its state and node results. Idempotent per workspace and key.
--    Owner decision U-2 may later move these runs into execution_workflows.
CREATE TABLE IF NOT EXISTS `engine_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text,
	`project_id` text,
	`scope_key` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`plan_id` text NOT NULL,
	`plan_digest` text NOT NULL,
	`task_digest` text NOT NULL,
	`plan_json` text NOT NULL,
	`state` text NOT NULL DEFAULT 'queued',
	`results_json` text NOT NULL DEFAULT '[]',
	`requested_by` text NOT NULL,
	`lease_token` text NOT NULL DEFAULT '',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`started_at` text,
	`completed_at` text,
	`cancelled_at` text,
	CHECK (`state` IN ('queued', 'running', 'succeeded', 'failed', 'cancelled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `engine_run_idempotency_idx` ON `engine_runs` (`workspace_id`,`idempotency_key`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `engine_run_scope_time_idx` ON `engine_runs` (`workspace_id`,`scope_key`,`updated_at`);
--> statement-breakpoint
-- 5. Engine artifacts: JSON up to 256 KB, stored with its SHA-256 and never changed.
CREATE TABLE IF NOT EXISTS `engine_artifacts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text,
	`project_id` text,
	`scope_key` text NOT NULL,
	`kind` text NOT NULL,
	`media_type` text NOT NULL,
	`sha256` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`content` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `engine_artifact_scope_idx` ON `engine_artifacts` (`workspace_id`,`scope_key`,`created_at`);
--> statement-breakpoint
-- 6. Database guards. An approval is decided once and its binding never changes. A run plan never changes and a
--    finished run stays finished. Artifacts are never edited.
CREATE TRIGGER IF NOT EXISTS engine_command_approvals_decide_once BEFORE UPDATE ON engine_command_approvals
FOR EACH ROW WHEN OLD.status <> 'pending'
  OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.business_id IS NOT OLD.business_id OR NEW.project_id IS NOT OLD.project_id
  OR NEW.scope_key IS NOT OLD.scope_key OR NEW.command_id IS NOT OLD.command_id OR NEW.command_version IS NOT OLD.command_version
  OR NEW.input_digest IS NOT OLD.input_digest OR NEW.requested_by IS NOT OLD.requested_by OR NEW.expires_at IS NOT OLD.expires_at
BEGIN
  SELECT RAISE(ABORT, 'engine approvals are decided once and never rebound');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS engine_runs_plan_final BEFORE UPDATE ON engine_runs
FOR EACH ROW WHEN OLD.state IN ('succeeded', 'failed', 'cancelled')
  OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.scope_key IS NOT OLD.scope_key OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.plan_json IS NOT OLD.plan_json OR NEW.plan_digest IS NOT OLD.plan_digest OR NEW.requested_by IS NOT OLD.requested_by
BEGIN
  SELECT RAISE(ABORT, 'engine run plans are immutable and finished runs are final');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS engine_artifacts_no_update BEFORE UPDATE ON engine_artifacts
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'engine artifacts are immutable');
END;

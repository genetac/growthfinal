/** Legacy provisioning DDL, mechanically extracted from the existing bootstrap.
 * Versioned drizzle migrations are authoritative for normal installs/hosting. */
export const RUNTIME_SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS workspace_integration_credentials (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, provider_id text NOT NULL, secret_encrypted text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'saved', updated_by text NOT NULL DEFAULT '', updated_at text NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS workspace_integration_credential_provider_idx ON workspace_integration_credentials(workspace_id,provider_id);
CREATE TABLE IF NOT EXISTS activity_events (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text,
  actor text NOT NULL, action text NOT NULL, detail text NOT NULL, created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS website_review_budget_idx ON activity_events (workspace_id, created_at, detail) WHERE action = 'website.public-assessment';
CREATE TABLE IF NOT EXISTS authority_prospects (
  id text PRIMARY KEY NOT NULL, business_id text NOT NULL, opportunity_type text NOT NULL,
  name text NOT NULL, rationale text NOT NULL, status text DEFAULT 'research' NOT NULL,
  risk text DEFAULT 'low' NOT NULL, created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS authority_targets (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  authority_prospect_id text NOT NULL, opportunity_type text NOT NULL,
  publisher_name text NOT NULL, publisher_url text NOT NULL,
  contact_channel text NOT NULL, contact_value text NOT NULL,
  discovery_source text NOT NULL, evidence_note text NOT NULL,
  qualification_json text DEFAULT '{}' NOT NULL,
  status text DEFAULT 'candidate' NOT NULL, risk text DEFAULT 'review' NOT NULL,
  review_note text DEFAULT '' NOT NULL, qualified_by text DEFAULT '' NOT NULL,
  qualified_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS authority_target_business_status_time_idx
  ON authority_targets (business_id, status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS authority_target_business_url_idx
  ON authority_targets (business_id, publisher_url);
CREATE TABLE IF NOT EXISTS authority_placements (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  authority_target_id text NOT NULL, outreach_draft_id text,
  evidence_type text NOT NULL, source_url text NOT NULL,
  destination_url text DEFAULT '' NOT NULL,
  status text DEFAULT 'unverified' NOT NULL, http_status integer DEFAULT 0 NOT NULL,
  anchor_text text DEFAULT '' NOT NULL, rel_attributes text DEFAULT '' NOT NULL,
  evidence_json text DEFAULT '{}' NOT NULL, checked_at text,
  first_verified_at text, last_verified_at text,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS authority_placement_business_status_time_idx
  ON authority_placements (business_id, status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS authority_placement_evidence_idx
  ON authority_placements (authority_target_id, evidence_type, source_url, destination_url);
CREATE TABLE IF NOT EXISTS authority_follow_ups (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  outreach_draft_id text NOT NULL, sequence integer NOT NULL, due_at text NOT NULL,
  subject text NOT NULL, body text NOT NULL,
  status text DEFAULT 'planned' NOT NULL, note text DEFAULT '' NOT NULL,
  completed_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS authority_follow_up_business_due_idx
  ON authority_follow_ups (business_id, due_at);
CREATE UNIQUE INDEX IF NOT EXISTS authority_follow_up_sequence_idx
  ON authority_follow_ups (outreach_draft_id, sequence);
CREATE TABLE IF NOT EXISTS workspace_operator_state (
  workspace_id text PRIMARY KEY NOT NULL, active_business_id text DEFAULT '' NOT NULL,
  last_mobile_tab text DEFAULT 'today' NOT NULL, updated_by text DEFAULT '' NOT NULL,
  updated_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS businesses (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, name text NOT NULL,
  category text NOT NULL, city text NOT NULL, country text NOT NULL,
  website text DEFAULT '' NOT NULL, phone text DEFAULT '' NOT NULL,
  address text DEFAULT '' NOT NULL, primary_goal text NOT NULL,
  status text DEFAULT 'ready' NOT NULL, is_demo integer DEFAULT false NOT NULL,
  visibility_score integer DEFAULT 0 NOT NULL, website_score integer DEFAULT 0 NOT NULL,
  local_score integer DEFAULT 0 NOT NULL, authority_score integer DEFAULT 0 NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS business_workspace_name_idx
  ON businesses (workspace_id, name, city);
CREATE TABLE IF NOT EXISTS content_items (
  id text PRIMARY KEY NOT NULL, business_id text NOT NULL, title text NOT NULL,
  content_type text NOT NULL, target_query text NOT NULL, intent text NOT NULL,
  status text DEFAULT 'brief' NOT NULL, brief text NOT NULL, created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS content_revisions (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  content_item_id text NOT NULL, revision integer NOT NULL,
  status text DEFAULT 'draft' NOT NULL, generator text NOT NULL, model text NOT NULL,
  title text NOT NULL, slug text NOT NULL, meta_title text NOT NULL,
  meta_description text NOT NULL, excerpt text NOT NULL, content_json text NOT NULL,
  content_html text NOT NULL, schema_json text DEFAULT '{}' NOT NULL,
  claims_json text DEFAULT '[]' NOT NULL, quality_json text DEFAULT '[]' NOT NULL,
  approval_note text DEFAULT '' NOT NULL, approved_by text DEFAULT '' NOT NULL,
  approved_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS content_revision_business_time_idx
  ON content_revisions (business_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS content_revision_number_idx
  ON content_revisions (content_item_id, revision);
CREATE TABLE IF NOT EXISTS growth_programs (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  title text NOT NULL, version integer DEFAULT 1 NOT NULL, status text DEFAULT 'draft' NOT NULL,
  planning_mode text DEFAULT 'adaptive' NOT NULL, primary_objective text NOT NULL,
  optimization_profile_json text DEFAULT '{}' NOT NULL, source_ids_json text DEFAULT '[]' NOT NULL,
  commitment_ids_json text DEFAULT '[]' NOT NULL, constraint_ids_json text DEFAULT '[]' NOT NULL,
  milestone_ids_json text DEFAULT '[]' NOT NULL, legacy_campaign_id text DEFAULT '' NOT NULL,
  starts_at text, target_end_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS growth_program_workspace_status_idx
  ON growth_programs (workspace_id, status, updated_at);
CREATE INDEX IF NOT EXISTS growth_program_business_status_idx
  ON growth_programs (business_id, status, updated_at);
CREATE TABLE IF NOT EXISTS program_sources (
  id text PRIMARY KEY NOT NULL, program_id text NOT NULL, business_id text NOT NULL,
  source_type text NOT NULL, authority text NOT NULL, title text NOT NULL, source_ref text NOT NULL,
  source_hash text DEFAULT '' NOT NULL, version text DEFAULT '1' NOT NULL, immutable integer DEFAULT 0 NOT NULL,
  metadata_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS program_source_program_time_idx ON program_sources (program_id, created_at);
CREATE INDEX IF NOT EXISTS program_source_business_type_idx ON program_sources (business_id, source_type);
CREATE TABLE IF NOT EXISTS program_commitments (
  id text PRIMARY KEY NOT NULL, program_id text NOT NULL, business_id text NOT NULL, source_id text NOT NULL,
  kind text NOT NULL, workstream text NOT NULL, title text NOT NULL, description text NOT NULL,
  deliverable_type text NOT NULL, required integer DEFAULT 0 NOT NULL, minimum_quantity integer,
  unit text DEFAULT 'item' NOT NULL, priority text DEFAULT 'P1' NOT NULL, state text DEFAULT 'planned' NOT NULL,
  earliest_start_at text, target_start_at text, target_end_at text, deadline_at text,
  dependency_ids_json text DEFAULT '[]' NOT NULL, access_requirements_json text DEFAULT '[]' NOT NULL,
  evidence_requirements_json text DEFAULT '[]' NOT NULL, success_metric_keys_json text DEFAULT '[]' NOT NULL,
  execution_policy text DEFAULT 'planning-only' NOT NULL, verification_policy text DEFAULT 'evidence-required' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS program_commitment_program_state_idx ON program_commitments (program_id, state, priority);
CREATE INDEX IF NOT EXISTS program_commitment_business_workstream_idx ON program_commitments (business_id, workstream, state);
CREATE TABLE IF NOT EXISTS program_constraints (
  id text PRIMARY KEY NOT NULL, program_id text NOT NULL, business_id text NOT NULL, source_id text NOT NULL,
  kind text NOT NULL, state text DEFAULT 'active' NOT NULL, severity text DEFAULT 'medium' NOT NULL,
  title text NOT NULL, description text NOT NULL, blocks_workstreams_json text DEFAULT '[]' NOT NULL,
  blocks_commitment_ids_json text DEFAULT '[]' NOT NULL, evidence_claim_ids_json text DEFAULT '[]' NOT NULL,
  starts_at text, expected_resolution_at text, resolved_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS program_constraint_program_state_idx ON program_constraints (program_id, state, severity);
CREATE INDEX IF NOT EXISTS program_constraint_business_state_idx ON program_constraints (business_id, state, updated_at);
CREATE TABLE IF NOT EXISTS program_milestones (
  id text PRIMARY KEY NOT NULL, program_id text NOT NULL, business_id text NOT NULL, source_id text NOT NULL,
  title text NOT NULL, objective text NOT NULL, commitment_ids_json text DEFAULT '[]' NOT NULL,
  exit_criteria_json text DEFAULT '[]' NOT NULL, verification_json text DEFAULT '{}' NOT NULL,
  state text DEFAULT 'planned' NOT NULL, target_at text, verified_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS program_milestone_program_state_idx ON program_milestones (program_id, state, target_at);
CREATE INDEX IF NOT EXISTS program_milestone_business_time_idx ON program_milestones (business_id, target_at);
CREATE TABLE IF NOT EXISTS campaign_plans (
  id text PRIMARY KEY NOT NULL, business_id text NOT NULL, status text DEFAULT 'draft' NOT NULL,
  model text NOT NULL, plan_json text NOT NULL, evidence_json text NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS campaign_assets (
  id text PRIMARY KEY NOT NULL, business_id text NOT NULL, campaign_id text NOT NULL,
  article_key text NOT NULL, artifact_key text NOT NULL, alt_text text NOT NULL,
  model text NOT NULL, created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS campaign_tasks (
  id text PRIMARY KEY NOT NULL, campaign_id text NOT NULL, business_id text NOT NULL,
  phase text NOT NULL, week integer NOT NULL, workstream text NOT NULL,
  title text NOT NULL, description text NOT NULL, priority text NOT NULL,
  execution_mode text NOT NULL, connector text NOT NULL, state text NOT NULL,
  approval_status text NOT NULL, blocking_reason text DEFAULT '' NOT NULL,
  source_evidence_json text DEFAULT '[]' NOT NULL,
  dependency_ids_json text DEFAULT '[]' NOT NULL, action_json text DEFAULT '{}' NOT NULL,
  verification_json text DEFAULT '{}' NOT NULL, result_json text DEFAULT '{}' NOT NULL,
  scheduled_at text NOT NULL, completed_at text, created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS campaign_approvals (
  id text PRIMARY KEY NOT NULL, campaign_task_id text NOT NULL, business_id text NOT NULL,
  decision text NOT NULL, note text DEFAULT '' NOT NULL, actor text NOT NULL,
  created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS campaign_executions (
  id text PRIMARY KEY NOT NULL, campaign_task_id text NOT NULL, business_id text NOT NULL,
  status text NOT NULL, connector text NOT NULL, input_json text DEFAULT '{}' NOT NULL,
  output_json text DEFAULT '{}' NOT NULL, error text DEFAULT '' NOT NULL,
  created_at text NOT NULL, completed_at text
);
CREATE TABLE IF NOT EXISTS findings (
  id text PRIMARY KEY NOT NULL, business_id text NOT NULL, scan_id text NOT NULL,
  pillar text NOT NULL, severity text NOT NULL, title text NOT NULL, detail text NOT NULL,
  evidence_state text NOT NULL, source text NOT NULL, created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS metrics (
  id text PRIMARY KEY NOT NULL, business_id text NOT NULL, metric text NOT NULL,
  value real NOT NULL, evidence_state text NOT NULL, created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS provider_connection_checks (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text,
  provider_id text NOT NULL, status text NOT NULL, message text NOT NULL,
  capabilities_json text DEFAULT '[]' NOT NULL,
  evidence_state text DEFAULT 'not-measured' NOT NULL,
  latency_ms integer DEFAULT 0 NOT NULL, checked_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS provider_checks_workspace_provider_time_idx
  ON provider_connection_checks (workspace_id, provider_id, checked_at);
CREATE TABLE IF NOT EXISTS ai_provider_connections (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL,
  provider_id text NOT NULL, mode text DEFAULT 'cloud' NOT NULL,
  model text NOT NULL, base_url text DEFAULT '' NOT NULL,
  auth_type text DEFAULT 'bearer' NOT NULL,
  secret_encrypted text DEFAULT '' NOT NULL,
  credential_fingerprint text DEFAULT '' NOT NULL,
  status text DEFAULT 'saved' NOT NULL,
  last_error text DEFAULT '' NOT NULL,
  connected_by text DEFAULT '' NOT NULL, verified_at text,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ai_provider_connection_workspace_idx
  ON ai_provider_connections (workspace_id);
CREATE INDEX IF NOT EXISTS ai_provider_connection_provider_status_idx
  ON ai_provider_connections (provider_id, status);
CREATE TABLE IF NOT EXISTS ai_router_routes (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, provider_id text NOT NULL,
  mode text DEFAULT 'cloud' NOT NULL, model text NOT NULL, base_url text DEFAULT '' NOT NULL,
  auth_type text DEFAULT 'bearer' NOT NULL, secret_encrypted text DEFAULT '' NOT NULL,
  credential_fingerprint text DEFAULT '' NOT NULL, status text DEFAULT 'saved' NOT NULL,
  enabled integer DEFAULT 1 NOT NULL, task_classes_json text DEFAULT '[]' NOT NULL,
  cost_tier integer DEFAULT 3 NOT NULL, quality_tier integer DEFAULT 3 NOT NULL,
  last_error text DEFAULT '' NOT NULL, connected_by text DEFAULT '' NOT NULL, verified_at text,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ai_router_route_workspace_provider_model_idx
  ON ai_router_routes (workspace_id, provider_id, model, base_url);
CREATE INDEX IF NOT EXISTS ai_router_route_workspace_status_idx
  ON ai_router_routes (workspace_id, status, enabled);
CREATE TABLE IF NOT EXISTS ai_task_runs (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text DEFAULT '' NOT NULL,
  task_class text NOT NULL, risk_class text DEFAULT 'normal' NOT NULL, route_id text NOT NULL,
  provider_id text NOT NULL, model text NOT NULL, attempt integer DEFAULT 1 NOT NULL,
  status text NOT NULL, validator_state text DEFAULT 'not-requested' NOT NULL,
  latency_ms integer DEFAULT 0 NOT NULL, cost_tier integer DEFAULT 3 NOT NULL,
  quality_tier integer DEFAULT 3 NOT NULL, response_hash text DEFAULT '' NOT NULL,
  error text DEFAULT '' NOT NULL, escalation_reason text DEFAULT '' NOT NULL,
  independent_verification_route_id text DEFAULT '' NOT NULL,
  independent_verification_state text DEFAULT 'not-requested' NOT NULL, created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_task_run_workspace_task_time_idx
  ON ai_task_runs (workspace_id, task_class, created_at);
CREATE INDEX IF NOT EXISTS ai_task_run_route_time_idx
  ON ai_task_runs (route_id, created_at);
CREATE INDEX IF NOT EXISTS ai_task_run_business_time_idx
  ON ai_task_runs (business_id, created_at);
CREATE TABLE IF NOT EXISTS internal_ai_job_runs (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  program_id text NOT NULL, commitment_id text DEFAULT '' NOT NULL,
  recipe_id text NOT NULL, recipe_version integer DEFAULT 1 NOT NULL,
  task_class text NOT NULL, risk_class text DEFAULT 'normal' NOT NULL, status text NOT NULL,
  request_hash text NOT NULL, response_hash text DEFAULT '' NOT NULL,
  route_id text DEFAULT '' NOT NULL, provider_id text DEFAULT '' NOT NULL,
  provider_label text DEFAULT '' NOT NULL, model text DEFAULT '' NOT NULL,
  cost_tier integer, quality_tier integer, latency_ms integer,
  validator_state text DEFAULT 'failed' NOT NULL,
  independent_verification_route_id text DEFAULT '' NOT NULL,
  independent_verification_state text DEFAULT 'not-requested' NOT NULL,
  attempts_json text DEFAULT '[]' NOT NULL, approved_fact_refs_json text DEFAULT '[]' NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL, source_refs_json text DEFAULT '[]' NOT NULL,
  output_json text DEFAULT '{}' NOT NULL, error text DEFAULT '' NOT NULL,
  created_at text NOT NULL, completed_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS internal_ai_job_run_workspace_time_idx
  ON internal_ai_job_runs (workspace_id, created_at);
CREATE INDEX IF NOT EXISTS internal_ai_job_run_business_time_idx
  ON internal_ai_job_runs (business_id, created_at);
CREATE INDEX IF NOT EXISTS internal_ai_job_run_program_time_idx
  ON internal_ai_job_runs (program_id, created_at);
CREATE INDEX IF NOT EXISTS internal_ai_job_run_commitment_time_idx
  ON internal_ai_job_runs (commitment_id, created_at);
CREATE INDEX IF NOT EXISTS internal_ai_job_run_recipe_time_idx
  ON internal_ai_job_runs (recipe_id, created_at);
CREATE TABLE IF NOT EXISTS analysis_artifacts (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  artifact_type text NOT NULL, artifact_version integer DEFAULT 1 NOT NULL,
  status text DEFAULT 'current' NOT NULL, evidence_hash text NOT NULL,
  evidence_packet_hash text DEFAULT '' NOT NULL, compiler_run_id text DEFAULT '' NOT NULL,
  next_best_action_id text DEFAULT '' NOT NULL, provider_id text DEFAULT 'deterministic' NOT NULL,
  model text DEFAULT '' NOT NULL, source_ref text DEFAULT '' NOT NULL,
  input_json text DEFAULT '{}' NOT NULL, output_json text DEFAULT '{}' NOT NULL,
  validation_json text DEFAULT '{}' NOT NULL, boundary text DEFAULT '' NOT NULL,
  created_by text DEFAULT 'system' NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS analysis_artifact_business_type_time_idx
  ON analysis_artifacts (business_id, artifact_type, updated_at);
CREATE INDEX IF NOT EXISTS analysis_artifact_workspace_time_idx
  ON analysis_artifacts (workspace_id, updated_at);
CREATE INDEX IF NOT EXISTS analysis_artifact_evidence_hash_idx
  ON analysis_artifacts (business_id, evidence_hash);
CREATE UNIQUE INDEX IF NOT EXISTS analysis_artifact_identity_idx
  ON analysis_artifacts (business_id, artifact_type, artifact_version, evidence_hash, compiler_run_id, provider_id, model);
CREATE TABLE IF NOT EXISTS provider_connections (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  provider_id text NOT NULL, status text DEFAULT 'authorizing' NOT NULL,
  access_token_encrypted text DEFAULT '' NOT NULL,
  refresh_token_encrypted text DEFAULT '' NOT NULL,
  access_token_expires_at text, scopes_json text DEFAULT '[]' NOT NULL,
  token_type text DEFAULT 'Bearer' NOT NULL,
  external_account_id text DEFAULT '' NOT NULL,
  external_location_name text DEFAULT '' NOT NULL,
  external_location_label text DEFAULT '' NOT NULL,
  last_error text DEFAULT '' NOT NULL, connected_by text DEFAULT '' NOT NULL,
  connected_at text, refreshed_at text, revoked_at text,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS provider_connection_business_provider_idx
  ON provider_connections (workspace_id, business_id, provider_id);
CREATE INDEX IF NOT EXISTS provider_connection_workspace_status_idx
  ON provider_connections (workspace_id, status);
CREATE TABLE IF NOT EXISTS provider_oauth_states (
  id text PRIMARY KEY NOT NULL, state_hash text NOT NULL,
  workspace_id text NOT NULL, business_id text NOT NULL, provider_id text NOT NULL,
  redirect_uri text NOT NULL, expires_at text NOT NULL, consumed_at text,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS provider_oauth_state_hash_idx
  ON provider_oauth_states (state_hash);
CREATE INDEX IF NOT EXISTS provider_oauth_state_expiry_idx
  ON provider_oauth_states (expires_at);
CREATE TABLE IF NOT EXISTS provider_measurements (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  provider_id text NOT NULL, metric text NOT NULL, value real NOT NULL,
  unit text NOT NULL, period_start text NOT NULL, period_end text NOT NULL,
  evidence_state text NOT NULL, source text NOT NULL,
  metadata_json text DEFAULT '{}' NOT NULL, captured_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS provider_measurements_business_time_idx
  ON provider_measurements (business_id, captured_at);
CREATE INDEX IF NOT EXISTS provider_measurements_provider_metric_idx
  ON provider_measurements (provider_id, metric);
CREATE UNIQUE INDEX IF NOT EXISTS provider_measurements_period_idx
  ON provider_measurements (business_id, provider_id, metric, period_start, period_end);
CREATE TABLE IF NOT EXISTS usage_events (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text,
  meter text NOT NULL, quantity integer DEFAULT 1 NOT NULL,
  unit_cost real DEFAULT 0 NOT NULL, total_cost real DEFAULT 0 NOT NULL,
  source text NOT NULL, reference_id text DEFAULT '' NOT NULL,
  metadata_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_workspace_meter_time_idx
  ON usage_events (workspace_id, meter, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS usage_reference_meter_idx
  ON usage_events (workspace_id, meter, reference_id);
CREATE TABLE IF NOT EXISTS delivery_jobs (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  content_item_id text NOT NULL, content_revision_id text, campaign_task_id text,
  channel text NOT NULL,
  status text DEFAULT 'awaiting_approval' NOT NULL, target_url text DEFAULT '' NOT NULL,
  external_id text DEFAULT '' NOT NULL, request_json text NOT NULL,
  response_json text DEFAULT '{}' NOT NULL, error text DEFAULT '' NOT NULL,
  approved_by text DEFAULT '' NOT NULL, approved_at text, published_at text,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS delivery_business_time_idx
  ON delivery_jobs (business_id, created_at);
CREATE TABLE IF NOT EXISTS business_profile_reviews (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  provider_review_name text NOT NULL, review_id text NOT NULL,
  reviewer_display_name text DEFAULT 'Anonymous reviewer' NOT NULL,
  reviewer_profile_photo_url text DEFAULT '' NOT NULL,
  reviewer_is_anonymous integer DEFAULT false NOT NULL,
  star_rating integer DEFAULT 0 NOT NULL, comment text DEFAULT '' NOT NULL,
  review_create_time text NOT NULL, review_update_time text NOT NULL,
  existing_reply_comment text DEFAULT '' NOT NULL, existing_reply_update_time text,
  existing_reply_state text DEFAULT '' NOT NULL,
  existing_reply_policy_violation text DEFAULT '' NOT NULL,
  review_reply_url text DEFAULT '' NOT NULL,
  source text DEFAULT 'Google Business Profile API' NOT NULL,
  evidence_hash text NOT NULL, observed_at text NOT NULL, expires_at text NOT NULL,
  draft_comment text DEFAULT '' NOT NULL,
  draft_status text DEFAULT 'not_prepared' NOT NULL,
  draft_payload_hash text DEFAULT '' NOT NULL,
  source_review_hash text DEFAULT '' NOT NULL,
  approved_by text DEFAULT '' NOT NULL, approved_at text, published_at text,
  response_json text DEFAULT '{}' NOT NULL, error text DEFAULT '' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS business_profile_review_business_time_idx
  ON business_profile_reviews (business_id, review_update_time);
CREATE INDEX IF NOT EXISTS business_profile_review_expiry_idx
  ON business_profile_reviews (expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS business_profile_review_workspace_name_idx
  ON business_profile_reviews (workspace_id, provider_review_name);
CREATE TABLE IF NOT EXISTS outreach_drafts (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  authority_prospect_id text NOT NULL, authority_target_id text, publisher_name text NOT NULL,
  publisher_url text NOT NULL, contact_channel text NOT NULL,
  contact_value text DEFAULT '' NOT NULL, content_artifact_id text, subject text NOT NULL, body text NOT NULL,
  status text DEFAULT 'draft' NOT NULL, approval_note text DEFAULT '' NOT NULL,
  approved_by text DEFAULT '' NOT NULL, approved_at text, sent_at text,
  placement_state text DEFAULT 'not-claimed' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS outreach_business_time_idx
  ON outreach_drafts (business_id, created_at);
CREATE INDEX IF NOT EXISTS outreach_content_artifact_idx
  ON outreach_drafts (workspace_id, business_id, content_artifact_id);
CREATE TABLE IF NOT EXISTS privacy_analytics_events (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  session_hash text NOT NULL, event_name text NOT NULL, path text DEFAULT '/' NOT NULL,
  referrer_host text DEFAULT '' NOT NULL, metadata_json text DEFAULT '{}' NOT NULL,
  consent_state text DEFAULT 'granted' NOT NULL, occurred_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS privacy_analytics_business_time_idx
  ON privacy_analytics_events (business_id, occurred_at);
CREATE INDEX IF NOT EXISTS privacy_analytics_workspace_time_idx
  ON privacy_analytics_events (workspace_id, occurred_at);
CREATE TABLE IF NOT EXISTS evidence_claims (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  scan_id text DEFAULT '' NOT NULL, field text NOT NULL, value_json text NOT NULL,
  value_text text DEFAULT '' NOT NULL, provenance text NOT NULL, quality_state text NOT NULL,
  provider text NOT NULL, source_url text DEFAULT '' NOT NULL, observed_at text NOT NULL,
  confidence real NOT NULL, confidence_components_json text DEFAULT '{}' NOT NULL,
  evidence_ids_json text DEFAULT '[]' NOT NULL, scope_json text DEFAULT '{}' NOT NULL,
  payload_hash text NOT NULL, note text DEFAULT '' NOT NULL,
  superseded_by text DEFAULT '' NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS evidence_claim_business_field_time_idx
  ON evidence_claims (business_id, field, observed_at);
CREATE INDEX IF NOT EXISTS evidence_claim_scan_idx ON evidence_claims (scan_id);
CREATE INDEX IF NOT EXISTS evidence_claim_provider_idx ON evidence_claims (provider, observed_at);
CREATE UNIQUE INDEX IF NOT EXISTS evidence_claim_scan_payload_idx
  ON evidence_claims (scan_id, field, provider, payload_hash);
CREATE TABLE IF NOT EXISTS business_economics_profiles (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  schema_version integer DEFAULT 1 NOT NULL, currency text DEFAULT 'EUR' NOT NULL,
  profile_json text DEFAULT '{}' NOT NULL, provenance text DEFAULT 'owner-reported' NOT NULL,
  source text DEFAULT 'business-owner-input' NOT NULL, updated_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS business_economics_profile_business_idx
  ON business_economics_profiles (business_id);
CREATE INDEX IF NOT EXISTS business_economics_profile_workspace_idx
  ON business_economics_profiles (workspace_id, updated_at);
CREATE TABLE IF NOT EXISTS growth_policies (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  schema_version integer DEFAULT 1 NOT NULL, autonomy_level integer DEFAULT 2 NOT NULL,
  currency text DEFAULT 'EUR' NOT NULL, max_monthly_spend real,
  max_risk_for_automatic_execution real DEFAULT 0.15 NOT NULL,
  min_confidence_for_automatic_execution real DEFAULT 90 NOT NULL,
  require_reversible_for_automatic_execution integer DEFAULT true NOT NULL,
  external_effects_require_approval integer DEFAULT true NOT NULL,
  unknown_cost_blocks_automatic_execution integer DEFAULT true NOT NULL,
  forbidden_action_types_json text DEFAULT '[]' NOT NULL,
  protected_targets_json text DEFAULT '[]' NOT NULL,
  rules_json text DEFAULT '{}' NOT NULL, updated_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS growth_policy_business_idx ON growth_policies (business_id);
CREATE INDEX IF NOT EXISTS growth_policy_workspace_idx ON growth_policies (workspace_id, updated_at);
CREATE TABLE IF NOT EXISTS policy_action_approvals (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  policy_id text NOT NULL, action_id text NOT NULL, action_contract_hash text NOT NULL,
  decision text DEFAULT 'approved' NOT NULL, note text DEFAULT '' NOT NULL,
  actor text DEFAULT '' NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS policy_action_approval_hash_idx
  ON policy_action_approvals (business_id, action_id, action_contract_hash);
CREATE INDEX IF NOT EXISTS policy_action_approval_business_time_idx
  ON policy_action_approvals (business_id, updated_at);
CREATE TABLE IF NOT EXISTS policy_authorization_runs (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  policy_id text NOT NULL, action_id text DEFAULT '' NOT NULL, action_contract_hash text DEFAULT '' NOT NULL,
  connector_run_id text DEFAULT '' NOT NULL, connector_id text DEFAULT '' NOT NULL,
  approval_id text DEFAULT '' NOT NULL, decision text NOT NULL, autonomy_level integer DEFAULT 2 NOT NULL,
  gates_json text DEFAULT '[]' NOT NULL, blockers_json text DEFAULT '[]' NOT NULL,
  reasons_json text DEFAULT '[]' NOT NULL, future_automatic_eligibility integer DEFAULT false NOT NULL,
  framework_execution_enabled integer DEFAULT false NOT NULL, boundary text DEFAULT '' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS policy_authorization_business_time_idx
  ON policy_authorization_runs (business_id, updated_at);
CREATE INDEX IF NOT EXISTS policy_authorization_action_time_idx
  ON policy_authorization_runs (action_id, updated_at);
CREATE TABLE IF NOT EXISTS execution_workflows (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  action_id text NOT NULL,
  action_type text NOT NULL,
  action_contract_hash text NOT NULL,
  action_snapshot_json text DEFAULT '{}' NOT NULL,
  authorization_run_id text NOT NULL,
  authorization_snapshot_hash text NOT NULL,
  authorization_snapshot_json text DEFAULT '{}' NOT NULL,
  connector_run_id text DEFAULT '' NOT NULL,
  connector_id text DEFAULT 'manual-operator' NOT NULL,
  idempotency_key text NOT NULL,
  correlation_id text NOT NULL,
  state text DEFAULT 'queued' NOT NULL,
  desired_state text DEFAULT '' NOT NULL,
  retry_safety text DEFAULT 'manual' NOT NULL,
  attempt_count integer DEFAULT 0 NOT NULL,
  max_attempts integer DEFAULT 1 NOT NULL,
  lease_owner text DEFAULT '' NOT NULL,
  lease_token text DEFAULT '' NOT NULL,
  lease_expires_at text,
  next_attempt_at text,
  waiting_reason text DEFAULT '' NOT NULL,
  reconciliation_required integer DEFAULT false NOT NULL,
  last_error text DEFAULT '' NOT NULL,
  input_json text DEFAULT '{}' NOT NULL,
  result_json text DEFAULT '{}' NOT NULL,
  rollback_json text DEFAULT '{}' NOT NULL,
  dead_letter_at text,
  started_at text,
  completed_at text,
  cancelled_at text,
  created_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS execution_workflow_idempotency_idx ON execution_workflows (idempotency_key);
CREATE INDEX IF NOT EXISTS execution_workflow_business_state_time_idx ON execution_workflows (business_id, state, updated_at);
CREATE INDEX IF NOT EXISTS execution_workflow_action_time_idx ON execution_workflows (action_id, updated_at);
CREATE INDEX IF NOT EXISTS execution_workflow_lease_idx ON execution_workflows (state, lease_expires_at);

CREATE TABLE IF NOT EXISTS execution_attempts (
  id text PRIMARY KEY NOT NULL,
  workflow_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  attempt_number integer NOT NULL,
  connector_id text NOT NULL,
  lease_token text NOT NULL,
  status text DEFAULT 'running' NOT NULL,
  input_hash text DEFAULT '' NOT NULL,
  output_json text DEFAULT '{}' NOT NULL,
  error text DEFAULT '' NOT NULL,
  started_at text NOT NULL,
  completed_at text,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS execution_attempt_workflow_number_idx ON execution_attempts (workflow_id, attempt_number);
CREATE INDEX IF NOT EXISTS execution_attempt_business_time_idx ON execution_attempts (business_id, started_at);

CREATE TABLE IF NOT EXISTS execution_events (
  id text PRIMARY KEY NOT NULL,
  workflow_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  sequence integer NOT NULL,
  event_type text NOT NULL,
  from_state text DEFAULT '' NOT NULL,
  to_state text NOT NULL,
  actor text DEFAULT 'system' NOT NULL,
  note text DEFAULT '' NOT NULL,
  payload_json text DEFAULT '{}' NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS execution_event_workflow_sequence_idx ON execution_events (workflow_id, sequence);
CREATE INDEX IF NOT EXISTS execution_event_business_time_idx ON execution_events (business_id, created_at);

CREATE TABLE IF NOT EXISTS execution_outbox (
  id text PRIMARY KEY NOT NULL,
  workflow_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  event_type text NOT NULL,
  idempotency_key text NOT NULL,
  payload_json text DEFAULT '{}' NOT NULL,
  status text DEFAULT 'queued' NOT NULL,
  attempt_count integer DEFAULT 0 NOT NULL,
  next_attempt_at text,
  acked_at text,
  last_error text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS execution_outbox_idempotency_idx ON execution_outbox (idempotency_key);
CREATE INDEX IF NOT EXISTS execution_outbox_status_time_idx ON execution_outbox (status, updated_at);

CREATE TABLE IF NOT EXISTS workflow_ingress_events (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text,
  source text DEFAULT 'scout' NOT NULL,
  event_type text NOT NULL,
  idempotency_key text NOT NULL,
  payload_json text DEFAULT '{}' NOT NULL,
  received_at text NOT NULL,
  processed_at text,
  status text DEFAULT 'received' NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS workflow_ingress_workspace_idempotency_idx ON workflow_ingress_events (workspace_id, idempotency_key);
CREATE INDEX IF NOT EXISTS workflow_ingress_workspace_time_idx ON workflow_ingress_events (workspace_id, received_at);

CREATE TABLE IF NOT EXISTS hosted_mobile_prospects (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text,
  scout_lead_id text NOT NULL,
  source_run_id text DEFAULT '' NOT NULL,
  name text DEFAULT 'Business' NOT NULL,
  address text DEFAULT '' NOT NULL,
  city text DEFAULT '' NOT NULL,
  country text DEFAULT '' NOT NULL,
  maps_url text DEFAULT '' NOT NULL,
  website_url text DEFAULT '' NOT NULL,
  contact_email text DEFAULT '' NOT NULL,
  contact_phone text DEFAULT '' NOT NULL,
  contact_provenance_json text DEFAULT '[]' NOT NULL,
  opportunity_score real,
  opportunity_reasons_json text DEFAULT '[]' NOT NULL,
  outreach_copy_json text DEFAULT '{}' NOT NULL,
  stage text DEFAULT 'new' NOT NULL,
  owner text DEFAULT '' NOT NULL,
  outcome text DEFAULT '' NOT NULL,
  next_action text DEFAULT '' NOT NULL,
  follow_up_at text,
  notes text DEFAULT '' NOT NULL,
  workflow_updated_at text DEFAULT '' NOT NULL,
  do_not_contact integer DEFAULT 0 NOT NULL,
  do_not_contact_reason text DEFAULT '' NOT NULL,
  do_not_contact_at text,
  last_outreach_intent_channel text DEFAULT '' NOT NULL,
  last_outreach_intent_at text,
  snapshot_json text DEFAULT '{}' NOT NULL,
  snapshot_hash text DEFAULT '' NOT NULL,
  source_observed_at text NOT NULL,
  source_updated_at text NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS hosted_mobile_prospect_workspace_lead_idx ON hosted_mobile_prospects (workspace_id, scout_lead_id);
CREATE INDEX IF NOT EXISTS hosted_mobile_prospect_workspace_stage_time_idx ON hosted_mobile_prospects (workspace_id, stage, updated_at);
CREATE INDEX IF NOT EXISTS hosted_mobile_prospect_workspace_followup_idx ON hosted_mobile_prospects (workspace_id, follow_up_at);

CREATE TABLE IF NOT EXISTS workspace_outreach_email_connections (
  workspace_id text PRIMARY KEY NOT NULL,
  provider_id text DEFAULT 'gmail-send' NOT NULL,
  status text DEFAULT 'disconnected' NOT NULL,
  sender_email text DEFAULT '' NOT NULL,
  access_token_encrypted text DEFAULT '' NOT NULL,
  refresh_token_encrypted text DEFAULT '' NOT NULL,
  access_token_expires_at text,
  scopes_json text DEFAULT '[]' NOT NULL,
  token_type text DEFAULT 'Bearer' NOT NULL,
  daily_send_limit integer DEFAULT 15 NOT NULL,
  last_error text DEFAULT '' NOT NULL,
  connected_by text DEFAULT '' NOT NULL,
  connected_at text,
  refreshed_at text,
  revoked_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS workspace_outreach_email_connection_status_idx ON workspace_outreach_email_connections (status, updated_at);

CREATE TABLE IF NOT EXISTS workspace_outreach_oauth_states (
  id text PRIMARY KEY NOT NULL,
  state_hash text NOT NULL,
  workspace_id text NOT NULL,
  provider_id text DEFAULT 'gmail-send' NOT NULL,
  redirect_uri text NOT NULL,
  expires_at text NOT NULL,
  consumed_at text,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS workspace_outreach_oauth_state_hash_idx ON workspace_outreach_oauth_states (state_hash);
CREATE INDEX IF NOT EXISTS workspace_outreach_oauth_state_expiry_idx ON workspace_outreach_oauth_states (expires_at);

CREATE TABLE IF NOT EXISTS hosted_prospect_email_deliveries (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  prospect_id text NOT NULL,
  business_id text,
  idempotency_key text NOT NULL,
  provider_id text DEFAULT 'gmail-send' NOT NULL,
  sender_email text DEFAULT '' NOT NULL,
  recipient_email text NOT NULL,
  subject text NOT NULL,
  body_hash text NOT NULL,
  provider_message_id text DEFAULT '' NOT NULL,
  provider_thread_id text DEFAULT '' NOT NULL,
  status text DEFAULT 'pending' NOT NULL,
  requested_by text DEFAULT 'operator' NOT NULL,
  requested_at text NOT NULL,
  accepted_at text,
  failed_at text,
  last_error text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS hosted_prospect_email_delivery_idempotency_idx ON hosted_prospect_email_deliveries (workspace_id, idempotency_key);
CREATE INDEX IF NOT EXISTS hosted_prospect_email_delivery_prospect_time_idx ON hosted_prospect_email_deliveries (prospect_id, requested_at);
CREATE INDEX IF NOT EXISTS hosted_prospect_email_delivery_workspace_status_time_idx ON hosted_prospect_email_deliveries (workspace_id, status, requested_at);

CREATE TABLE IF NOT EXISTS hosted_mobile_prospect_activities (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  prospect_id text NOT NULL,
  business_id text,
  source_event_id text DEFAULT '' NOT NULL,
  idempotency_key text NOT NULL,
  activity_type text NOT NULL,
  channel text DEFAULT '' NOT NULL,
  outcome text DEFAULT '' NOT NULL,
  note text DEFAULT '' NOT NULL,
  payload_json text DEFAULT '{}' NOT NULL,
  actor text DEFAULT 'scout' NOT NULL,
  occurred_at text NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS hosted_mobile_prospect_activity_idempotency_idx ON hosted_mobile_prospect_activities (workspace_id, idempotency_key);
CREATE INDEX IF NOT EXISTS hosted_mobile_prospect_activity_prospect_time_idx ON hosted_mobile_prospect_activities (prospect_id, occurred_at);

CREATE TABLE IF NOT EXISTS orchestration_dispatches (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  workflow_id text NOT NULL,
  action_id text NOT NULL,
  action_contract_hash text NOT NULL,
  authorization_snapshot_hash text NOT NULL,
  native_instance_id text NOT NULL,
  coordinator_key text NOT NULL,
  dispatch_fingerprint text NOT NULL,
  idempotency_key text NOT NULL,
  expected_attempt_number integer NOT NULL,
  mode text DEFAULT 'd1-fallback' NOT NULL,
  status text DEFAULT 'created' NOT NULL,
  envelope_json text DEFAULT '{}' NOT NULL,
  result_json text DEFAULT '{}' NOT NULL,
  queue_attempt_count integer DEFAULT 0 NOT NULL,
  workflow_instance_id text DEFAULT '' NOT NULL,
  last_error text DEFAULT '' NOT NULL,
  requested_by text DEFAULT 'system' NOT NULL,
  started_at text,
  completed_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS orchestration_dispatch_idempotency_idx ON orchestration_dispatches (idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS orchestration_dispatch_native_instance_idx ON orchestration_dispatches (native_instance_id);
CREATE INDEX IF NOT EXISTS orchestration_dispatch_business_status_time_idx ON orchestration_dispatches (business_id, status, updated_at);
CREATE INDEX IF NOT EXISTS orchestration_dispatch_workflow_time_idx ON orchestration_dispatches (workflow_id, updated_at);

CREATE TABLE IF NOT EXISTS verification_receipts (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  workflow_id text NOT NULL,
  execution_attempt_id text DEFAULT '' NOT NULL,
  action_id text NOT NULL,
  action_contract_hash text NOT NULL,
  authorization_snapshot_hash text NOT NULL,
  connector_id text NOT NULL,
  verifier_type text NOT NULL,
  status text DEFAULT 'pending' NOT NULL,
  precondition_json text DEFAULT '{}' NOT NULL,
  expected_postcondition_json text DEFAULT '{}' NOT NULL,
  observed_postcondition_json text DEFAULT '{}' NOT NULL,
  measurement_json text DEFAULT '{}' NOT NULL,
  checks_json text DEFAULT '[]' NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL,
  attempt_count integer DEFAULT 0 NOT NULL,
  last_error text DEFAULT '' NOT NULL,
  note text DEFAULT '' NOT NULL,
  checked_at text,
  created_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS verification_receipt_workflow_idx ON verification_receipts (workflow_id);
CREATE INDEX IF NOT EXISTS verification_receipt_business_time_idx ON verification_receipts (business_id, updated_at);
CREATE INDEX IF NOT EXISTS verification_receipt_action_time_idx ON verification_receipts (action_id, updated_at);

CREATE TABLE IF NOT EXISTS verification_attempts (
  id text PRIMARY KEY NOT NULL,
  receipt_id text NOT NULL,
  workflow_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  attempt_number integer NOT NULL,
  verifier_type text NOT NULL,
  status text NOT NULL,
  observation_hash text DEFAULT '' NOT NULL,
  checks_json text DEFAULT '[]' NOT NULL,
  observation_json text DEFAULT '{}' NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL,
  error text DEFAULT '' NOT NULL,
  started_at text NOT NULL,
  completed_at text NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS verification_attempt_receipt_number_idx ON verification_attempts (receipt_id, attempt_number);
CREATE INDEX IF NOT EXISTS verification_attempt_business_time_idx ON verification_attempts (business_id, completed_at);

CREATE TABLE IF NOT EXISTS growth_experiments (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  workflow_id text NOT NULL,
  action_id text NOT NULL,
  verification_receipt_id text NOT NULL,
  action_contract_hash text NOT NULL,
  authorization_snapshot_hash text NOT NULL,
  hypothesis text NOT NULL,
  metric_source text DEFAULT 'privacy-analytics' NOT NULL,
  metric_names_json text DEFAULT '[]' NOT NULL,
  primary_metric text NOT NULL,
  sample_metric text NOT NULL,
  aggregation text DEFAULT 'rate' NOT NULL,
  goal_direction text DEFAULT 'increase' NOT NULL,
  baseline_window_start text NOT NULL,
  baseline_window_end text NOT NULL,
  outcome_window_start text NOT NULL,
  outcome_window_end text NOT NULL,
  decision_rule_json text DEFAULT '{}' NOT NULL,
  experiment_hash text NOT NULL,
  idempotency_key text NOT NULL,
  baseline_observation_id text DEFAULT '' NOT NULL,
  outcome_observation_id text DEFAULT '' NOT NULL,
  overlap_workflow_ids_json text DEFAULT '[]' NOT NULL,
  status text DEFAULT 'collecting' NOT NULL,
  outcome text DEFAULT 'not-evaluated' NOT NULL,
  result_json text DEFAULT '{}' NOT NULL,
  created_by text DEFAULT '' NOT NULL,
  evaluated_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS growth_experiment_idempotency_idx ON growth_experiments (idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS growth_experiment_hash_idx ON growth_experiments (experiment_hash);
CREATE INDEX IF NOT EXISTS growth_experiment_business_time_idx ON growth_experiments (business_id, updated_at);
CREATE INDEX IF NOT EXISTS growth_experiment_workflow_time_idx ON growth_experiments (workflow_id, updated_at);
CREATE INDEX IF NOT EXISTS growth_experiment_status_end_idx ON growth_experiments (status, outcome_window_end);

CREATE TABLE IF NOT EXISTS experiment_observations (
  id text PRIMARY KEY NOT NULL,
  experiment_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  phase text NOT NULL,
  source text DEFAULT 'privacy-analytics' NOT NULL,
  metric_names_json text DEFAULT '[]' NOT NULL,
  primary_metric text NOT NULL,
  sample_metric text NOT NULL,
  aggregation text NOT NULL,
  window_start text NOT NULL,
  window_end text NOT NULL,
  metric_values_json text DEFAULT '{}' NOT NULL,
  primary_value real,
  sample_size integer DEFAULT 0 NOT NULL,
  unit text NOT NULL,
  observation_hash text NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL,
  observed_at text NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS experiment_observation_phase_idx ON experiment_observations (experiment_id, phase);
CREATE UNIQUE INDEX IF NOT EXISTS experiment_observation_hash_idx ON experiment_observations (observation_hash);
CREATE INDEX IF NOT EXISTS experiment_observation_business_time_idx ON experiment_observations (business_id, observed_at);

CREATE TABLE IF NOT EXISTS outcome_learning_settings (
  workspace_id text PRIMARY KEY NOT NULL,
  contribute_anonymized_outcomes integer DEFAULT false NOT NULL,
  updated_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS outcome_learning_settings_contribution_idx ON outcome_learning_settings (contribute_anonymized_outcomes, updated_at);

CREATE TABLE IF NOT EXISTS outcome_learning_records (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  experiment_id text NOT NULL,
  experiment_hash text NOT NULL,
  action_id text NOT NULL,
  action_contract_hash text NOT NULL,
  verification_receipt_id text NOT NULL,
  baseline_observation_hash text NOT NULL,
  outcome_observation_hash text NOT NULL,
  outcome text NOT NULL,
  vertical text NOT NULL,
  market_size_band text DEFAULT 'unknown' NOT NULL,
  starting_state_band text NOT NULL,
  action_type text NOT NULL,
  primary_metric text NOT NULL,
  aggregation text NOT NULL,
  goal_direction text NOT NULL,
  time_horizon_band text NOT NULL,
  confidence_band text NOT NULL,
  baseline_value real,
  outcome_value real,
  absolute_delta real,
  relative_delta real,
  baseline_sample_size integer DEFAULT 0 NOT NULL,
  outcome_sample_size integer DEFAULT 0 NOT NULL,
  minimum_sample_per_window integer DEFAULT 1 NOT NULL,
  time_horizon_days integer DEFAULT 1 NOT NULL,
  observation_volume_band text NOT NULL,
  learning_hash text NOT NULL,
  idempotency_key text NOT NULL,
  attribution text NOT NULL,
  boundary text NOT NULL,
  recorded_at text NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS outcome_learning_experiment_idx ON outcome_learning_records (experiment_id);
CREATE UNIQUE INDEX IF NOT EXISTS outcome_learning_hash_idx ON outcome_learning_records (learning_hash);
CREATE UNIQUE INDEX IF NOT EXISTS outcome_learning_idempotency_idx ON outcome_learning_records (idempotency_key);
CREATE INDEX IF NOT EXISTS outcome_learning_business_time_idx ON outcome_learning_records (business_id, recorded_at);
CREATE INDEX IF NOT EXISTS outcome_learning_workspace_time_idx ON outcome_learning_records (workspace_id, recorded_at);
CREATE INDEX IF NOT EXISTS outcome_learning_pattern_dimensions_idx ON outcome_learning_records (action_type, primary_metric, outcome);

CREATE TABLE IF NOT EXISTS outcome_pattern_statistics (
  id text PRIMARY KEY NOT NULL,
  pattern_hash text NOT NULL,
  vertical text NOT NULL,
  market_size_band text NOT NULL,
  starting_state_band text NOT NULL,
  action_type text NOT NULL,
  primary_metric text NOT NULL,
  aggregation text NOT NULL,
  goal_direction text NOT NULL,
  time_horizon_band text NOT NULL,
  confidence_band text NOT NULL,
  sample_count integer DEFAULT 0 NOT NULL,
  distinct_business_count integer DEFAULT 0 NOT NULL,
  distinct_workspace_count integer DEFAULT 0 NOT NULL,
  winner_count integer DEFAULT 0 NOT NULL,
  neutral_count integer DEFAULT 0 NOT NULL,
  regression_count integer DEFAULT 0 NOT NULL,
  inconclusive_count integer DEFAULT 0 NOT NULL,
  conclusive_count integer DEFAULT 0 NOT NULL,
  directional_sample_count integer DEFAULT 0 NOT NULL,
  observed_winner_rate real DEFAULT 0 NOT NULL,
  regression_rate real DEFAULT 0 NOT NULL,
  neutral_rate real DEFAULT 0 NOT NULL,
  inconclusive_rate real DEFAULT 0 NOT NULL,
  directional_winner_rate real,
  wilson_lower_bound real,
  wilson_upper_bound real,
  mean_absolute_delta real,
  median_absolute_delta real,
  mean_relative_delta real,
  median_relative_delta real,
  eligible integer DEFAULT false NOT NULL,
  eligibility_reasons_json text DEFAULT '[]' NOT NULL,
  playbook_score real DEFAULT 0 NOT NULL,
  boundary text NOT NULL,
  aggregated_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS outcome_pattern_hash_idx ON outcome_pattern_statistics (pattern_hash);
CREATE INDEX IF NOT EXISTS outcome_pattern_eligible_score_idx ON outcome_pattern_statistics (eligible, playbook_score);
CREATE INDEX IF NOT EXISTS outcome_pattern_match_idx ON outcome_pattern_statistics (action_type, primary_metric, vertical);

CREATE TABLE IF NOT EXISTS playbook_recommendations (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  action_id text NOT NULL,
  action_contract_hash text NOT NULL,
  action_type text NOT NULL,
  source_pattern_id text NOT NULL,
  source_pattern_hash text NOT NULL,
  recommendation_hash text NOT NULL,
  playbook_id text DEFAULT 'outcome-backed-action-v1' NOT NULL,
  score real DEFAULT 0 NOT NULL,
  status text DEFAULT 'advisory' NOT NULL,
  recommendation_json text DEFAULT '{}' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS playbook_recommendation_hash_idx ON playbook_recommendations (recommendation_hash);
CREATE UNIQUE INDEX IF NOT EXISTS playbook_action_pattern_idx ON playbook_recommendations (action_id, action_contract_hash, source_pattern_hash);
CREATE INDEX IF NOT EXISTS playbook_business_time_idx ON playbook_recommendations (business_id, updated_at);

CREATE TABLE IF NOT EXISTS monitoring_profiles (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  enabled integer DEFAULT true NOT NULL,
  cadence_hours integer DEFAULT 24 NOT NULL,
  sources_json text DEFAULT '[]' NOT NULL,
  paid_external_enabled integer DEFAULT false NOT NULL,
  continuous_autopilot_enabled integer DEFAULT false NOT NULL,
  thresholds_json text DEFAULT '{}' NOT NULL,
  baseline_run_id text DEFAULT '' NOT NULL,
  last_run_at text,
  next_run_at text,
  updated_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS monitoring_profile_business_idx ON monitoring_profiles (business_id);
CREATE INDEX IF NOT EXISTS monitoring_profile_due_idx ON monitoring_profiles (enabled, next_run_at);

CREATE TABLE IF NOT EXISTS monitoring_runs (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  profile_id text NOT NULL,
  status text DEFAULT 'running' NOT NULL,
  previous_run_id text DEFAULT '' NOT NULL,
  sources_json text DEFAULT '[]' NOT NULL,
  refresh_json text DEFAULT '{}' NOT NULL,
  snapshot_hash text DEFAULT '' NOT NULL,
  snapshot_json text DEFAULT '{}' NOT NULL,
  point_count integer DEFAULT 0 NOT NULL,
  change_count integer DEFAULT 0 NOT NULL,
  regression_count integer DEFAULT 0 NOT NULL,
  recovery_count integer DEFAULT 0 NOT NULL,
  critical_count integer DEFAULT 0 NOT NULL,
  high_count integer DEFAULT 0 NOT NULL,
  requires_strategy_recompile integer DEFAULT false NOT NULL,
  requires_policy_reevaluation integer DEFAULT false NOT NULL,
  verification_regressed integer DEFAULT false NOT NULL,
  note text DEFAULT '' NOT NULL,
  started_at text NOT NULL,
  completed_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS monitoring_run_business_time_idx ON monitoring_runs (business_id, updated_at);
CREATE INDEX IF NOT EXISTS monitoring_run_profile_time_idx ON monitoring_runs (profile_id, updated_at);

CREATE TABLE IF NOT EXISTS monitoring_change_events (
  id text PRIMARY KEY NOT NULL,
  run_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  source text NOT NULL,
  point_key text NOT NULL,
  field text NOT NULL,
  scope_json text DEFAULT '{}' NOT NULL,
  change_type text NOT NULL,
  severity text NOT NULL,
  previous_claim_id text DEFAULT '' NOT NULL,
  current_claim_id text DEFAULT '' NOT NULL,
  previous_value_json text DEFAULT 'null' NOT NULL,
  current_value_json text DEFAULT 'null' NOT NULL,
  invalidates_verification integer DEFAULT false NOT NULL,
  requires_strategy_recompile integer DEFAULT false NOT NULL,
  requires_policy_reevaluation integer DEFAULT false NOT NULL,
  note text DEFAULT '' NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS monitoring_change_run_point_idx ON monitoring_change_events (run_id, point_key);
CREATE INDEX IF NOT EXISTS monitoring_change_business_severity_idx ON monitoring_change_events (business_id, severity, created_at);



CREATE TABLE IF NOT EXISTS continuous_autopilot_runs (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  monitoring_run_id text NOT NULL,
  status text DEFAULT 'observed' NOT NULL,
  decision text DEFAULT 'observe-only' NOT NULL,
  prior_next_best_action_id text DEFAULT '' NOT NULL,
  current_next_best_action_id text DEFAULT '' NOT NULL,
  strategy_compiler_run_id text DEFAULT '' NOT NULL,
  connector_run_id text DEFAULT '' NOT NULL,
  policy_run_id text DEFAULT '' NOT NULL,
  policy_decision text DEFAULT '' NOT NULL,
  execution_disposition text DEFAULT 'not-requested' NOT NULL,
  workflow_id text DEFAULT '' NOT NULL,
  dispatch_id text DEFAULT '' NOT NULL,
  steps_json text DEFAULT '[]' NOT NULL,
  note text DEFAULT '' NOT NULL,
  created_by text DEFAULT 'system' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS continuous_autopilot_monitoring_run_idx ON continuous_autopilot_runs (monitoring_run_id);
CREATE INDEX IF NOT EXISTS continuous_autopilot_business_time_idx ON continuous_autopilot_runs (business_id, updated_at);
CREATE INDEX IF NOT EXISTS continuous_autopilot_status_time_idx ON continuous_autopilot_runs (status, updated_at);

CREATE TABLE IF NOT EXISTS business_digital_twins (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  schema_version integer DEFAULT 1 NOT NULL, identity_json text DEFAULT '{}' NOT NULL,
  snapshot_json text DEFAULT '{}' NOT NULL, evidence_claim_ids_json text DEFAULT '[]' NOT NULL,
  resolution_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS business_digital_twin_business_idx
  ON business_digital_twins (business_id);
CREATE INDEX IF NOT EXISTS business_digital_twin_workspace_idx
  ON business_digital_twins (workspace_id, updated_at);
CREATE TABLE IF NOT EXISTS strategy_compiler_runs (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  schema_version integer DEFAULT 1 NOT NULL, opportunity_count integer DEFAULT 0 NOT NULL,
  next_best_opportunity_id text DEFAULT '' NOT NULL, next_best_action_id text DEFAULT '' NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL, missing_evidence_json text DEFAULT '[]' NOT NULL, boundary text DEFAULT '' NOT NULL,
  compiler_version text DEFAULT '9.27' NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS strategy_compiler_run_business_time_idx
  ON strategy_compiler_runs (business_id, updated_at);
CREATE INDEX IF NOT EXISTS strategy_compiler_run_workspace_time_idx
  ON strategy_compiler_runs (workspace_id, updated_at);
CREATE TABLE IF NOT EXISTS growth_opportunities (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, compiler_run_id text NOT NULL,
  rule_id text NOT NULL, category text NOT NULL, title text NOT NULL, objective text NOT NULL, problem text NOT NULL, reason text NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL, evidence_providers_json text DEFAULT '[]' NOT NULL, components_json text DEFAULT '{}' NOT NULL,
  component_coverage_percent real DEFAULT 0 NOT NULL, opportunity_score real DEFAULT 0 NOT NULL, execution_modifier real DEFAULT 0 NOT NULL,
  priority_score real DEFAULT 0 NOT NULL, expected_value_json text DEFAULT '{}' NOT NULL, status text DEFAULT 'prioritized' NOT NULL,
  source_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS growth_opportunity_business_priority_idx
  ON growth_opportunities (business_id, priority_score);
CREATE INDEX IF NOT EXISTS growth_opportunity_run_idx ON growth_opportunities (compiler_run_id);
CREATE TABLE IF NOT EXISTS growth_actions (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, opportunity_id text NOT NULL, compiler_run_id text NOT NULL,
  action_type text NOT NULL, target text DEFAULT '' NOT NULL, objective text NOT NULL, reason text NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL, expected_value_json text DEFAULT '{}' NOT NULL,
  confidence real DEFAULT 0 NOT NULL, risk real DEFAULT 0 NOT NULL, effort real DEFAULT 0 NOT NULL, dependencies_json text DEFAULT '[]' NOT NULL,
  reversible integer DEFAULT true NOT NULL, rollback_json text DEFAULT '{}' NOT NULL, approval_policy text DEFAULT 'human-approval-required-v9.27' NOT NULL,
  execution_connector text DEFAULT 'manual' NOT NULL, implementation_json text DEFAULT '{}' NOT NULL,
  cost_json text DEFAULT '{}' NOT NULL, verification_plan_json text DEFAULT '{}' NOT NULL,
  measurement_plan_json text DEFAULT '{}' NOT NULL, idempotency_key text NOT NULL,
  status text DEFAULT 'ready' NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS growth_action_idempotency_idx ON growth_actions (idempotency_key);
CREATE INDEX IF NOT EXISTS growth_action_business_status_idx ON growth_actions (business_id, status);
CREATE INDEX IF NOT EXISTS growth_action_run_idx ON growth_actions (compiler_run_id);
CREATE TABLE IF NOT EXISTS program_growth_action_compilations (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  program_id text NOT NULL, commitment_id text NOT NULL, opportunity_id text NOT NULL, compiler_run_id text NOT NULL,
  action_id text NOT NULL, action_type text NOT NULL, action_contract_hash text NOT NULL, binding_hash text NOT NULL,
  execution_window text NOT NULL, planning_priority_score real DEFAULT 0 NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL, action_snapshot_json text DEFAULT '{}' NOT NULL,
  compiled_by text NOT NULL, compiled_at text NOT NULL, status text DEFAULT 'compiled' NOT NULL,
  boundary text DEFAULT '' NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS program_growth_action_compilation_lock_idx
  ON program_growth_action_compilations (program_id, commitment_id, opportunity_id, action_contract_hash);
CREATE INDEX IF NOT EXISTS program_growth_action_compilation_business_time_idx
  ON program_growth_action_compilations (business_id, compiled_at);
CREATE INDEX IF NOT EXISTS program_growth_action_compilation_action_time_idx
  ON program_growth_action_compilations (action_id, compiled_at);
CREATE TABLE IF NOT EXISTS program_verification_receipts (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  program_id text NOT NULL, commitment_id text NOT NULL, compilation_id text NOT NULL,
  opportunity_id text NOT NULL, compiler_run_id text NOT NULL, workflow_id text NOT NULL,
  execution_attempt_id text DEFAULT '' NOT NULL, action_id text NOT NULL, action_type text NOT NULL,
  action_contract_hash text NOT NULL, binding_hash text NOT NULL, verification_receipt_id text NOT NULL,
  verification_attempt_id text NOT NULL, verification_observation_hash text NOT NULL,
  verified_units integer DEFAULT 1 NOT NULL, evidence_claim_ids_json text DEFAULT '[]' NOT NULL,
  measurement_snapshot_json text DEFAULT '{}' NOT NULL, receipt_hash text NOT NULL, verified_by text NOT NULL,
  verified_at text NOT NULL, boundary text DEFAULT '' NOT NULL, created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS program_verification_receipt_action_idx
  ON program_verification_receipts (program_id, commitment_id, action_id);
CREATE UNIQUE INDEX IF NOT EXISTS program_verification_receipt_hash_idx
  ON program_verification_receipts (receipt_hash);
CREATE INDEX IF NOT EXISTS program_verification_receipt_commitment_time_idx
  ON program_verification_receipts (commitment_id, verified_at);
CREATE INDEX IF NOT EXISTS program_verification_receipt_source_idx
  ON program_verification_receipts (verification_receipt_id, verified_at);
CREATE TABLE IF NOT EXISTS real_client_closed_loop_certifications (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  program_id text DEFAULT '' NOT NULL, status text NOT NULL, strength text NOT NULL,
  trace_hash text NOT NULL, snapshot_json text DEFAULT '{}' NOT NULL, requested_by text DEFAULT '' NOT NULL,
  certified_at text NOT NULL, boundary text DEFAULT '' NOT NULL, created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS real_client_closed_loop_trace_idx
  ON real_client_closed_loop_certifications (trace_hash);
CREATE INDEX IF NOT EXISTS real_client_closed_loop_business_time_idx
  ON real_client_closed_loop_certifications (business_id, certified_at);
CREATE INDEX IF NOT EXISTS real_client_closed_loop_workspace_status_idx
  ON real_client_closed_loop_certifications (workspace_id, status, certified_at);
CREATE TABLE IF NOT EXISTS real_client_activation_sessions (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  program_id text NOT NULL, release_version text NOT NULL, production_certification_run_id text NOT NULL,
  activation_hash text NOT NULL, snapshot_json text DEFAULT '{}' NOT NULL, armed_by text NOT NULL,
  armed_at text NOT NULL, boundary text DEFAULT '' NOT NULL, created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS real_client_activation_hash_idx
  ON real_client_activation_sessions (activation_hash);
CREATE INDEX IF NOT EXISTS real_client_activation_business_time_idx
  ON real_client_activation_sessions (business_id, armed_at);
CREATE INDEX IF NOT EXISTS real_client_activation_workspace_program_idx
  ON real_client_activation_sessions (workspace_id, program_id, armed_at);
CREATE TABLE IF NOT EXISTS ai_strategy_augmentation_runs (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  action_id text NOT NULL, opportunity_id text NOT NULL, role text DEFAULT 'strategist' NOT NULL,
  provider text NOT NULL, model text NOT NULL, prompt_version text NOT NULL,
  evidence_packet_hash text NOT NULL, action_contract_hash text NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL, output_json text DEFAULT '{}' NOT NULL,
  validation_json text DEFAULT '{}' NOT NULL, boundary text DEFAULT '' NOT NULL,
  status text DEFAULT 'completed' NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_strategy_augmentation_business_time_idx
  ON ai_strategy_augmentation_runs (business_id, updated_at);
CREATE INDEX IF NOT EXISTS ai_strategy_augmentation_action_idx
  ON ai_strategy_augmentation_runs (action_id, updated_at);
CREATE UNIQUE INDEX IF NOT EXISTS ai_strategy_augmentation_lock_idx
  ON ai_strategy_augmentation_runs (action_id, evidence_packet_hash, action_contract_hash, provider, model);
CREATE TABLE IF NOT EXISTS scans (
  id text PRIMARY KEY NOT NULL, business_id text NOT NULL, status text NOT NULL,
  evidence_state text NOT NULL, source text NOT NULL, summary text NOT NULL,
  score_states_json text DEFAULT '{}' NOT NULL,
  competitors_json text DEFAULT '[]' NOT NULL,
  evidence_json text DEFAULT '{}' NOT NULL, evidence_hash text DEFAULT '' NOT NULL,
  baseline_scan_id text DEFAULT '' NOT NULL, coverage_percent integer DEFAULT 0 NOT NULL,
  confidence text DEFAULT 'low' NOT NULL, revision integer DEFAULT 1 NOT NULL,
  visibility_score integer NOT NULL,
  website_score integer NOT NULL, local_score integer NOT NULL, authority_score integer NOT NULL,
  provider_cost real DEFAULT 0 NOT NULL, created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS strategies (
  id text PRIMARY KEY NOT NULL, business_id text NOT NULL, status text DEFAULT 'draft' NOT NULL,
  headline text NOT NULL, positioning text NOT NULL, roadmap_json text NOT NULL,
  approved_at text, created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, provider_customer_id text,
  provider_subscription_id text, plan text NOT NULL, status text NOT NULL,
  renewal_at text, updated_at text NOT NULL
);
DELETE FROM subscriptions
  WHERE rowid NOT IN (
    SELECT MAX(rowid) FROM subscriptions GROUP BY workspace_id
  );
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_workspace_idx
  ON subscriptions (workspace_id);
CREATE TABLE IF NOT EXISTS product_licenses (
  id text PRIMARY KEY NOT NULL, workspace_id text, email text NOT NULL,
  product text NOT NULL, status text DEFAULT 'active' NOT NULL,
  provider_session_id text NOT NULL, provider_customer_id text,
  issued_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS product_license_session_idx
  ON product_licenses (provider_session_id);
CREATE INDEX IF NOT EXISTS product_license_email_product_idx
  ON product_licenses (email, product, status);
CREATE TABLE IF NOT EXISTS dossier_shares (
  id text PRIMARY KEY NOT NULL, business_id text NOT NULL, workspace_id text NOT NULL,
  token_hash text NOT NULL, label text DEFAULT 'Client dossier' NOT NULL,
  permission text DEFAULT 'view' NOT NULL, client_name text DEFAULT '' NOT NULL,
  client_email text DEFAULT '' NOT NULL, expires_at text NOT NULL, revoked_at text,
  revoked_by text DEFAULT '' NOT NULL, revocation_note text DEFAULT '' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS dossier_share_token_idx ON dossier_shares (token_hash);
CREATE INDEX IF NOT EXISTS dossier_share_business_time_idx
  ON dossier_shares (business_id, created_at);
CREATE TABLE IF NOT EXISTS dossier_feedback (
  id text PRIMARY KEY NOT NULL, share_id text NOT NULL, workspace_id text NOT NULL,
  business_id text NOT NULL, decision text NOT NULL, reviewer_name text NOT NULL,
  reviewer_email text DEFAULT '' NOT NULL, note text DEFAULT '' NOT NULL,
  identity_state text DEFAULT 'unverified-link-holder' NOT NULL,
  snapshot_hash text NOT NULL, snapshot_json text NOT NULL, created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS dossier_feedback_business_time_idx
  ON dossier_feedback (business_id, created_at);
CREATE INDEX IF NOT EXISTS dossier_feedback_share_time_idx
  ON dossier_feedback (share_id, created_at);
CREATE TABLE IF NOT EXISTS tasks (
  id text PRIMARY KEY NOT NULL, business_id text NOT NULL, title text NOT NULL,
  rationale text NOT NULL, priority text NOT NULL, owner text DEFAULT 'Growth team' NOT NULL,
  status text DEFAULT 'open' NOT NULL, due_at text NOT NULL, created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS website_revisions (
  id text PRIMARY KEY NOT NULL, business_id text NOT NULL, strategy_id text NOT NULL,
  revision integer NOT NULL, status text DEFAULT 'draft' NOT NULL, artifact_key text NOT NULL,
  page_count integer NOT NULL, checks_json text NOT NULL,
  template_id text DEFAULT 'local-service-trust' NOT NULL,
  generator text DEFAULT 'local-template' NOT NULL,
  model text DEFAULT 'Growth OS template engine' NOT NULL,
  brief_json text DEFAULT '{}' NOT NULL, content_json text DEFAULT '{}' NOT NULL,
  asset_manifest_json text DEFAULT '[]' NOT NULL,
  design_tokens_json text DEFAULT '{}' NOT NULL,
  deployed_at text, created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS site_studio_profiles (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  template_id text NOT NULL, language text DEFAULT 'en' NOT NULL,
  brief_json text DEFAULT '{}' NOT NULL, design_tokens_json text DEFAULT '{}' NOT NULL,
  use_ai integer DEFAULT true NOT NULL, facts_confirmed integer DEFAULT false NOT NULL,
  status text DEFAULT 'draft' NOT NULL, updated_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS site_studio_profile_business_idx
  ON site_studio_profiles (business_id);
CREATE INDEX IF NOT EXISTS site_studio_profile_workspace_idx
  ON site_studio_profiles (workspace_id, updated_at);
CREATE TABLE IF NOT EXISTS site_studio_assets (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  kind text NOT NULL, slot text NOT NULL, file_name text NOT NULL,
  content_type text NOT NULL, size_bytes integer NOT NULL, artifact_key text NOT NULL,
  alt_text text DEFAULT '' NOT NULL, status text DEFAULT 'ready' NOT NULL,
  rights_confirmed_by text NOT NULL, rights_confirmed_at text NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS site_studio_asset_business_slot_idx
  ON site_studio_assets (business_id, slot, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS site_studio_asset_artifact_idx
  ON site_studio_assets (artifact_key);
CREATE TABLE IF NOT EXISTS site_studio_menu_items (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  source_asset_id text, category text NOT NULL, name text NOT NULL,
  description text DEFAULT '' NOT NULL, price text DEFAULT '' NOT NULL,
  dietary_json text DEFAULT '[]' NOT NULL, source text DEFAULT 'manual' NOT NULL,
  status text DEFAULT 'draft' NOT NULL, approved_by text DEFAULT '' NOT NULL,
  approved_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS site_studio_menu_business_status_idx
  ON site_studio_menu_items (business_id, status, category);
CREATE TABLE IF NOT EXISTS managed_sites (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  public_slug text NOT NULL, status text DEFAULT 'draft' NOT NULL,
  active_release_id text, custom_domain text DEFAULT '' NOT NULL,
  custom_domain_status text DEFAULT 'not_connected' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS managed_site_business_idx ON managed_sites (business_id);
CREATE UNIQUE INDEX IF NOT EXISTS managed_site_public_slug_idx ON managed_sites (public_slug);
CREATE INDEX IF NOT EXISTS managed_site_workspace_status_idx ON managed_sites (workspace_id, status);
CREATE TABLE IF NOT EXISTS managed_site_releases (
  id text PRIMARY KEY NOT NULL, managed_site_id text NOT NULL,
  workspace_id text NOT NULL, business_id text NOT NULL,
  website_revision_id text NOT NULL, release_number integer NOT NULL,
  status text DEFAULT 'prepared' NOT NULL, checks_json text DEFAULT '[]' NOT NULL,
  approval_note text DEFAULT '' NOT NULL, approved_by text DEFAULT '' NOT NULL,
  approved_at text, activated_at text, rollback_of_release_id text,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS managed_site_release_number_idx
  ON managed_site_releases (managed_site_id, release_number);
CREATE INDEX IF NOT EXISTS managed_site_release_business_time_idx
  ON managed_site_releases (business_id, created_at);
CREATE INDEX IF NOT EXISTS managed_site_release_status_idx
  ON managed_site_releases (managed_site_id, status);
CREATE TABLE IF NOT EXISTS workspaces (
  id text PRIMARY KEY NOT NULL, owner_email text NOT NULL, name text NOT NULL,
  plan text DEFAULT 'trial' NOT NULL, scan_credits integer DEFAULT 20 NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS workspaces_owner_idx ON workspaces (owner_email);
CREATE TABLE IF NOT EXISTS workspace_members (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, email text NOT NULL,
  role text DEFAULT 'member' NOT NULL,
  business_scope_json text DEFAULT '["*"]' NOT NULL,
  status text DEFAULT 'active' NOT NULL, invited_by text DEFAULT '' NOT NULL,
  joined_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS workspace_member_email_idx
  ON workspace_members (workspace_id, email);
CREATE INDEX IF NOT EXISTS workspace_member_lookup_idx
  ON workspace_members (email, status);
CREATE TABLE IF NOT EXISTS workspace_invitations (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, email text NOT NULL,
  role text DEFAULT 'member' NOT NULL,
  business_scope_json text DEFAULT '["*"]' NOT NULL,
  token_hash text NOT NULL, status text DEFAULT 'pending' NOT NULL,
  invited_by text NOT NULL, expires_at text NOT NULL, accepted_at text,
  revoked_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS workspace_invitation_token_idx
  ON workspace_invitations (token_hash);
CREATE INDEX IF NOT EXISTS workspace_invitation_workspace_status_idx
  ON workspace_invitations (workspace_id, status);
CREATE INDEX IF NOT EXISTS workspace_invitation_email_status_idx
  ON workspace_invitations (email, status);
CREATE TABLE IF NOT EXISTS workspace_branding (
  workspace_id text PRIMARY KEY NOT NULL, brand_name text DEFAULT 'Growth OS Studio' NOT NULL,
  accent_color text DEFAULT '#D47751' NOT NULL, logo_url text DEFAULT '' NOT NULL,
  updated_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS public_api_credentials (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, name text NOT NULL,
  mode text DEFAULT 'live' NOT NULL, secret_hash text NOT NULL,
  secret_fingerprint text NOT NULL, token_prefix text NOT NULL,
  token_last_four text NOT NULL, scopes_json text DEFAULT '[]' NOT NULL,
  business_scope_json text DEFAULT '["*"]' NOT NULL,
  status text DEFAULT 'active' NOT NULL,
  rate_limit_per_minute integer DEFAULT 120 NOT NULL,
  monthly_request_quota integer DEFAULT 10000 NOT NULL,
  monthly_cost_quota_units integer DEFAULT 25000 NOT NULL,
  predecessor_credential_id text DEFAULT '' NOT NULL,
  successor_credential_id text DEFAULT '' NOT NULL,
  expires_at text, last_used_at text, rotated_at text, revoked_at text,
  created_by text NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_credential_secret_hash_idx
  ON public_api_credentials (secret_hash);
CREATE INDEX IF NOT EXISTS public_api_credential_workspace_status_idx
  ON public_api_credentials (workspace_id, status, updated_at);
CREATE TABLE IF NOT EXISTS public_api_nonces (
  id text PRIMARY KEY NOT NULL, credential_id text NOT NULL,
  nonce_hash text NOT NULL, request_timestamp text NOT NULL,
  expires_at text NOT NULL, created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_nonce_credential_hash_idx
  ON public_api_nonces (credential_id, nonce_hash);
CREATE INDEX IF NOT EXISTS public_api_nonce_expiry_idx ON public_api_nonces (expires_at);
CREATE TABLE IF NOT EXISTS public_api_idempotency_records (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL,
  credential_id text NOT NULL, idempotency_key text NOT NULL,
  method text NOT NULL, path text NOT NULL, request_hash text NOT NULL,
  state text DEFAULT 'processing' NOT NULL, response_status integer,
  response_headers_json text DEFAULT '{}' NOT NULL,
  response_body text DEFAULT '' NOT NULL, error_code text DEFAULT '' NOT NULL,
  expires_at text NOT NULL, completed_at text,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_idempotency_credential_key_idx
  ON public_api_idempotency_records (credential_id, idempotency_key);
CREATE INDEX IF NOT EXISTS public_api_idempotency_expiry_idx
  ON public_api_idempotency_records (expires_at);
CREATE TABLE IF NOT EXISTS public_api_rate_windows (
  id text PRIMARY KEY NOT NULL, credential_id text NOT NULL,
  window_start text NOT NULL, request_count integer DEFAULT 0 NOT NULL,
  cost_units integer DEFAULT 0 NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_rate_credential_window_idx
  ON public_api_rate_windows (credential_id, window_start);
CREATE TABLE IF NOT EXISTS public_api_usage_monthly (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL,
  credential_id text NOT NULL, period_start text NOT NULL,
  request_count integer DEFAULT 0 NOT NULL,
  cost_units integer DEFAULT 0 NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_usage_credential_period_idx
  ON public_api_usage_monthly (credential_id, period_start);
CREATE INDEX IF NOT EXISTS public_api_usage_workspace_period_idx
  ON public_api_usage_monthly (workspace_id, period_start);
CREATE TABLE IF NOT EXISTS public_api_audit_events (
  id text PRIMARY KEY NOT NULL, request_id text NOT NULL,
  workspace_id text NOT NULL, credential_id text NOT NULL, business_id text,
  actor text NOT NULL, method text NOT NULL, path text NOT NULL,
  required_scope text NOT NULL, outcome text NOT NULL, status_code integer NOT NULL,
  idempotency_key text DEFAULT '' NOT NULL, request_hash text DEFAULT '' NOT NULL,
  ip_hash text DEFAULT '' NOT NULL, user_agent text DEFAULT '' NOT NULL,
  detail text DEFAULT '' NOT NULL, created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_audit_request_idx
  ON public_api_audit_events (request_id);
CREATE INDEX IF NOT EXISTS public_api_audit_workspace_time_idx
  ON public_api_audit_events (workspace_id, created_at);
CREATE INDEX IF NOT EXISTS public_api_audit_credential_time_idx
  ON public_api_audit_events (credential_id, created_at);
CREATE TABLE IF NOT EXISTS webhook_subscriptions (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, name text NOT NULL,
  endpoint_url text NOT NULL, event_types_json text DEFAULT '[]' NOT NULL,
  status text DEFAULT 'active' NOT NULL, signing_version text DEFAULT 'v1' NOT NULL,
  secret_encrypted text NOT NULL, secret_fingerprint text NOT NULL,
  consecutive_failures integer DEFAULT 0 NOT NULL, last_delivery_at text,
  last_delivery_status text DEFAULT 'never' NOT NULL, created_by text NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS webhook_subscription_workspace_status_idx
  ON webhook_subscriptions (workspace_id, status, updated_at);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text,
  subscription_id text NOT NULL, event_id text NOT NULL, event_type text NOT NULL,
  payload_json text NOT NULL, payload_hash text NOT NULL,
  status text DEFAULT 'queued' NOT NULL, attempt_count integer DEFAULT 0 NOT NULL,
  next_attempt_at text, lease_token text DEFAULT '' NOT NULL, lease_expires_at text,
  last_http_status integer,
  last_error text DEFAULT '' NOT NULL, delivered_at text, dead_lettered_at text,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS webhook_delivery_subscription_event_idx
  ON webhook_deliveries (subscription_id, event_id);
CREATE INDEX IF NOT EXISTS webhook_delivery_due_idx
  ON webhook_deliveries (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS webhook_delivery_lease_idx
  ON webhook_deliveries (status, lease_expires_at);
CREATE INDEX IF NOT EXISTS webhook_delivery_workspace_time_idx
  ON webhook_deliveries (workspace_id, created_at);
CREATE TABLE IF NOT EXISTS webhook_delivery_attempts (
  id text PRIMARY KEY NOT NULL, delivery_id text NOT NULL,
  subscription_id text NOT NULL, attempt_number integer NOT NULL,
  status text NOT NULL, http_status integer, duration_ms integer DEFAULT 0 NOT NULL,
  error text DEFAULT '' NOT NULL, attempted_at text NOT NULL, created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS webhook_attempt_delivery_number_idx
  ON webhook_delivery_attempts (delivery_id, attempt_number);
CREATE INDEX IF NOT EXISTS webhook_attempt_subscription_time_idx
  ON webhook_delivery_attempts (subscription_id, attempted_at);
CREATE TABLE IF NOT EXISTS agency_batches (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL,
  operation text NOT NULL, idempotency_key text NOT NULL,
  request_hash text NOT NULL, requested_business_ids_json text DEFAULT '[]' NOT NULL,
  status text DEFAULT 'queued' NOT NULL, item_count integer DEFAULT 0 NOT NULL,
  succeeded_count integer DEFAULT 0 NOT NULL, skipped_count integer DEFAULT 0 NOT NULL,
  failed_count integer DEFAULT 0 NOT NULL, cancelled_count integer DEFAULT 0 NOT NULL,
  requested_by text NOT NULL, note text DEFAULT '' NOT NULL,
  completed_at text, cancelled_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agency_batch_workspace_idempotency_idx
  ON agency_batches (workspace_id, idempotency_key);
CREATE INDEX IF NOT EXISTS agency_batch_workspace_status_time_idx
  ON agency_batches (workspace_id, status, updated_at);
CREATE TABLE IF NOT EXISTS agency_batch_items (
  id text PRIMARY KEY NOT NULL, batch_id text NOT NULL, workspace_id text NOT NULL,
  business_id text NOT NULL, operation text NOT NULL, idempotency_key text NOT NULL,
  status text DEFAULT 'queued' NOT NULL, attempt_count integer DEFAULT 0 NOT NULL,
  max_attempts integer DEFAULT 3 NOT NULL, next_attempt_at text,
  lease_token text DEFAULT '' NOT NULL, lease_expires_at text,
  result_json text DEFAULT '{}' NOT NULL, last_error text DEFAULT '' NOT NULL,
  completed_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agency_batch_item_batch_business_idx
  ON agency_batch_items (batch_id, business_id);
CREATE UNIQUE INDEX IF NOT EXISTS agency_batch_item_idempotency_idx
  ON agency_batch_items (idempotency_key);
CREATE INDEX IF NOT EXISTS agency_batch_item_due_idx
  ON agency_batch_items (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS agency_batch_item_lease_idx
  ON agency_batch_items (status, lease_expires_at);
CREATE INDEX IF NOT EXISTS agency_batch_item_workspace_time_idx
  ON agency_batch_items (workspace_id, updated_at);
CREATE TABLE IF NOT EXISTS agency_attention_states (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL,
  attention_key text NOT NULL, state text DEFAULT 'active' NOT NULL,
  snoozed_until text, note text DEFAULT '' NOT NULL, updated_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agency_attention_workspace_key_idx
  ON agency_attention_states (workspace_id, attention_key);
CREATE INDEX IF NOT EXISTS agency_attention_workspace_state_time_idx
  ON agency_attention_states (workspace_id, state, updated_at);
CREATE INDEX IF NOT EXISTS agency_attention_workspace_snooze_idx
  ON agency_attention_states (workspace_id, snoozed_until);
CREATE TABLE IF NOT EXISTS production_certification_runs (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL,
  release_version text NOT NULL, status text DEFAULT 'running' NOT NULL,
  passive_json text DEFAULT '{}' NOT NULL, active_json text DEFAULT '{}' NOT NULL,
  queue_observed_at text, workflow_observed_at text,
  workflow_instance_id text DEFAULT '' NOT NULL, last_error text DEFAULT '' NOT NULL,
  requested_by text DEFAULT '' NOT NULL, started_at text NOT NULL, completed_at text,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS production_certification_workspace_time_idx
  ON production_certification_runs (workspace_id, started_at);
CREATE INDEX IF NOT EXISTS production_certification_status_time_idx
  ON production_certification_runs (status, updated_at);
CREATE TABLE IF NOT EXISTS business_lifecycle_profiles (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  mode text DEFAULT 'unclassified' NOT NULL, stage text DEFAULT 'new' NOT NULL,
  evidence_boundary text DEFAULT 'public-only' NOT NULL,
  contact_name text DEFAULT '' NOT NULL, contact_email text DEFAULT '' NOT NULL,
  assigned_to text DEFAULT '' NOT NULL, next_action text DEFAULT '' NOT NULL,
  next_action_at text, source text DEFAULT 'operator' NOT NULL,
  converted_at text, converted_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS business_lifecycle_business_idx
  ON business_lifecycle_profiles (business_id);
CREATE INDEX IF NOT EXISTS business_lifecycle_workspace_mode_stage_idx
  ON business_lifecycle_profiles (workspace_id, mode, stage, updated_at);
CREATE TABLE IF NOT EXISTS agency_service_catalog_items (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, code text NOT NULL,
  name text NOT NULL, description text DEFAULT '' NOT NULL,
  status text DEFAULT 'active' NOT NULL, currency text DEFAULT 'EUR' NOT NULL,
  price_type text DEFAULT 'custom' NOT NULL, amount real,
  billing_cadence text DEFAULT 'one-time' NOT NULL,
  deliverables_json text DEFAULT '[]' NOT NULL, eligibility_json text DEFAULT '{}' NOT NULL,
  created_by text DEFAULT '' NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agency_service_catalog_workspace_code_idx
  ON agency_service_catalog_items (workspace_id, code);
CREATE INDEX IF NOT EXISTS agency_service_catalog_workspace_status_idx
  ON agency_service_catalog_items (workspace_id, status, updated_at);
CREATE TABLE IF NOT EXISTS agency_proposals (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  proposal_number text NOT NULL, idempotency_key text NOT NULL, request_hash text NOT NULL,
  status text DEFAULT 'draft' NOT NULL, audience_mode text DEFAULT 'prospect' NOT NULL,
  evidence_boundary text DEFAULT 'prospect-public-only' NOT NULL, title text NOT NULL,
  client_name text DEFAULT '' NOT NULL, client_email text DEFAULT '' NOT NULL,
  currency text DEFAULT 'EUR' NOT NULL, service_lines_json text DEFAULT '[]' NOT NULL,
  opportunity_lines_json text DEFAULT '[]' NOT NULL,
  evidence_snapshot_json text DEFAULT '[]' NOT NULL, pricing_json text DEFAULT '{}' NOT NULL,
  expected_value_json text DEFAULT '{}' NOT NULL, snapshot_hash text NOT NULL,
  terms text DEFAULT '' NOT NULL, valid_until text NOT NULL, share_token_hash text,
  share_expires_at text, sent_at text, accepted_at text, declined_at text,
  withdrawn_at text, created_by text NOT NULL, updated_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agency_proposal_workspace_idempotency_idx
  ON agency_proposals (workspace_id, idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS agency_proposal_workspace_number_idx
  ON agency_proposals (workspace_id, proposal_number);
CREATE UNIQUE INDEX IF NOT EXISTS agency_proposal_share_token_idx
  ON agency_proposals (share_token_hash);
CREATE INDEX IF NOT EXISTS agency_proposal_business_status_time_idx
  ON agency_proposals (business_id, status, updated_at);
CREATE INDEX IF NOT EXISTS agency_proposal_workspace_status_time_idx
  ON agency_proposals (workspace_id, status, updated_at);
CREATE TABLE IF NOT EXISTS agency_proposal_responses (
  id text PRIMARY KEY NOT NULL, proposal_id text NOT NULL, workspace_id text NOT NULL,
  business_id text NOT NULL, decision text NOT NULL, proposal_snapshot_hash text NOT NULL,
  reviewer_name text DEFAULT '' NOT NULL, reviewer_email text DEFAULT '' NOT NULL,
  note text DEFAULT '' NOT NULL, source text DEFAULT 'shared-proposal' NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agency_proposal_response_proposal_idx
  ON agency_proposal_responses (proposal_id);
CREATE INDEX IF NOT EXISTS agency_proposal_response_workspace_time_idx
  ON agency_proposal_responses (workspace_id, created_at);
CREATE TABLE IF NOT EXISTS agency_order_portals (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, name text NOT NULL,
  status text DEFAULT 'draft' NOT NULL, headline text NOT NULL,
  introduction text DEFAULT '' NOT NULL, catalog_item_ids_json text DEFAULT '[]' NOT NULL,
  default_country text DEFAULT 'Lithuania' NOT NULL, share_token_hash text,
  valid_until text NOT NULL, activated_at text, revoked_at text,
  created_by text NOT NULL, updated_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agency_order_portal_share_token_idx
  ON agency_order_portals (share_token_hash);
CREATE INDEX IF NOT EXISTS agency_order_portal_workspace_status_idx
  ON agency_order_portals (workspace_id, status, updated_at);
CREATE TABLE IF NOT EXISTS agency_order_requests (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, portal_id text NOT NULL,
  public_reference text NOT NULL, idempotency_key text NOT NULL, request_hash text NOT NULL,
  status text DEFAULT 'new' NOT NULL, linked_business_id text,
  qualification_run_id text, proposal_id text, contact_name text NOT NULL,
  contact_email text NOT NULL, contact_phone text DEFAULT '' NOT NULL,
  business_name text NOT NULL, category text NOT NULL, city text NOT NULL,
  country text NOT NULL, website text DEFAULT '' NOT NULL, goal text NOT NULL,
  budget_amount real, budget_currency text DEFAULT 'EUR' NOT NULL,
  budget_cadence text DEFAULT 'unknown' NOT NULL,
  autonomy_preference text DEFAULT 'approve-before-changes' NOT NULL,
  selected_service_ids_json text DEFAULT '[]' NOT NULL,
  intake_snapshot_json text NOT NULL, intake_hash text NOT NULL,
  consent_version text NOT NULL, source text DEFAULT 'public-order-portal' NOT NULL,
  submitted_at text NOT NULL, linked_at text, linked_by text DEFAULT '' NOT NULL,
  proposal_at text, closed_at text, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agency_order_request_portal_idempotency_idx
  ON agency_order_requests (portal_id, idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS agency_order_request_reference_idx
  ON agency_order_requests (public_reference);
CREATE INDEX IF NOT EXISTS agency_order_request_workspace_status_idx
  ON agency_order_requests (workspace_id, status, updated_at);
CREATE INDEX IF NOT EXISTS agency_order_request_business_idx
  ON agency_order_requests (linked_business_id, updated_at);
CREATE TABLE IF NOT EXISTS agency_order_qualification_runs (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, order_request_id text NOT NULL,
  business_id text, engine_version text NOT NULL, input_hash text NOT NULL,
  outcome text NOT NULL, service_results_json text DEFAULT '[]' NOT NULL,
  recommended_service_ids_json text DEFAULT '[]' NOT NULL,
  missing_prerequisites_json text DEFAULT '[]' NOT NULL,
  proposal_ready integer DEFAULT false NOT NULL, qualification_hash text NOT NULL,
  boundary text NOT NULL, created_by text DEFAULT 'system' NOT NULL, created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agency_order_qualification_request_input_idx
  ON agency_order_qualification_runs (order_request_id, input_hash);
CREATE INDEX IF NOT EXISTS agency_order_qualification_workspace_outcome_idx
  ON agency_order_qualification_runs (workspace_id, outcome, created_at);

CREATE TABLE IF NOT EXISTS resource_allocation_scenarios (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  strategy_compiler_run_id text DEFAULT '' NOT NULL, scenario_hash text NOT NULL,
  goal text DEFAULT 'balanced' NOT NULL, horizon_days integer DEFAULT 30 NOT NULL,
  budget_amount real, budget_currency text DEFAULT 'EUR' NOT NULL, available_hours real, max_actions integer,
  input_json text DEFAULT '{}' NOT NULL, result_json text DEFAULT '{}' NOT NULL,
  created_by text NOT NULL, created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS resource_allocation_scenario_hash_idx ON resource_allocation_scenarios (workspace_id, business_id, scenario_hash);
CREATE INDEX IF NOT EXISTS resource_allocation_business_time_idx ON resource_allocation_scenarios (business_id, created_at);
CREATE INDEX IF NOT EXISTS resource_allocation_run_time_idx ON resource_allocation_scenarios (strategy_compiler_run_id, created_at);

CREATE TABLE IF NOT EXISTS business_outcome_receipts (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  event_type text NOT NULL, status text DEFAULT 'active' NOT NULL,
  quantity integer DEFAULT 1 NOT NULL, amount real, currency text DEFAULT 'EUR' NOT NULL,
  source_type text NOT NULL, source_system text NOT NULL, provenance text NOT NULL,
  source_event_id_hash text DEFAULT '' NOT NULL, idempotency_hash text NOT NULL,
  journey_hash text DEFAULT '' NOT NULL, subject_hash text DEFAULT '' NOT NULL,
  service text DEFAULT '' NOT NULL, channel text DEFAULT '' NOT NULL,
  related_action_id text DEFAULT '' NOT NULL, related_experiment_id text DEFAULT '' NOT NULL,
  association text DEFAULT 'unattributed' NOT NULL, note text DEFAULT '' NOT NULL,
  metadata_json text DEFAULT '{}' NOT NULL, receipt_hash text NOT NULL,
  occurred_at text NOT NULL, recorded_by text NOT NULL, recorded_at text NOT NULL,
  voided_at text, voided_by text DEFAULT '' NOT NULL, void_reason text DEFAULT '' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS business_outcome_receipt_hash_idx ON business_outcome_receipts (receipt_hash);
CREATE UNIQUE INDEX IF NOT EXISTS business_outcome_idempotency_idx ON business_outcome_receipts (workspace_id, business_id, idempotency_hash);
CREATE INDEX IF NOT EXISTS business_outcome_business_time_idx ON business_outcome_receipts (business_id, occurred_at);
CREATE INDEX IF NOT EXISTS business_outcome_business_type_time_idx ON business_outcome_receipts (business_id, event_type, occurred_at);
CREATE INDEX IF NOT EXISTS business_outcome_action_time_idx ON business_outcome_receipts (related_action_id, occurred_at);
CREATE INDEX IF NOT EXISTS business_outcome_experiment_time_idx ON business_outcome_receipts (related_experiment_id, occurred_at);
CREATE TABLE IF NOT EXISTS business_outcome_receipt_events (
  id text PRIMARY KEY NOT NULL, receipt_id text NOT NULL, workspace_id text NOT NULL,
  business_id text NOT NULL, event text NOT NULL, actor text NOT NULL,
  detail text DEFAULT '' NOT NULL, payload_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS business_outcome_receipt_event_receipt_time_idx ON business_outcome_receipt_events (receipt_id, created_at);
CREATE INDEX IF NOT EXISTS business_outcome_receipt_event_business_time_idx ON business_outcome_receipt_events (business_id, created_at);
CREATE TABLE IF NOT EXISTS site_observations (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, run_id text NOT NULL, source text NOT NULL, requested_url text NOT NULL, final_url text NOT NULL, captured_at text NOT NULL, coverage_ratio real DEFAULT 0 NOT NULL, page_count integer DEFAULT 0 NOT NULL, observation_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS rc34_site_obs_business_time_idx ON site_observations (business_id, captured_at);
CREATE TABLE IF NOT EXISTS audit_findings (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, observation_id text NOT NULL, run_id text NOT NULL, check_id text NOT NULL, state text NOT NULL, severity text NOT NULL, affected_count integer DEFAULT 0 NOT NULL, evidence_refs_json text DEFAULT '[]' NOT NULL, finding_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS rc34_audit_business_check_idx ON audit_findings (business_id, check_id, created_at);
CREATE TABLE IF NOT EXISTS keyword_clusters (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, run_id text NOT NULL, cluster_id text NOT NULL, head_term text NOT NULL, modifier_classes_json text DEFAULT '[]' NOT NULL, signals_json text DEFAULT '{}' NOT NULL, measurement_boundary_json text DEFAULT '{}' NOT NULL, cluster_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS rc34_cluster_identity_idx ON keyword_clusters (business_id, run_id, cluster_id);
CREATE TABLE IF NOT EXISTS cluster_coverage (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, run_id text NOT NULL, cluster_id text NOT NULL, entity_id text NOT NULL, entity_type text NOT NULL, coverage_score integer DEFAULT 0 NOT NULL, matched_url text DEFAULT '' NOT NULL, evidence_refs_json text DEFAULT '[]' NOT NULL, created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS rc34_cluster_coverage_idx ON cluster_coverage (business_id, run_id, cluster_id);
CREATE TABLE IF NOT EXISTS competitor_profiles (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, run_id text NOT NULL, competitor_id text NOT NULL, audit_score real, profile_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS rc34_comp_profile_idx ON competitor_profiles (business_id, run_id);
CREATE TABLE IF NOT EXISTS architecture_proposals (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, run_id text NOT NULL, proposal_id text NOT NULL, status text NOT NULL, reason text DEFAULT '' NOT NULL, proposal_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS rc34_arch_proposal_idx ON architecture_proposals (business_id, run_id, status);
CREATE TABLE IF NOT EXISTS link_edges (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, run_id text NOT NULL, edge_key text NOT NULL, implementation_state text DEFAULT 'proposed' NOT NULL, edge_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS rc34_link_edge_idx ON link_edges (business_id, run_id, edge_key);
CREATE TABLE IF NOT EXISTS authority_candidates (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, run_id text NOT NULL, candidate_id text NOT NULL, authority_opportunity real DEFAULT 0 NOT NULL, candidate_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS rc34_authority_idx ON authority_candidates (business_id, run_id, authority_opportunity);
CREATE TABLE IF NOT EXISTS opportunities (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, run_id text NOT NULL, opportunity_id text NOT NULL, type text NOT NULL, score real NOT NULL, priority text NOT NULL, components_json text DEFAULT '{}' NOT NULL, evidence_refs_json text DEFAULT '[]' NOT NULL, precision_json text DEFAULT '[]' NOT NULL, opportunity_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS rc34_opportunity_rank_idx ON opportunities (business_id, run_id, score);
CREATE TABLE IF NOT EXISTS program_items (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, run_id text NOT NULL, week integer NOT NULL, opportunity_id text NOT NULL, depends_on_json text DEFAULT '[]' NOT NULL, acceptance_criteria text DEFAULT '' NOT NULL, item_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS rc34_program_week_idx ON program_items (business_id, run_id, week);
CREATE TABLE IF NOT EXISTS implementation_packages (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, run_id text NOT NULL, package_hash text NOT NULL, package_text text NOT NULL, appendix_json text DEFAULT '{}' NOT NULL, created_at text NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS rc34_impl_package_hash_idx ON implementation_packages (business_id, package_hash);
CREATE TABLE IF NOT EXISTS rc34_verification_receipts (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, baseline_run_id text NOT NULL, verify_run_id text NOT NULL, receipt_json text DEFAULT '{}' NOT NULL, receipt_hash text NOT NULL, created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS rc34_verification_idx ON rc34_verification_receipts (business_id, verify_run_id);
CREATE TABLE IF NOT EXISTS provider_syncs (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, provider text NOT NULL, fields_json text DEFAULT '[]' NOT NULL, request_cost real DEFAULT 0 NOT NULL, quota_state_json text DEFAULT '{}' NOT NULL, fetched_at text NOT NULL, sync_json text DEFAULT '{}' NOT NULL);
CREATE INDEX IF NOT EXISTS rc34_provider_sync_idx ON provider_syncs (business_id, provider, fetched_at);

CREATE TABLE IF NOT EXISTS voice_profiles (
  id text PRIMARY KEY NOT NULL, profile_key text NOT NULL, workspace_id text NOT NULL,
  business_id text, scope text NOT NULL, language text NOT NULL, version integer NOT NULL,
  profile_json text DEFAULT '{}' NOT NULL, source_artifact_ids_json text DEFAULT '[]' NOT NULL,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS voice_profile_key_version_idx ON voice_profiles (workspace_id, profile_key, version);
CREATE INDEX IF NOT EXISTS voice_profile_workspace_business_idx ON voice_profiles (workspace_id, business_id, scope, updated_at);
CREATE INDEX IF NOT EXISTS voice_profile_workspace_language_idx ON voice_profiles (workspace_id, scope, language, updated_at);
CREATE TABLE IF NOT EXISTS content_intelligence_artifacts (
  id text PRIMARY KEY NOT NULL, artifact_key text NOT NULL, workspace_id text NOT NULL,
  business_id text NOT NULL, artifact_type text NOT NULL, source_entity_type text NOT NULL,
  source_entity_id text, revision integer NOT NULL, status text NOT NULL, brief_id text NOT NULL,
  brief_json text DEFAULT '{}' NOT NULL, title text DEFAULT '' NOT NULL, subject text,
  body_text text DEFAULT '' NOT NULL, body_html text, evidence_ids_json text DEFAULT '[]' NOT NULL,
  opportunity_ids_json text DEFAULT '[]' NOT NULL, action_ids_json text DEFAULT '[]' NOT NULL,
  claim_reference_ids_json text DEFAULT '[]' NOT NULL, protected_span_ids_json text DEFAULT '[]' NOT NULL,
  voice_profile_id text, quality_report_id text, generator_model text NOT NULL, validator_model text,
  created_at text NOT NULL, updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS content_intelligence_artifact_revision_idx ON content_intelligence_artifacts (workspace_id, artifact_key, revision);
CREATE INDEX IF NOT EXISTS content_intelligence_artifact_business_type_idx ON content_intelligence_artifacts (workspace_id, business_id, artifact_type, updated_at);
CREATE INDEX IF NOT EXISTS content_intelligence_artifact_status_idx ON content_intelligence_artifacts (workspace_id, business_id, status, updated_at);
CREATE TABLE IF NOT EXISTS content_claim_references (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  artifact_id text NOT NULL, claim_class text NOT NULL, claim_text text NOT NULL,
  evidence_ids_json text DEFAULT '[]' NOT NULL, canonical_claim_ids_json text DEFAULT '[]' NOT NULL,
  status text NOT NULL, confidence real, resolution text NOT NULL, created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS content_claim_artifact_idx ON content_claim_references (workspace_id, business_id, artifact_id, created_at);
CREATE INDEX IF NOT EXISTS content_claim_status_idx ON content_claim_references (workspace_id, business_id, status, created_at);
CREATE TABLE IF NOT EXISTS content_quality_runs (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  artifact_id text NOT NULL, evaluator_version text NOT NULL, state text NOT NULL,
  specificity_score real NOT NULL, voice_match_score real, evidence_coverage real,
  unsupported_claim_count integer DEFAULT 0 NOT NULL, protected_span_violation_count integer DEFAULT 0 NOT NULL,
  generic_sentence_count integer DEFAULT 0 NOT NULL, repetition_finding_count integer DEFAULT 0 NOT NULL,
  manipulation_risk_finding_count integer DEFAULT 0 NOT NULL, report_json text DEFAULT '{}' NOT NULL,
  evaluated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS content_quality_artifact_idx ON content_quality_runs (workspace_id, business_id, artifact_id, evaluated_at);
CREATE INDEX IF NOT EXISTS content_quality_state_idx ON content_quality_runs (workspace_id, business_id, state, evaluated_at);
CREATE TABLE IF NOT EXISTS content_performance_observations (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
  artifact_id text NOT NULL, outcome_type text NOT NULL, value_numeric real, value_text text,
  measured integer DEFAULT 0 NOT NULL, evidence_ids_json text DEFAULT '[]' NOT NULL,
  source_kind text DEFAULT 'system' NOT NULL, source_ref text, unit text, window_start text, window_end text,
  experiment_id text, verification_receipt_id text, verified integer DEFAULT 0 NOT NULL, observed_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS content_performance_artifact_idx ON content_performance_observations (workspace_id, business_id, artifact_id, observed_at);
CREATE INDEX IF NOT EXISTS content_performance_outcome_idx ON content_performance_observations (workspace_id, business_id, outcome_type, observed_at);
CREATE INDEX IF NOT EXISTS content_performance_experiment_idx ON content_performance_observations (workspace_id, business_id, experiment_id, observed_at);
CREATE INDEX IF NOT EXISTS content_performance_source_idx ON content_performance_observations (workspace_id, business_id, source_kind, observed_at);
CREATE TABLE IF NOT EXISTS content_learning_records (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, artifact_id text NOT NULL,
  experiment_id text, subject_kind text NOT NULL, subject_key text NOT NULL, outcome text NOT NULL, mode text NOT NULL,
  confidence real, evidence_ids_json text DEFAULT '[]' NOT NULL, detail_json text DEFAULT '{}' NOT NULL,
  idempotency_key text NOT NULL, boundary text NOT NULL, recorded_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS content_learning_idempotency_idx ON content_learning_records (workspace_id, idempotency_key);
CREATE INDEX IF NOT EXISTS content_learning_artifact_idx ON content_learning_records (workspace_id, business_id, artifact_id, recorded_at);
CREATE INDEX IF NOT EXISTS content_learning_subject_idx ON content_learning_records (workspace_id, business_id, subject_kind, subject_key, recorded_at);
CREATE TABLE IF NOT EXISTS content_experiment_links (
  id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL, experiment_id text NOT NULL,
  control_artifact_id text NOT NULL, variant_artifact_id text NOT NULL, artifact_type text NOT NULL, primary_metric text NOT NULL,
  measurement_contract_json text DEFAULT '{}' NOT NULL, status text DEFAULT 'prepared' NOT NULL, created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS content_experiment_id_idx ON content_experiment_links (workspace_id, experiment_id);
CREATE INDEX IF NOT EXISTS content_experiment_business_idx ON content_experiment_links (workspace_id, business_id, artifact_type, created_at);

CREATE TABLE IF NOT EXISTS delivery_project_events (
	id text PRIMARY KEY NOT NULL,
	workspace_id text NOT NULL,
	project_key text NOT NULL,
	command_id text NOT NULL,
	command_hash text NOT NULL,
	revision integer NOT NULL,
	event_type text NOT NULL,
	payload_json text NOT NULL,
	actor text NOT NULL,
	created_at text NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS delivery_event_command_idx ON delivery_project_events (workspace_id,project_key,command_id);
CREATE INDEX IF NOT EXISTS delivery_event_project_idx ON delivery_project_events (workspace_id,project_key,revision);
CREATE TABLE IF NOT EXISTS delivery_project_grants (
	id text PRIMARY KEY NOT NULL,
	workspace_id text NOT NULL,
	project_key text NOT NULL,
	member_email text NOT NULL,
	capabilities_json text DEFAULT '[]' NOT NULL,
	expires_at text,
	updated_by text NOT NULL,
	updated_at text NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS delivery_grant_member_idx ON delivery_project_grants (workspace_id,project_key,member_email);
CREATE INDEX IF NOT EXISTS delivery_grant_workspace_member_idx ON delivery_project_grants (workspace_id,member_email);
CREATE TABLE IF NOT EXISTS delivery_projects (
	id text PRIMARY KEY NOT NULL,
	workspace_id text NOT NULL,
	project_key text NOT NULL,
	revision integer DEFAULT 0 NOT NULL,
	settings_json text DEFAULT '{}' NOT NULL,
	portal_version integer DEFAULT 1 NOT NULL,
	portal_revoked integer DEFAULT false NOT NULL,
	last_command_id text DEFAULT '' NOT NULL,
	created_at text NOT NULL,
	updated_at text NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS delivery_project_workspace_key_idx ON delivery_projects (workspace_id,project_key);
CREATE TABLE IF NOT EXISTS engagement_blueprints (
	id text PRIMARY KEY NOT NULL,
	workspace_id text NOT NULL,
	intake_id text NOT NULL,
	business_type text NOT NULL,
	type_confirmed integer DEFAULT 0 NOT NULL,
	version integer NOT NULL,
	revision integer DEFAULT 1 NOT NULL,
	config_json text NOT NULL,
	status text DEFAULT 'draft' NOT NULL,
	regulated_confirmation_json text,
	created_by text NOT NULL,
	created_at text NOT NULL,
	updated_by text NOT NULL,
	updated_at text NOT NULL,
	approved_by text,
	approved_at text,
	exported_at text,
	export_hash text
);

CREATE UNIQUE INDEX IF NOT EXISTS engagement_blueprint_version_idx ON engagement_blueprints (workspace_id,intake_id,version);
CREATE INDEX IF NOT EXISTS engagement_blueprint_status_idx ON engagement_blueprints (workspace_id,intake_id,status);
CREATE TABLE IF NOT EXISTS market_observations (
	id text PRIMARY KEY NOT NULL,
	workspace_id text NOT NULL,
	scope text NOT NULL,
	business_id text,
	request_hash text NOT NULL,
	provider text NOT NULL,
	endpoint text NOT NULL,
	capability text NOT NULL,
	adapter_version text NOT NULL,
	subject_kind text NOT NULL,
	subject_key text NOT NULL,
	location_code text NOT NULL DEFAULT '',
	language text NOT NULL DEFAULT '',
	device text NOT NULL DEFAULT '',
	request_json text NOT NULL,
	status text NOT NULL,
	item_count integer NOT NULL DEFAULT 0,
	cost_usd real NOT NULL DEFAULT 0,
	task_id text NOT NULL DEFAULT '',
	rows_json text NOT NULL DEFAULT '[]',
	raw_key text,
	raw_sha256 text,
	source text NOT NULL,
	captured_at text NOT NULL,
	fresh_until text NOT NULL,
	created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS market_observation_request_idx ON market_observations (workspace_id,request_hash,captured_at);
CREATE INDEX IF NOT EXISTS market_observation_subject_idx ON market_observations (workspace_id,subject_kind,subject_key,captured_at);
CREATE INDEX IF NOT EXISTS market_observation_market_idx ON market_observations (workspace_id,location_code,language,capability,captured_at);
CREATE INDEX IF NOT EXISTS market_observation_business_idx ON market_observations (workspace_id,business_id,captured_at);
CREATE UNIQUE INDEX IF NOT EXISTS market_observation_source_idx ON market_observations (workspace_id,source,request_hash);
CREATE TABLE IF NOT EXISTS observation_uses (
	id text PRIMARY KEY NOT NULL,
	workspace_id text NOT NULL,
	business_id text,
	run_id text NOT NULL,
	observation_id text NOT NULL,
	provider text NOT NULL,
	capability text NOT NULL,
	mode text NOT NULL,
	cost_usd real NOT NULL DEFAULT 0,
	used_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS observation_use_run_idx ON observation_uses (workspace_id,run_id);
CREATE INDEX IF NOT EXISTS observation_use_spend_idx ON observation_uses (workspace_id,provider,used_at);
CREATE UNIQUE INDEX IF NOT EXISTS observation_use_once_idx ON observation_uses (run_id,observation_id);
CREATE TABLE IF NOT EXISTS business_cases (
	id text PRIMARY KEY NOT NULL,
	workspace_id text NOT NULL,
	business_id text NOT NULL,
	direction text NOT NULL DEFAULT '',
	runtime text NOT NULL DEFAULT 'node',
	selection_json text NOT NULL DEFAULT '{"explicit":[],"existing":[]}',
	assessment_artifact_id text NOT NULL DEFAULT '',
	assessment_evidence_hash text NOT NULL DEFAULT '',
	assessment_identity_ref text NOT NULL DEFAULT '',
	proposal_artifact_id text NOT NULL DEFAULT '',
	proposal_evidence_hash text NOT NULL DEFAULT '',
	proposal_identity_ref text NOT NULL DEFAULT '',
	proposal_selection_hash text NOT NULL DEFAULT '',
	revision integer NOT NULL DEFAULT 1,
	created_by text NOT NULL,
	created_at text NOT NULL,
	updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS business_case_business_idx ON business_cases (workspace_id,business_id);
CREATE INDEX IF NOT EXISTS business_case_updated_idx ON business_cases (workspace_id,updated_at);
CREATE TABLE IF NOT EXISTS business_case_events (
	id text PRIMARY KEY NOT NULL,
	workspace_id text NOT NULL,
	case_id text NOT NULL,
	revision integer NOT NULL,
	command text NOT NULL,
	actor text NOT NULL,
	attribution text NOT NULL DEFAULT 'worker',
	payload_hash text NOT NULL,
	payload_json text NOT NULL DEFAULT '{}',
	created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS business_case_event_revision_idx ON business_case_events (case_id,revision);
CREATE INDEX IF NOT EXISTS business_case_event_workspace_idx ON business_case_events (workspace_id,created_at);

CREATE TABLE IF NOT EXISTS public_rate_limits (bucket_key text NOT NULL, window_start text NOT NULL, hits integer NOT NULL DEFAULT 0, expires_at text NOT NULL, PRIMARY KEY (bucket_key,window_start));
CREATE INDEX IF NOT EXISTS public_rate_limit_expiry_idx ON public_rate_limits (expires_at);
CREATE TABLE IF NOT EXISTS activity_event_seals (seq integer PRIMARY KEY NOT NULL, event_count integer NOT NULL, first_created_at text NOT NULL, last_created_at text NOT NULL, events_hash text NOT NULL, previous_hash text NOT NULL, seal_hash text NOT NULL, sealed_at text NOT NULL);
CREATE TABLE IF NOT EXISTS activity_event_chain (event_id text PRIMARY KEY NOT NULL, seal_seq integer NOT NULL);
CREATE INDEX IF NOT EXISTS activity_event_chain_seal_idx ON activity_event_chain (seal_seq);
CREATE INDEX IF NOT EXISTS activity_event_created_idx ON activity_events (created_at,id);
CREATE TABLE IF NOT EXISTS engine_command_approvals (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text, project_id text, scope_key text NOT NULL, command_id text NOT NULL, command_version text NOT NULL, input_digest text NOT NULL, risk text NOT NULL, permissions_json text NOT NULL DEFAULT '[]', status text NOT NULL DEFAULT 'pending', requested_by text NOT NULL, decided_by text NOT NULL DEFAULT '', decision_note text NOT NULL DEFAULT '', expires_at text NOT NULL, decided_at text, created_at text NOT NULL, CHECK (status IN ('pending', 'approved', 'rejected')));
CREATE INDEX IF NOT EXISTS engine_approval_binding_idx ON engine_command_approvals (workspace_id,scope_key,command_id,command_version,input_digest,status);
CREATE INDEX IF NOT EXISTS engine_approval_workspace_idx ON engine_command_approvals (workspace_id,created_at);
CREATE TABLE IF NOT EXISTS engine_budgets (workspace_id text PRIMARY KEY NOT NULL, per_run_usd_micros integer NOT NULL, period_total_usd_micros integer NOT NULL, updated_by text NOT NULL DEFAULT '', updated_at text NOT NULL, CHECK (per_run_usd_micros >= 0 AND period_total_usd_micros >= 0));
CREATE TABLE IF NOT EXISTS engine_budget_reservations (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text, scope_key text NOT NULL, reservation_key text NOT NULL, command_id text NOT NULL, cost_usd_micros integer NOT NULL, period_start text NOT NULL, status text NOT NULL DEFAULT 'reserved', created_by text NOT NULL, created_at text NOT NULL, CHECK (status IN ('reserved', 'settled', 'released')), CHECK (cost_usd_micros >= 0));
CREATE UNIQUE INDEX IF NOT EXISTS engine_budget_reservation_key_idx ON engine_budget_reservations (workspace_id,reservation_key);
CREATE INDEX IF NOT EXISTS engine_budget_reservation_period_idx ON engine_budget_reservations (workspace_id,period_start,status);
CREATE TABLE IF NOT EXISTS engine_runs (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text, project_id text, scope_key text NOT NULL, idempotency_key text NOT NULL, plan_id text NOT NULL, plan_digest text NOT NULL, task_digest text NOT NULL, plan_json text NOT NULL, state text NOT NULL DEFAULT 'queued', results_json text NOT NULL DEFAULT '[]', requested_by text NOT NULL, lease_token text NOT NULL DEFAULT '', created_at text NOT NULL, updated_at text NOT NULL, started_at text, completed_at text, cancelled_at text, CHECK (state IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')));
CREATE UNIQUE INDEX IF NOT EXISTS engine_run_idempotency_idx ON engine_runs (workspace_id,idempotency_key);
CREATE INDEX IF NOT EXISTS engine_run_scope_time_idx ON engine_runs (workspace_id,scope_key,updated_at);
CREATE TABLE IF NOT EXISTS engine_artifacts (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text, project_id text, scope_key text NOT NULL, kind text NOT NULL, media_type text NOT NULL, sha256 text NOT NULL, size_bytes integer NOT NULL, content text NOT NULL, created_by text NOT NULL, created_at text NOT NULL);
CREATE INDEX IF NOT EXISTS engine_artifact_scope_idx ON engine_artifacts (workspace_id,scope_key,created_at);
CREATE TABLE IF NOT EXISTS lead_finder_runs (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, source text NOT NULL, type_id text NOT NULL DEFAULT '', query_json text NOT NULL DEFAULT '{}', query_text text NOT NULL DEFAULT '', endpoint text NOT NULL DEFAULT '', status text NOT NULL, detail text NOT NULL DEFAULT '', result_count integer NOT NULL DEFAULT 0, new_count integer NOT NULL DEFAULT 0, truncated integer NOT NULL DEFAULT 0, response_sha256 text NOT NULL DEFAULT '', source_timestamp text NOT NULL DEFAULT '', license text NOT NULL DEFAULT '', attribution text NOT NULL DEFAULT '', requested_by text NOT NULL, created_at text NOT NULL, finished_at text NOT NULL, CHECK (source IN ('openstreetmap', 'owner-list')), CHECK (status IN ('succeeded', 'failed')));
CREATE INDEX IF NOT EXISTS lead_finder_run_workspace_idx ON lead_finder_runs (workspace_id,created_at);
CREATE TABLE IF NOT EXISTS lead_finder_leads (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, source text NOT NULL, source_key text NOT NULL, first_run_id text NOT NULL, last_run_id text NOT NULL, type_id text NOT NULL DEFAULT '', name text NOT NULL, category text NOT NULL DEFAULT '', address text NOT NULL DEFAULT '', city text NOT NULL DEFAULT '', postcode text NOT NULL DEFAULT '', country text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '', website text NOT NULL DEFAULT '', links_json text NOT NULL DEFAULT '[]', opening_hours text NOT NULL DEFAULT '', lat real, lon real, source_url text NOT NULL DEFAULT '', license text NOT NULL DEFAULT '', attribution text NOT NULL DEFAULT '', observed_at text NOT NULL, tags_json text NOT NULL DEFAULT '{}', search_text text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'new', business_id text, duplicate_business_id text, duplicate_reason text NOT NULL DEFAULT '', site_state text NOT NULL DEFAULT 'not-checked', site_json text NOT NULL DEFAULT '{}', site_checked_at text, decided_by text NOT NULL DEFAULT '', decided_at text, created_at text NOT NULL, updated_at text NOT NULL, CHECK (source IN ('openstreetmap', 'owner-list')), CHECK (status IN ('new', 'shortlisted', 'rejected', 'promoted')), CHECK (status <> 'promoted' OR business_id IS NOT NULL), CHECK (site_state IN ('not-checked', 'observed-working', 'observed-error', 'observed-unreachable', 'robots-disallowed', 'no-website', 'skipped')));
CREATE UNIQUE INDEX IF NOT EXISTS lead_finder_lead_source_idx ON lead_finder_leads (workspace_id,source_key);
CREATE INDEX IF NOT EXISTS lead_finder_lead_status_idx ON lead_finder_leads (workspace_id,status,updated_at);
CREATE INDEX IF NOT EXISTS lead_finder_lead_run_idx ON lead_finder_leads (workspace_id,last_run_id);
CREATE TABLE IF NOT EXISTS lead_finder_site_checks (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, lead_id text NOT NULL, requested_url text NOT NULL, final_url text NOT NULL DEFAULT '', robots_status integer, robots_rule text NOT NULL DEFAULT '', page_status integer, state text NOT NULL, detail text NOT NULL DEFAULT '', facts_json text NOT NULL DEFAULT '{}', content_sha256 text NOT NULL DEFAULT '', checked_by text NOT NULL, checked_at text NOT NULL);
CREATE INDEX IF NOT EXISTS lead_finder_site_check_time_idx ON lead_finder_site_checks (workspace_id,checked_at);
CREATE INDEX IF NOT EXISTS lead_finder_site_check_lead_idx ON lead_finder_site_checks (workspace_id,lead_id,checked_at);
CREATE TABLE IF NOT EXISTS voice_desk_profiles (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, name text NOT NULL, vertical text NOT NULL, timezone text NOT NULL DEFAULT 'Europe/Vilnius', hours_json text NOT NULL DEFAULT '{}', max_party integer NOT NULL DEFAULT 0, vocabulary_json text NOT NULL DEFAULT '[]', updated_by text NOT NULL, created_at text NOT NULL, updated_at text NOT NULL, CHECK (vertical IN ('restaurant', 'beauty', 'trades', 'automotive', 'professional', 'other')), CHECK (max_party >= 0 AND max_party <= 500));
CREATE INDEX IF NOT EXISTS voice_desk_profile_workspace_idx ON voice_desk_profiles (workspace_id,updated_at);
CREATE TABLE IF NOT EXISTS voice_desk_cases (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, profile_id text NOT NULL, source text NOT NULL, language text NOT NULL DEFAULT '', transcript text NOT NULL, transcript_sha256 text NOT NULL, audio_sha256 text NOT NULL DEFAULT '', audio_bytes integer NOT NULL DEFAULT 0, audio_type text NOT NULL DEFAULT '', stt_route_id text NOT NULL DEFAULT '', stt_provider text NOT NULL DEFAULT '', stt_model text NOT NULL DEFAULT '', reading_json text NOT NULL, ai_state text NOT NULL DEFAULT 'not-requested', ai_json text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'new', status_note text NOT NULL DEFAULT '', called_back_at text, created_by text NOT NULL, created_at text NOT NULL, updated_at text NOT NULL, CHECK (source IN ('recording', 'upload', 'typed')), CHECK (ai_state IN ('not-requested', 'used', 'unavailable', 'failed')), CHECK (status IN ('new', 'called-back', 'closed')));
CREATE INDEX IF NOT EXISTS voice_desk_case_workspace_idx ON voice_desk_cases (workspace_id,created_at);
CREATE INDEX IF NOT EXISTS voice_desk_case_status_idx ON voice_desk_cases (workspace_id,status,created_at);
CREATE TABLE IF NOT EXISTS voice_desk_reviews (id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, case_id text NOT NULL, field text NOT NULL, extracted text NOT NULL DEFAULT '', verdict text NOT NULL, corrected text NOT NULL DEFAULT '', critical integer NOT NULL DEFAULT 1, reviewed_by text NOT NULL, created_at text NOT NULL, CHECK (verdict IN ('correct', 'wrong', 'missed')));
CREATE INDEX IF NOT EXISTS voice_desk_review_case_idx ON voice_desk_reviews (workspace_id,case_id,created_at);

`
  .replace(/\s+/g, " ")
  .trim();

export function splitRuntimeSchemaStatements():string[]{return RUNTIME_SCHEMA_DDL.split(";").map(statement=>statement.trim()).filter(Boolean);}
export const RUNTIME_SCHEMA_STATEMENTS=splitRuntimeSchemaStatements();

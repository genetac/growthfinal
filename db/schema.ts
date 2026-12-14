import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

const createdAt = () =>
  text("created_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString());

export const researchCommitChecks = sqliteTable('research_commit_checks', {
  id: text('id').primaryKey(),
  allowed: integer('allowed').notNull(),
});

export const workspaces = sqliteTable(
  "workspaces",
  {
    id: text("id").primaryKey(),
    ownerEmail: text("owner_email").notNull(),
    name: text("name").notNull(),
    plan: text("plan").notNull().default("trial"),
    scanCredits: integer("scan_credits").notNull().default(20),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("workspaces_owner_idx").on(table.ownerEmail)],
);

export const workspaceMembers = sqliteTable(
  "workspace_members",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    email: text("email").notNull(),
    role: text("role").notNull().default("member"),
    businessScopeJson: text("business_scope_json").notNull().default('["*"]'),
    status: text("status").notNull().default("active"),
    invitedBy: text("invited_by").notNull().default(""),
    joinedAt: text("joined_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("workspace_member_email_idx").on(
      table.workspaceId,
      table.email,
    ),
    index("workspace_member_lookup_idx").on(table.email, table.status),
  ],
);

export const workspaceInvitations = sqliteTable(
  "workspace_invitations",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    email: text("email").notNull(),
    role: text("role").notNull().default("member"),
    businessScopeJson: text("business_scope_json").notNull().default('["*"]'),
    tokenHash: text("token_hash").notNull(),
    status: text("status").notNull().default("pending"),
    invitedBy: text("invited_by").notNull(),
    expiresAt: text("expires_at").notNull(),
    acceptedAt: text("accepted_at"),
    revokedAt: text("revoked_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("workspace_invitation_token_idx").on(table.tokenHash),
    index("workspace_invitation_workspace_status_idx").on(
      table.workspaceId,
      table.status,
    ),
    index("workspace_invitation_email_status_idx").on(
      table.email,
      table.status,
    ),
  ],
);

export const workspaceBranding = sqliteTable("workspace_branding", {
  workspaceId: text("workspace_id").primaryKey(),
  brandName: text("brand_name").notNull().default("Growth OS Studio"),
  accentColor: text("accent_color").notNull().default("#D47751"),
  logoUrl: text("logo_url").notNull().default(""),
  updatedAt: text("updated_at").notNull(),
});

export const workspaceOperatorState = sqliteTable("workspace_operator_state", {
  workspaceId: text("workspace_id").primaryKey(),
  activeBusinessId: text("active_business_id").notNull().default(""),
  lastMobileTab: text("last_mobile_tab").notNull().default("today"),
  updatedBy: text("updated_by").notNull().default(""),
  updatedAt: text("updated_at").notNull(),
});

export const businesses = sqliteTable(
  "businesses",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    city: text("city").notNull(),
    country: text("country").notNull(),
    website: text("website").notNull().default(""),
    phone: text("phone").notNull().default(""),
    address: text("address").notNull().default(""),
    discoveryJson: text("discovery_json").notNull().default("{}"),
    identityKey: text("identity_key").notNull().default(""),
    primaryGoal: text("primary_goal").notNull(),
    status: text("status").notNull().default("ready"),
    isDemo: integer("is_demo", { mode: "boolean" }).notNull().default(false),
    visibilityScore: integer("visibility_score").notNull().default(0),
    websiteScore: integer("website_score").notNull().default(0),
    localScore: integer("local_score").notNull().default(0),
    authorityScore: integer("authority_score").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("business_workspace_name_idx").on(
      table.workspaceId,
      table.name,
      table.city,
    ),
    uniqueIndex("business_workspace_identity_idx").on(table.workspaceId, table.identityKey).where(sql`${table.identityKey} != ''`),
  ],
);

export const evidenceClaims = sqliteTable(
  "evidence_claims",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    scanId: text("scan_id").notNull().default(""),
    field: text("field").notNull(),
    valueJson: text("value_json").notNull(),
    valueText: text("value_text").notNull().default(""),
    provenance: text("provenance").notNull(),
    qualityState: text("quality_state").notNull(),
    provider: text("provider").notNull(),
    sourceUrl: text("source_url").notNull().default(""),
    observedAt: text("observed_at").notNull(),
    confidence: real("confidence").notNull(),
    confidenceComponentsJson: text("confidence_components_json").notNull().default("{}"),
    evidenceIdsJson: text("evidence_ids_json").notNull().default("[]"),
    scopeJson: text("scope_json").notNull().default("{}"),
    payloadHash: text("payload_hash").notNull(),
    note: text("note").notNull().default(""),
    supersededBy: text("superseded_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("evidence_claim_business_field_time_idx").on(table.businessId, table.field, table.observedAt),
    index("evidence_claim_scan_idx").on(table.scanId),
    index("evidence_claim_provider_idx").on(table.provider, table.observedAt),
    uniqueIndex("evidence_claim_scan_payload_idx").on(table.scanId, table.field, table.provider, table.payloadHash),
  ],
);

export const businessEconomicsProfiles = sqliteTable(
  "business_economics_profiles",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    currency: text("currency").notNull().default("EUR"),
    profileJson: text("profile_json").notNull().default("{}"),
    provenance: text("provenance").notNull().default("owner-reported"),
    source: text("source").notNull().default("business-owner-input"),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("business_economics_profile_business_idx").on(table.businessId),
    index("business_economics_profile_workspace_idx").on(table.workspaceId, table.updatedAt),
  ],
);

export const growthPolicies = sqliteTable(
  "growth_policies",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    autonomyLevel: integer("autonomy_level").notNull().default(2),
    currency: text("currency").notNull().default("EUR"),
    maxMonthlySpend: real("max_monthly_spend"),
    maxRiskForAutomaticExecution: real("max_risk_for_automatic_execution").notNull().default(0.15),
    minConfidenceForAutomaticExecution: real("min_confidence_for_automatic_execution").notNull().default(90),
    requireReversibleForAutomaticExecution: integer("require_reversible_for_automatic_execution", { mode: "boolean" }).notNull().default(true),
    externalEffectsRequireApproval: integer("external_effects_require_approval", { mode: "boolean" }).notNull().default(true),
    unknownCostBlocksAutomaticExecution: integer("unknown_cost_blocks_automatic_execution", { mode: "boolean" }).notNull().default(true),
    forbiddenActionTypesJson: text("forbidden_action_types_json").notNull().default("[]"),
    protectedTargetsJson: text("protected_targets_json").notNull().default("[]"),
    rulesJson: text("rules_json").notNull().default("{}"),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("growth_policy_business_idx").on(table.businessId),
    index("growth_policy_workspace_idx").on(table.workspaceId, table.updatedAt),
  ],
);

export const policyActionApprovals = sqliteTable(
  "policy_action_approvals",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    policyId: text("policy_id").notNull(),
    actionId: text("action_id").notNull(),
    actionContractHash: text("action_contract_hash").notNull(),
    decision: text("decision").notNull().default("approved"),
    note: text("note").notNull().default(""),
    actor: text("actor").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("policy_action_approval_hash_idx").on(table.businessId, table.actionId, table.actionContractHash),
    index("policy_action_approval_business_time_idx").on(table.businessId, table.updatedAt),
  ],
);

export const policyAuthorizationRuns = sqliteTable(
  "policy_authorization_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    policyId: text("policy_id").notNull(),
    actionId: text("action_id").notNull().default(""),
    actionContractHash: text("action_contract_hash").notNull().default(""),
    connectorRunId: text("connector_run_id").notNull().default(""),
    connectorId: text("connector_id").notNull().default(""),
    approvalId: text("approval_id").notNull().default(""),
    decision: text("decision").notNull(),
    autonomyLevel: integer("autonomy_level").notNull().default(2),
    gatesJson: text("gates_json").notNull().default("[]"),
    blockersJson: text("blockers_json").notNull().default("[]"),
    reasonsJson: text("reasons_json").notNull().default("[]"),
    futureAutomaticEligibility: integer("future_automatic_eligibility", { mode: "boolean" }).notNull().default(false),
    frameworkExecutionEnabled: integer("framework_execution_enabled", { mode: "boolean" }).notNull().default(false),
    boundary: text("boundary").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("policy_authorization_business_time_idx").on(table.businessId, table.updatedAt),
    index("policy_authorization_action_time_idx").on(table.actionId, table.updatedAt),
  ],
);


export const executionWorkflows = sqliteTable(
  "execution_workflows",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    actionId: text("action_id").notNull(),
    actionType: text("action_type").notNull(),
    actionContractHash: text("action_contract_hash").notNull(),
    actionSnapshotJson: text("action_snapshot_json").notNull().default("{}"),
    authorizationRunId: text("authorization_run_id").notNull(),
    authorizationSnapshotHash: text("authorization_snapshot_hash").notNull(),
    authorizationSnapshotJson: text("authorization_snapshot_json").notNull().default("{}"),
    connectorRunId: text("connector_run_id").notNull().default(""),
    connectorId: text("connector_id").notNull().default("manual-operator"),
    idempotencyKey: text("idempotency_key").notNull(),
    correlationId: text("correlation_id").notNull(),
    state: text("state").notNull().default("queued"),
    desiredState: text("desired_state").notNull().default(""),
    retrySafety: text("retry_safety").notNull().default("manual"),
    attemptCount: integer("attempt_count").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(1),
    leaseOwner: text("lease_owner").notNull().default(""),
    leaseToken: text("lease_token").notNull().default(""),
    leaseExpiresAt: text("lease_expires_at"),
    nextAttemptAt: text("next_attempt_at"),
    waitingReason: text("waiting_reason").notNull().default(""),
    reconciliationRequired: integer("reconciliation_required", { mode: "boolean" }).notNull().default(false),
    lastError: text("last_error").notNull().default(""),
    inputJson: text("input_json").notNull().default("{}"),
    resultJson: text("result_json").notNull().default("{}"),
    rollbackJson: text("rollback_json").notNull().default("{}"),
    deadLetterAt: text("dead_letter_at"),
    startedAt: text("started_at"),
    completedAt: text("completed_at"),
    cancelledAt: text("cancelled_at"),
    createdBy: text("created_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("execution_workflow_idempotency_idx").on(table.idempotencyKey),
    index("execution_workflow_business_state_time_idx").on(table.businessId, table.state, table.updatedAt),
    index("execution_workflow_action_time_idx").on(table.actionId, table.updatedAt),
    index("execution_workflow_lease_idx").on(table.state, table.leaseExpiresAt),
  ],
);

export const executionAttempts = sqliteTable(
  "execution_attempts",
  {
    id: text("id").primaryKey(),
    workflowId: text("workflow_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    attemptNumber: integer("attempt_number").notNull(),
    connectorId: text("connector_id").notNull(),
    leaseToken: text("lease_token").notNull(),
    status: text("status").notNull().default("running"),
    inputHash: text("input_hash").notNull().default(""),
    outputJson: text("output_json").notNull().default("{}"),
    error: text("error").notNull().default(""),
    startedAt: text("started_at").notNull(),
    completedAt: text("completed_at"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("execution_attempt_workflow_number_idx").on(table.workflowId, table.attemptNumber),
    index("execution_attempt_business_time_idx").on(table.businessId, table.startedAt),
  ],
);

export const executionEvents = sqliteTable(
  "execution_events",
  {
    id: text("id").primaryKey(),
    workflowId: text("workflow_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    sequence: integer("sequence").notNull(),
    eventType: text("event_type").notNull(),
    fromState: text("from_state").notNull().default(""),
    toState: text("to_state").notNull(),
    actor: text("actor").notNull().default("system"),
    note: text("note").notNull().default(""),
    payloadJson: text("payload_json").notNull().default("{}"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("execution_event_workflow_sequence_idx").on(table.workflowId, table.sequence),
    index("execution_event_business_time_idx").on(table.businessId, table.createdAt),
  ],
);

export const executionOutbox = sqliteTable(
  "execution_outbox",
  {
    id: text("id").primaryKey(),
    workflowId: text("workflow_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    eventType: text("event_type").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    payloadJson: text("payload_json").notNull().default("{}"),
    status: text("status").notNull().default("queued"),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextAttemptAt: text("next_attempt_at"),
    ackedAt: text("acked_at"),
    lastError: text("last_error").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("execution_outbox_idempotency_idx").on(table.idempotencyKey),
    index("execution_outbox_status_time_idx").on(table.status, table.updatedAt),
  ],
);

export const workflowIngressEvents = sqliteTable(
  "workflow_ingress_events",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id"),
    source: text("source").notNull().default("scout"),
    eventType: text("event_type").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    payloadJson: text("payload_json").notNull().default("{}"),
    receivedAt: text("received_at").notNull(),
    processedAt: text("processed_at"),
    status: text("status").notNull().default("received"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("workflow_ingress_workspace_idempotency_idx").on(table.workspaceId, table.idempotencyKey),
    index("workflow_ingress_workspace_time_idx").on(table.workspaceId, table.receivedAt),
  ],
);

export const hostedMobileProspects = sqliteTable(
  "hosted_mobile_prospects",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id"),
    scoutLeadId: text("scout_lead_id").notNull(),
    sourceRunId: text("source_run_id").notNull().default(""),
    name: text("name").notNull().default("Business"),
    address: text("address").notNull().default(""),
    city: text("city").notNull().default(""),
    country: text("country").notNull().default(""),
    mapsUrl: text("maps_url").notNull().default(""),
    websiteUrl: text("website_url").notNull().default(""),
    contactEmail: text("contact_email").notNull().default(""),
    contactPhone: text("contact_phone").notNull().default(""),
    contactProvenanceJson: text("contact_provenance_json").notNull().default("[]"),
    opportunityScore: real("opportunity_score"),
    opportunityReasonsJson: text("opportunity_reasons_json").notNull().default("[]"),
    outreachCopyJson: text("outreach_copy_json").notNull().default("{}"),
    stage: text("stage").notNull().default("new"),
    owner: text("owner").notNull().default(""),
    outcome: text("outcome").notNull().default(""),
    nextAction: text("next_action").notNull().default(""),
    followUpAt: text("follow_up_at"),
    notes: text("notes").notNull().default(""),
    workflowUpdatedAt: text("workflow_updated_at").notNull().default(""),
    doNotContact: integer("do_not_contact", { mode: "boolean" }).notNull().default(false),
    doNotContactReason: text("do_not_contact_reason").notNull().default(""),
    doNotContactAt: text("do_not_contact_at"),
    lastOutreachIntentChannel: text("last_outreach_intent_channel").notNull().default(""),
    lastOutreachIntentAt: text("last_outreach_intent_at"),
    snapshotJson: text("snapshot_json").notNull().default("{}"),
    snapshotHash: text("snapshot_hash").notNull().default(""),
    sourceObservedAt: text("source_observed_at").notNull(),
    sourceUpdatedAt: text("source_updated_at").notNull(),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("hosted_mobile_prospect_workspace_lead_idx").on(
      table.workspaceId,
      table.scoutLeadId,
    ),
    index("hosted_mobile_prospect_workspace_stage_time_idx").on(
      table.workspaceId,
      table.stage,
      table.updatedAt,
    ),
    index("hosted_mobile_prospect_workspace_followup_idx").on(
      table.workspaceId,
      table.followUpAt,
    ),
  ],
);

export const workspaceOutreachEmailConnections = sqliteTable(
  "workspace_outreach_email_connections",
  {
    workspaceId: text("workspace_id").primaryKey(),
    providerId: text("provider_id").notNull().default("gmail-send"),
    status: text("status").notNull().default("disconnected"),
    senderEmail: text("sender_email").notNull().default(""),
    accessTokenEncrypted: text("access_token_encrypted").notNull().default(""),
    refreshTokenEncrypted: text("refresh_token_encrypted").notNull().default(""),
    accessTokenExpiresAt: text("access_token_expires_at"),
    scopesJson: text("scopes_json").notNull().default("[]"),
    tokenType: text("token_type").notNull().default("Bearer"),
    dailySendLimit: integer("daily_send_limit").notNull().default(15),
    lastError: text("last_error").notNull().default(""),
    connectedBy: text("connected_by").notNull().default(""),
    connectedAt: text("connected_at"),
    refreshedAt: text("refreshed_at"),
    revokedAt: text("revoked_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("workspace_outreach_email_connection_status_idx").on(
      table.status,
      table.updatedAt,
    ),
  ],
);

export const workspaceOutreachOauthStates = sqliteTable(
  "workspace_outreach_oauth_states",
  {
    id: text("id").primaryKey(),
    stateHash: text("state_hash").notNull(),
    workspaceId: text("workspace_id").notNull(),
    providerId: text("provider_id").notNull().default("gmail-send"),
    redirectUri: text("redirect_uri").notNull(),
    expiresAt: text("expires_at").notNull(),
    consumedAt: text("consumed_at"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("workspace_outreach_oauth_state_hash_idx").on(table.stateHash),
    index("workspace_outreach_oauth_state_expiry_idx").on(table.expiresAt),
  ],
);

export const hostedProspectEmailDeliveries = sqliteTable(
  "hosted_prospect_email_deliveries",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    prospectId: text("prospect_id").notNull(),
    businessId: text("business_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    providerId: text("provider_id").notNull().default("gmail-send"),
    senderEmail: text("sender_email").notNull().default(""),
    recipientEmail: text("recipient_email").notNull(),
    subject: text("subject").notNull(),
    bodyHash: text("body_hash").notNull(),
    providerMessageId: text("provider_message_id").notNull().default(""),
    providerThreadId: text("provider_thread_id").notNull().default(""),
    status: text("status").notNull().default("pending"),
    requestedBy: text("requested_by").notNull().default("operator"),
    requestedAt: text("requested_at").notNull(),
    acceptedAt: text("accepted_at"),
    failedAt: text("failed_at"),
    lastError: text("last_error").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("hosted_prospect_email_delivery_idempotency_idx").on(
      table.workspaceId,
      table.idempotencyKey,
    ),
    index("hosted_prospect_email_delivery_prospect_time_idx").on(
      table.prospectId,
      table.requestedAt,
    ),
    index("hosted_prospect_email_delivery_workspace_status_time_idx").on(
      table.workspaceId,
      table.status,
      table.requestedAt,
    ),
  ],
);

export const hostedMobileProspectActivities = sqliteTable(
  "hosted_mobile_prospect_activities",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    prospectId: text("prospect_id").notNull(),
    businessId: text("business_id"),
    sourceEventId: text("source_event_id").notNull().default(""),
    idempotencyKey: text("idempotency_key").notNull(),
    activityType: text("activity_type").notNull(),
    channel: text("channel").notNull().default(""),
    outcome: text("outcome").notNull().default(""),
    note: text("note").notNull().default(""),
    payloadJson: text("payload_json").notNull().default("{}"),
    actor: text("actor").notNull().default("scout"),
    occurredAt: text("occurred_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("hosted_mobile_prospect_activity_idempotency_idx").on(
      table.workspaceId,
      table.idempotencyKey,
    ),
    index("hosted_mobile_prospect_activity_prospect_time_idx").on(
      table.prospectId,
      table.occurredAt,
    ),
  ],
);


export const salesCampaigns = sqliteTable(
  "sales_campaigns",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    name: text("name").notNull(),
    objective: text("objective").notNull().default(""),
    segmentKey: text("segment_key").notNull().default(""),
    status: text("status").notNull().default("draft"),
    createdBy: text("created_by").notNull().default("operator"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("sales_campaign_workspace_status_idx").on(table.workspaceId, table.status, table.updatedAt),
  ],
);

export const salesContacts = sqliteTable(
  "sales_contacts",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    prospectId: text("prospect_id"),
    name: text("name").notNull().default(""),
    role: text("role").notNull().default(""),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    source: text("source").notNull().default(""),
    provenanceJson: text("provenance_json").notNull().default("[]"),
    verifiedAt: text("verified_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("sales_contact_workspace_business_idx").on(table.workspaceId, table.businessId, table.updatedAt),
    index("sales_contact_email_idx").on(table.workspaceId, table.email),
    index("sales_contact_phone_idx").on(table.workspaceId, table.phone),
  ],
);

export const salesCampaignTargets = sqliteTable(
  "sales_campaign_targets",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    campaignId: text("campaign_id").notNull(),
    businessId: text("business_id").notNull(),
    prospectId: text("prospect_id"),
    contactId: text("contact_id"),
    status: text("status").notNull().default("queued"),
    priorityScore: real("priority_score"),
    artifactRevisionId: text("artifact_revision_id"),
    nextAction: text("next_action").notNull().default(""),
    lastAttemptAt: text("last_attempt_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("sales_campaign_target_unique_idx").on(table.campaignId, table.businessId, table.contactId),
    index("sales_campaign_target_workspace_status_idx").on(table.workspaceId, table.status, table.updatedAt),
  ],
);

export const salesContactAttempts = sqliteTable(
  "sales_contact_attempts",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    campaignId: text("campaign_id"),
    targetId: text("target_id"),
    businessId: text("business_id").notNull(),
    contactId: text("contact_id"),
    channel: text("channel").notNull(),
    artifactRevisionId: text("artifact_revision_id"),
    status: text("status").notNull().default("prepared"),
    outcome: text("outcome").notNull().default(""),
    idempotencyKey: text("idempotency_key").notNull(),
    occurredAt: text("occurred_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("sales_contact_attempt_idempotency_idx").on(table.workspaceId, table.idempotencyKey),
    index("sales_contact_attempt_business_time_idx").on(table.businessId, table.occurredAt),
    index("sales_contact_attempt_target_time_idx").on(table.targetId, table.occurredAt),
  ],
);

export const salesSuppressions = sqliteTable(
  "sales_suppressions",
  {
    id: text("id").primaryKey(),
    suppressionKey: text("suppression_key").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id"),
    contactId: text("contact_id"),
    channel: text("channel").notNull().default("all"),
    source: text("source").notNull().default("operator"),
    campaignId: text("campaign_id"),
    reason: text("reason").notNull().default(""),
    scope: text("scope").notNull().default("contact"),
    contactedAt: text("contacted_at"),
    optOutAt: text("opt_out_at"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("sales_suppression_key_idx").on(table.suppressionKey),
    index("sales_suppression_workspace_business_idx").on(table.workspaceId, table.businessId, table.active),
    index("sales_suppression_contact_idx").on(table.contactId, table.active),
  ],
);

export const orchestrationDispatches = sqliteTable(
  "orchestration_dispatches",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    workflowId: text("workflow_id").notNull(),
    actionId: text("action_id").notNull(),
    actionContractHash: text("action_contract_hash").notNull(),
    authorizationSnapshotHash: text("authorization_snapshot_hash").notNull(),
    nativeInstanceId: text("native_instance_id").notNull(),
    coordinatorKey: text("coordinator_key").notNull(),
    dispatchFingerprint: text("dispatch_fingerprint").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    expectedAttemptNumber: integer("expected_attempt_number").notNull(),
    mode: text("mode").notNull().default("d1-fallback"),
    status: text("status").notNull().default("created"),
    envelopeJson: text("envelope_json").notNull().default("{}"),
    resultJson: text("result_json").notNull().default("{}"),
    queueAttemptCount: integer("queue_attempt_count").notNull().default(0),
    workflowInstanceId: text("workflow_instance_id").notNull().default(""),
    lastError: text("last_error").notNull().default(""),
    requestedBy: text("requested_by").notNull().default("system"),
    startedAt: text("started_at"),
    completedAt: text("completed_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("orchestration_dispatch_idempotency_idx").on(table.idempotencyKey),
    uniqueIndex("orchestration_dispatch_native_instance_idx").on(table.nativeInstanceId),
    index("orchestration_dispatch_business_status_time_idx").on(table.businessId, table.status, table.updatedAt),
    index("orchestration_dispatch_workflow_time_idx").on(table.workflowId, table.updatedAt),
  ],
);

export const verificationReceipts = sqliteTable(
  "verification_receipts",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    workflowId: text("workflow_id").notNull(),
    executionAttemptId: text("execution_attempt_id").notNull().default(""),
    actionId: text("action_id").notNull(),
    actionContractHash: text("action_contract_hash").notNull(),
    authorizationSnapshotHash: text("authorization_snapshot_hash").notNull(),
    connectorId: text("connector_id").notNull(),
    verifierType: text("verifier_type").notNull(),
    status: text("status").notNull().default("pending"),
    preconditionJson: text("precondition_json").notNull().default("{}"),
    expectedPostconditionJson: text("expected_postcondition_json").notNull().default("{}"),
    observedPostconditionJson: text("observed_postcondition_json").notNull().default("{}"),
    measurementJson: text("measurement_json").notNull().default("{}"),
    checksJson: text("checks_json").notNull().default("[]"),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastError: text("last_error").notNull().default(""),
    note: text("note").notNull().default(""),
    checkedAt: text("checked_at"),
    createdBy: text("created_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("verification_receipt_workflow_idx").on(table.workflowId),
    index("verification_receipt_business_time_idx").on(table.businessId, table.updatedAt),
    index("verification_receipt_action_time_idx").on(table.actionId, table.updatedAt),
  ],
);

export const verificationAttempts = sqliteTable(
  "verification_attempts",
  {
    id: text("id").primaryKey(),
    receiptId: text("receipt_id").notNull(),
    workflowId: text("workflow_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    attemptNumber: integer("attempt_number").notNull(),
    verifierType: text("verifier_type").notNull(),
    status: text("status").notNull(),
    observationHash: text("observation_hash").notNull().default(""),
    checksJson: text("checks_json").notNull().default("[]"),
    observationJson: text("observation_json").notNull().default("{}"),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    error: text("error").notNull().default(""),
    startedAt: text("started_at").notNull(),
    completedAt: text("completed_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("verification_attempt_receipt_number_idx").on(table.receiptId, table.attemptNumber),
    index("verification_attempt_business_time_idx").on(table.businessId, table.completedAt),
  ],
);

export const growthExperiments = sqliteTable(
  "growth_experiments",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    workflowId: text("workflow_id").notNull(),
    actionId: text("action_id").notNull(),
    verificationReceiptId: text("verification_receipt_id").notNull(),
    actionContractHash: text("action_contract_hash").notNull(),
    authorizationSnapshotHash: text("authorization_snapshot_hash").notNull(),
    hypothesis: text("hypothesis").notNull(),
    metricSource: text("metric_source").notNull().default("privacy-analytics"),
    metricNamesJson: text("metric_names_json").notNull().default("[]"),
    primaryMetric: text("primary_metric").notNull(),
    sampleMetric: text("sample_metric").notNull(),
    aggregation: text("aggregation").notNull().default("rate"),
    goalDirection: text("goal_direction").notNull().default("increase"),
    baselineWindowStart: text("baseline_window_start").notNull(),
    baselineWindowEnd: text("baseline_window_end").notNull(),
    outcomeWindowStart: text("outcome_window_start").notNull(),
    outcomeWindowEnd: text("outcome_window_end").notNull(),
    decisionRuleJson: text("decision_rule_json").notNull().default("{}"),
    experimentHash: text("experiment_hash").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    baselineObservationId: text("baseline_observation_id").notNull().default(""),
    outcomeObservationId: text("outcome_observation_id").notNull().default(""),
    overlapWorkflowIdsJson: text("overlap_workflow_ids_json").notNull().default("[]"),
    status: text("status").notNull().default("collecting"),
    outcome: text("outcome").notNull().default("not-evaluated"),
    resultJson: text("result_json").notNull().default("{}"),
    createdBy: text("created_by").notNull().default(""),
    evaluatedAt: text("evaluated_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("growth_experiment_idempotency_idx").on(table.idempotencyKey),
    uniqueIndex("growth_experiment_hash_idx").on(table.experimentHash),
    index("growth_experiment_business_time_idx").on(table.businessId, table.updatedAt),
    index("growth_experiment_workflow_time_idx").on(table.workflowId, table.updatedAt),
    index("growth_experiment_status_end_idx").on(table.status, table.outcomeWindowEnd),
  ],
);

export const experimentObservations = sqliteTable(
  "experiment_observations",
  {
    id: text("id").primaryKey(),
    experimentId: text("experiment_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    phase: text("phase").notNull(),
    source: text("source").notNull().default("privacy-analytics"),
    metricNamesJson: text("metric_names_json").notNull().default("[]"),
    primaryMetric: text("primary_metric").notNull(),
    sampleMetric: text("sample_metric").notNull(),
    aggregation: text("aggregation").notNull(),
    windowStart: text("window_start").notNull(),
    windowEnd: text("window_end").notNull(),
    metricValuesJson: text("metric_values_json").notNull().default("{}"),
    primaryValue: real("primary_value"),
    sampleSize: integer("sample_size").notNull().default(0),
    unit: text("unit").notNull(),
    observationHash: text("observation_hash").notNull(),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    observedAt: text("observed_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("experiment_observation_phase_idx").on(table.experimentId, table.phase),
    uniqueIndex("experiment_observation_hash_idx").on(table.observationHash),
    index("experiment_observation_business_time_idx").on(table.businessId, table.observedAt),
  ],
);

export const outcomeLearningSettings = sqliteTable(
  "outcome_learning_settings",
  {
    workspaceId: text("workspace_id").primaryKey(),
    contributeAnonymizedOutcomes: integer("contribute_anonymized_outcomes", { mode: "boolean" }).notNull().default(false),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("outcome_learning_settings_contribution_idx").on(table.contributeAnonymizedOutcomes, table.updatedAt),
  ],
);

export const outcomeLearningRecords = sqliteTable(
  "outcome_learning_records",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    experimentId: text("experiment_id").notNull(),
    experimentHash: text("experiment_hash").notNull(),
    actionId: text("action_id").notNull(),
    actionContractHash: text("action_contract_hash").notNull(),
    verificationReceiptId: text("verification_receipt_id").notNull(),
    baselineObservationHash: text("baseline_observation_hash").notNull(),
    outcomeObservationHash: text("outcome_observation_hash").notNull(),
    outcome: text("outcome").notNull(),
    vertical: text("vertical").notNull(),
    marketSizeBand: text("market_size_band").notNull().default("unknown"),
    startingStateBand: text("starting_state_band").notNull(),
    actionType: text("action_type").notNull(),
    primaryMetric: text("primary_metric").notNull(),
    aggregation: text("aggregation").notNull(),
    goalDirection: text("goal_direction").notNull(),
    timeHorizonBand: text("time_horizon_band").notNull(),
    confidenceBand: text("confidence_band").notNull(),
    baselineValue: real("baseline_value"),
    outcomeValue: real("outcome_value"),
    absoluteDelta: real("absolute_delta"),
    relativeDelta: real("relative_delta"),
    baselineSampleSize: integer("baseline_sample_size").notNull().default(0),
    outcomeSampleSize: integer("outcome_sample_size").notNull().default(0),
    minimumSamplePerWindow: integer("minimum_sample_per_window").notNull().default(1),
    timeHorizonDays: integer("time_horizon_days").notNull().default(1),
    observationVolumeBand: text("observation_volume_band").notNull(),
    learningHash: text("learning_hash").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    attribution: text("attribution").notNull(),
    boundary: text("boundary").notNull(),
    recordedAt: text("recorded_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("outcome_learning_experiment_idx").on(table.experimentId),
    uniqueIndex("outcome_learning_hash_idx").on(table.learningHash),
    uniqueIndex("outcome_learning_idempotency_idx").on(table.idempotencyKey),
    index("outcome_learning_business_time_idx").on(table.businessId, table.recordedAt),
    index("outcome_learning_workspace_time_idx").on(table.workspaceId, table.recordedAt),
    index("outcome_learning_pattern_dimensions_idx").on(table.actionType, table.primaryMetric, table.outcome),
  ],
);

export const outcomePatternStatistics = sqliteTable(
  "outcome_pattern_statistics",
  {
    id: text("id").primaryKey(),
    patternHash: text("pattern_hash").notNull(),
    vertical: text("vertical").notNull(),
    marketSizeBand: text("market_size_band").notNull(),
    startingStateBand: text("starting_state_band").notNull(),
    actionType: text("action_type").notNull(),
    primaryMetric: text("primary_metric").notNull(),
    aggregation: text("aggregation").notNull(),
    goalDirection: text("goal_direction").notNull(),
    timeHorizonBand: text("time_horizon_band").notNull(),
    confidenceBand: text("confidence_band").notNull(),
    sampleCount: integer("sample_count").notNull().default(0),
    distinctBusinessCount: integer("distinct_business_count").notNull().default(0),
    distinctWorkspaceCount: integer("distinct_workspace_count").notNull().default(0),
    winnerCount: integer("winner_count").notNull().default(0),
    neutralCount: integer("neutral_count").notNull().default(0),
    regressionCount: integer("regression_count").notNull().default(0),
    inconclusiveCount: integer("inconclusive_count").notNull().default(0),
    conclusiveCount: integer("conclusive_count").notNull().default(0),
    directionalSampleCount: integer("directional_sample_count").notNull().default(0),
    observedWinnerRate: real("observed_winner_rate").notNull().default(0),
    regressionRate: real("regression_rate").notNull().default(0),
    neutralRate: real("neutral_rate").notNull().default(0),
    inconclusiveRate: real("inconclusive_rate").notNull().default(0),
    directionalWinnerRate: real("directional_winner_rate"),
    wilsonLowerBound: real("wilson_lower_bound"),
    wilsonUpperBound: real("wilson_upper_bound"),
    meanAbsoluteDelta: real("mean_absolute_delta"),
    medianAbsoluteDelta: real("median_absolute_delta"),
    meanRelativeDelta: real("mean_relative_delta"),
    medianRelativeDelta: real("median_relative_delta"),
    eligible: integer("eligible", { mode: "boolean" }).notNull().default(false),
    eligibilityReasonsJson: text("eligibility_reasons_json").notNull().default("[]"),
    playbookScore: real("playbook_score").notNull().default(0),
    boundary: text("boundary").notNull(),
    aggregatedAt: text("aggregated_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("outcome_pattern_hash_idx").on(table.patternHash),
    index("outcome_pattern_eligible_score_idx").on(table.eligible, table.playbookScore),
    index("outcome_pattern_match_idx").on(table.actionType, table.primaryMetric, table.vertical),
  ],
);

export const playbookRecommendations = sqliteTable(
  "playbook_recommendations",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    actionId: text("action_id").notNull(),
    actionContractHash: text("action_contract_hash").notNull(),
    actionType: text("action_type").notNull(),
    sourcePatternId: text("source_pattern_id").notNull(),
    sourcePatternHash: text("source_pattern_hash").notNull(),
    recommendationHash: text("recommendation_hash").notNull(),
    playbookId: text("playbook_id").notNull().default("outcome-backed-action-v1"),
    score: real("score").notNull().default(0),
    status: text("status").notNull().default("advisory"),
    recommendationJson: text("recommendation_json").notNull().default("{}"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("playbook_recommendation_hash_idx").on(table.recommendationHash),
    uniqueIndex("playbook_action_pattern_idx").on(table.actionId, table.actionContractHash, table.sourcePatternHash),
    index("playbook_business_time_idx").on(table.businessId, table.updatedAt),
  ],
);

export const monitoringProfiles = sqliteTable(
  "monitoring_profiles",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    cadenceHours: integer("cadence_hours").notNull().default(24),
    sourcesJson: text("sources_json").notNull().default('[]'),
    paidExternalEnabled: integer("paid_external_enabled", { mode: "boolean" }).notNull().default(false),
    continuousAutopilotEnabled: integer("continuous_autopilot_enabled", { mode: "boolean" }).notNull().default(false),
    thresholdsJson: text("thresholds_json").notNull().default('{}'),
    baselineRunId: text("baseline_run_id").notNull().default(""),
    lastRunAt: text("last_run_at"),
    nextRunAt: text("next_run_at"),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("monitoring_profile_business_idx").on(table.businessId),
    index("monitoring_profile_due_idx").on(table.enabled, table.nextRunAt),
  ],
);

export const monitoringRuns = sqliteTable(
  "monitoring_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    profileId: text("profile_id").notNull(),
    status: text("status").notNull().default("running"),
    previousRunId: text("previous_run_id").notNull().default(""),
    sourcesJson: text("sources_json").notNull().default('[]'),
    refreshJson: text("refresh_json").notNull().default('{}'),
    snapshotHash: text("snapshot_hash").notNull().default(""),
    snapshotJson: text("snapshot_json").notNull().default('{}'),
    pointCount: integer("point_count").notNull().default(0),
    changeCount: integer("change_count").notNull().default(0),
    regressionCount: integer("regression_count").notNull().default(0),
    recoveryCount: integer("recovery_count").notNull().default(0),
    criticalCount: integer("critical_count").notNull().default(0),
    highCount: integer("high_count").notNull().default(0),
    requiresStrategyRecompile: integer("requires_strategy_recompile", { mode: "boolean" }).notNull().default(false),
    requiresPolicyReevaluation: integer("requires_policy_reevaluation", { mode: "boolean" }).notNull().default(false),
    verificationRegressed: integer("verification_regressed", { mode: "boolean" }).notNull().default(false),
    note: text("note").notNull().default(""),
    startedAt: text("started_at").notNull(),
    completedAt: text("completed_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("monitoring_run_active_business_idx")
      .on(table.businessId)
      .where(sql`${table.status} = 'running'`),
    index("monitoring_run_business_time_idx").on(table.businessId, table.updatedAt),
    index("monitoring_run_profile_time_idx").on(table.profileId, table.updatedAt),
  ],
);

export const monitoringChangeEvents = sqliteTable(
  "monitoring_change_events",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    source: text("source").notNull(),
    pointKey: text("point_key").notNull(),
    field: text("field").notNull(),
    scopeJson: text("scope_json").notNull().default('{}'),
    changeType: text("change_type").notNull(),
    severity: text("severity").notNull(),
    previousClaimId: text("previous_claim_id").notNull().default(""),
    currentClaimId: text("current_claim_id").notNull().default(""),
    previousValueJson: text("previous_value_json").notNull().default('null'),
    currentValueJson: text("current_value_json").notNull().default('null'),
    invalidatesVerification: integer("invalidates_verification", { mode: "boolean" }).notNull().default(false),
    requiresStrategyRecompile: integer("requires_strategy_recompile", { mode: "boolean" }).notNull().default(false),
    requiresPolicyReevaluation: integer("requires_policy_reevaluation", { mode: "boolean" }).notNull().default(false),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("monitoring_change_run_point_idx").on(table.runId, table.pointKey),
    index("monitoring_change_business_severity_idx").on(table.businessId, table.severity, table.createdAt),
  ],
);


export const continuousAutopilotRuns = sqliteTable(
  "continuous_autopilot_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    monitoringRunId: text("monitoring_run_id").notNull(),
    status: text("status").notNull().default("observed"),
    decision: text("decision").notNull().default("observe-only"),
    priorNextBestActionId: text("prior_next_best_action_id").notNull().default(""),
    currentNextBestActionId: text("current_next_best_action_id").notNull().default(""),
    strategyCompilerRunId: text("strategy_compiler_run_id").notNull().default(""),
    connectorRunId: text("connector_run_id").notNull().default(""),
    policyRunId: text("policy_run_id").notNull().default(""),
    policyDecision: text("policy_decision").notNull().default(""),
    executionDisposition: text("execution_disposition").notNull().default("not-requested"),
    workflowId: text("workflow_id").notNull().default(""),
    dispatchId: text("dispatch_id").notNull().default(""),
    stepsJson: text("steps_json").notNull().default("[]"),
    note: text("note").notNull().default(""),
    createdBy: text("created_by").notNull().default("system"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("continuous_autopilot_monitoring_run_idx").on(table.monitoringRunId),
    index("continuous_autopilot_business_time_idx").on(table.businessId, table.updatedAt),
    index("continuous_autopilot_status_time_idx").on(table.status, table.updatedAt),
  ],
);

export const businessDigitalTwins = sqliteTable(
  "business_digital_twins",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    identityJson: text("identity_json").notNull().default("{}"),
    snapshotJson: text("snapshot_json").notNull().default("{}"),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    resolutionJson: text("resolution_json").notNull().default("{}"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("business_digital_twin_business_idx").on(table.businessId),
    index("business_digital_twin_workspace_idx").on(table.workspaceId, table.updatedAt),
  ],
);

export const strategyCompilerRuns = sqliteTable(
  "strategy_compiler_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    opportunityCount: integer("opportunity_count").notNull().default(0),
    nextBestOpportunityId: text("next_best_opportunity_id").notNull().default(""),
    nextBestActionId: text("next_best_action_id").notNull().default(""),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    missingEvidenceJson: text("missing_evidence_json").notNull().default("[]"),
    boundary: text("boundary").notNull().default(""),
    compilerVersion: text("compiler_version").notNull().default("9.27"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("strategy_compiler_run_business_time_idx").on(table.businessId, table.updatedAt),
    index("strategy_compiler_run_workspace_time_idx").on(table.workspaceId, table.updatedAt),
  ],
);

export const growthOpportunities = sqliteTable(
  "growth_opportunities",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    compilerRunId: text("compiler_run_id").notNull(),
    ruleId: text("rule_id").notNull(),
    category: text("category").notNull(),
    title: text("title").notNull(),
    objective: text("objective").notNull(),
    problem: text("problem").notNull(),
    reason: text("reason").notNull(),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    evidenceProvidersJson: text("evidence_providers_json").notNull().default("[]"),
    componentsJson: text("components_json").notNull().default("{}"),
    componentCoveragePercent: real("component_coverage_percent").notNull().default(0),
    opportunityScore: real("opportunity_score").notNull().default(0),
    executionModifier: real("execution_modifier").notNull().default(0),
    priorityScore: real("priority_score").notNull().default(0),
    expectedValueJson: text("expected_value_json").notNull().default("{}"),
    status: text("status").notNull().default("prioritized"),
    sourceJson: text("source_json").notNull().default("{}"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("growth_opportunity_business_priority_idx").on(table.businessId, table.priorityScore),
    index("growth_opportunity_run_idx").on(table.compilerRunId),
  ],
);

export const growthActions = sqliteTable(
  "growth_actions",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    opportunityId: text("opportunity_id").notNull(),
    compilerRunId: text("compiler_run_id").notNull(),
    actionType: text("action_type").notNull(),
    target: text("target").notNull().default(""),
    objective: text("objective").notNull(),
    reason: text("reason").notNull(),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    expectedValueJson: text("expected_value_json").notNull().default("{}"),
    confidence: real("confidence").notNull().default(0),
    risk: real("risk").notNull().default(0),
    effort: real("effort").notNull().default(0),
    dependenciesJson: text("dependencies_json").notNull().default("[]"),
    reversible: integer("reversible", { mode: "boolean" }).notNull().default(true),
    rollbackJson: text("rollback_json").notNull().default("{}"),
    approvalPolicy: text("approval_policy").notNull().default("human-approval-required-v9.27"),
    executionConnector: text("execution_connector").notNull().default("manual"),
    implementationJson: text("implementation_json").notNull().default("{}"),
    costJson: text("cost_json").notNull().default("{}"),
    verificationPlanJson: text("verification_plan_json").notNull().default("{}"),
    measurementPlanJson: text("measurement_plan_json").notNull().default("{}"),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull().default("ready"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("growth_action_idempotency_idx").on(table.idempotencyKey),
    index("growth_action_business_status_idx").on(table.businessId, table.status),
    index("growth_action_run_idx").on(table.compilerRunId),
  ],
);

export const programGrowthActionCompilations = sqliteTable(
  "program_growth_action_compilations",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    programId: text("program_id").notNull(),
    commitmentId: text("commitment_id").notNull(),
    opportunityId: text("opportunity_id").notNull(),
    compilerRunId: text("compiler_run_id").notNull(),
    actionId: text("action_id").notNull(),
    actionType: text("action_type").notNull(),
    actionContractHash: text("action_contract_hash").notNull(),
    bindingHash: text("binding_hash").notNull(),
    executionWindow: text("execution_window").notNull(),
    planningPriorityScore: real("planning_priority_score").notNull().default(0),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    actionSnapshotJson: text("action_snapshot_json").notNull().default("{}"),
    compiledBy: text("compiled_by").notNull(),
    compiledAt: text("compiled_at").notNull(),
    status: text("status").notNull().default("compiled"),
    boundary: text("boundary").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("program_growth_action_compilation_lock_idx").on(
      table.programId,
      table.commitmentId,
      table.opportunityId,
      table.actionContractHash,
    ),
    index("program_growth_action_compilation_business_time_idx").on(table.businessId, table.compiledAt),
    index("program_growth_action_compilation_action_time_idx").on(table.actionId, table.compiledAt),
  ],
);

export const programVerificationReceipts = sqliteTable(
  "program_verification_receipts",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    programId: text("program_id").notNull(),
    commitmentId: text("commitment_id").notNull(),
    compilationId: text("compilation_id").notNull(),
    opportunityId: text("opportunity_id").notNull(),
    compilerRunId: text("compiler_run_id").notNull(),
    workflowId: text("workflow_id").notNull(),
    executionAttemptId: text("execution_attempt_id").notNull().default(""),
    actionId: text("action_id").notNull(),
    actionType: text("action_type").notNull(),
    actionContractHash: text("action_contract_hash").notNull(),
    bindingHash: text("binding_hash").notNull(),
    verificationReceiptId: text("verification_receipt_id").notNull(),
    verificationAttemptId: text("verification_attempt_id").notNull(),
    verificationObservationHash: text("verification_observation_hash").notNull(),
    verifiedUnits: integer("verified_units").notNull().default(1),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    measurementSnapshotJson: text("measurement_snapshot_json").notNull().default("{}"),
    receiptHash: text("receipt_hash").notNull(),
    verifiedBy: text("verified_by").notNull(),
    verifiedAt: text("verified_at").notNull(),
    boundary: text("boundary").notNull().default(""),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("program_verification_receipt_action_idx").on(table.programId, table.commitmentId, table.actionId),
    uniqueIndex("program_verification_receipt_hash_idx").on(table.receiptHash),
    index("program_verification_receipt_commitment_time_idx").on(table.commitmentId, table.verifiedAt),
    index("program_verification_receipt_source_idx").on(table.verificationReceiptId, table.verifiedAt),
  ],
);


export const realClientClosedLoopCertifications = sqliteTable(
  "real_client_closed_loop_certifications",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    programId: text("program_id").notNull().default(""),
    status: text("status").notNull(),
    strength: text("strength").notNull(),
    traceHash: text("trace_hash").notNull(),
    snapshotJson: text("snapshot_json").notNull().default("{}"),
    requestedBy: text("requested_by").notNull().default(""),
    certifiedAt: text("certified_at").notNull(),
    boundary: text("boundary").notNull().default(""),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("real_client_closed_loop_trace_idx").on(table.traceHash),
    index("real_client_closed_loop_business_time_idx").on(table.businessId, table.certifiedAt),
    index("real_client_closed_loop_workspace_status_idx").on(table.workspaceId, table.status, table.certifiedAt),
  ],
);

export const realClientActivationSessions = sqliteTable(
  "real_client_activation_sessions",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    programId: text("program_id").notNull(),
    releaseVersion: text("release_version").notNull(),
    productionCertificationRunId: text("production_certification_run_id").notNull(),
    activationHash: text("activation_hash").notNull(),
    snapshotJson: text("snapshot_json").notNull().default("{}"),
    armedBy: text("armed_by").notNull(),
    armedAt: text("armed_at").notNull(),
    boundary: text("boundary").notNull().default(""),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("real_client_activation_hash_idx").on(table.activationHash),
    index("real_client_activation_business_time_idx").on(table.businessId, table.armedAt),
    index("real_client_activation_workspace_program_idx").on(table.workspaceId, table.programId, table.armedAt),
  ],
);

export const aiStrategyAugmentationRuns = sqliteTable(
  "ai_strategy_augmentation_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    actionId: text("action_id").notNull(),
    opportunityId: text("opportunity_id").notNull(),
    role: text("role").notNull().default("strategist"),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    evidencePacketHash: text("evidence_packet_hash").notNull(),
    actionContractHash: text("action_contract_hash").notNull(),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    outputJson: text("output_json").notNull().default("{}"),
    validationJson: text("validation_json").notNull().default("{}"),
    boundary: text("boundary").notNull().default(""),
    status: text("status").notNull().default("completed"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("ai_strategy_augmentation_business_time_idx").on(table.businessId, table.updatedAt),
    index("ai_strategy_augmentation_action_idx").on(table.actionId, table.updatedAt),
    uniqueIndex("ai_strategy_augmentation_lock_idx").on(
      table.actionId,
      table.evidencePacketHash,
      table.actionContractHash,
      table.provider,
      table.model,
    ),
  ],
);

// Writable compatibility view: scan core + versioned scan evidence.
export const scans = sqliteTable("canonical_scan_snapshots", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull(),
  status: text("status").notNull(),
  evidenceState: text("evidence_state").notNull(),
  source: text("source").notNull(),
  summary: text("summary").notNull(),
  scoreStatesJson: text("score_states_json").notNull().default("{}"),
  competitorsJson: text("competitors_json").notNull().default("[]"),
  evidenceJson: text("evidence_json").notNull().default("{}"),
  evidenceHash: text("evidence_hash").notNull().default(""),
  baselineScanId: text("baseline_scan_id").notNull().default(""),
  coveragePercent: integer("coverage_percent").notNull().default(0),
  confidence: text("confidence").notNull().default("low"),
  revision: integer("revision").notNull().default(1),
  visibilityScore: integer("visibility_score").notNull(),
  websiteScore: integer("website_score").notNull(),
  localScore: integer("local_score").notNull(),
  authorityScore: integer("authority_score").notNull(),
  providerCost: real("provider_cost").notNull().default(0),
  createdAt: createdAt(),
});

export const scanCores = sqliteTable("scans", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull(),
  status: text("status").notNull(),
  evidenceState: text("evidence_state").notNull(),
  source: text("source").notNull(),
  summary: text("summary").notNull(),
  scoreStatesJson: text("score_states_json").notNull().default("{}"),
  competitorsJson: text("competitors_json").notNull().default("[]"),
  visibilityScore: integer("visibility_score").notNull(),
  websiteScore: integer("website_score").notNull(),
  localScore: integer("local_score").notNull(),
  authorityScore: integer("authority_score").notNull(),
  providerCost: real("provider_cost").notNull().default(0),
  createdAt: createdAt(),
});

export const scanEvidenceRecords=sqliteTable('scan_evidence_records',{
 id:text('id').primaryKey(),evidenceJson:text('evidence_json').notNull().default('{}'),evidenceHash:text('evidence_hash').notNull().default(''),baselineScanId:text('baseline_scan_id').notNull().default(''),coveragePercent:integer('coverage_percent').notNull().default(0),confidence:text('confidence').notNull().default('low'),revision:integer('revision').notNull().default(1),
});

export const findings = sqliteTable("findings", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull(),
  scanId: text("scan_id").notNull(),
  pillar: text("pillar").notNull(),
  severity: text("severity").notNull(),
  title: text("title").notNull(),
  detail: text("detail").notNull(),
  evidenceState: text("evidence_state").notNull(),
  source: text("source").notNull(),
  createdAt: createdAt(),
});

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull(),
  title: text("title").notNull(),
  rationale: text("rationale").notNull(),
  priority: text("priority").notNull(),
  owner: text("owner").notNull().default("Growth team"),
  status: text("status").notNull().default("open"),
  dueAt: text("due_at").notNull(),
  createdAt: createdAt(),
});

export const strategies = sqliteTable("strategies", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull(),
  status: text("status").notNull().default("draft"),
  headline: text("headline").notNull(),
  positioning: text("positioning").notNull(),
  roadmapJson: text("roadmap_json").notNull(),
  approvedAt: text("approved_at"),
  createdAt: createdAt(),
});

export const websiteRevisions = sqliteTable("website_revisions", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull(),
  strategyId: text("strategy_id").notNull(),
  revision: integer("revision").notNull(),
  status: text("status").notNull().default("draft"),
  artifactKey: text("artifact_key").notNull(),
  pageCount: integer("page_count").notNull(),
  checksJson: text("checks_json").notNull(),
  templateId: text("template_id").notNull().default("local-service-trust"),
  generator: text("generator").notNull().default("local-template"),
  model: text("model").notNull().default("Growth OS template engine"),
  briefJson: text("brief_json").notNull().default("{}"),
  contentJson: text("content_json").notNull().default("{}"),
  assetManifestJson: text("asset_manifest_json").notNull().default("[]"),
  designTokensJson: text("design_tokens_json").notNull().default("{}"),
  deployedAt: text("deployed_at"),
  createdAt: createdAt(),
});

export const siteStudioProfiles = sqliteTable(
  "site_studio_profiles",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    templateId: text("template_id").notNull(),
    language: text("language").notNull().default("en"),
    briefJson: text("brief_json").notNull().default("{}"),
    designTokensJson: text("design_tokens_json").notNull().default("{}"),
    useAi: integer("use_ai", { mode: "boolean" }).notNull().default(true),
    factsConfirmed: integer("facts_confirmed", { mode: "boolean" })
      .notNull()
      .default(false),
    status: text("status").notNull().default("draft"),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("site_studio_profile_business_idx").on(table.businessId),
    index("site_studio_profile_workspace_idx").on(
      table.workspaceId,
      table.updatedAt,
    ),
  ],
);

export const siteStudioAssets = sqliteTable(
  "site_studio_assets",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    kind: text("kind").notNull(),
    slot: text("slot").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    artifactKey: text("artifact_key").notNull(),
    altText: text("alt_text").notNull().default(""),
    status: text("status").notNull().default("ready"),
    rightsConfirmedBy: text("rights_confirmed_by").notNull(),
    rightsConfirmedAt: text("rights_confirmed_at").notNull(),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("site_studio_asset_business_slot_idx").on(
      table.businessId,
      table.slot,
      table.createdAt,
    ),
    uniqueIndex("site_studio_asset_artifact_idx").on(table.artifactKey),
  ],
);

export const siteStudioMenuItems = sqliteTable(
  "site_studio_menu_items",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    sourceAssetId: text("source_asset_id"),
    category: text("category").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    price: text("price").notNull().default(""),
    dietaryJson: text("dietary_json").notNull().default("[]"),
    source: text("source").notNull().default("manual"),
    status: text("status").notNull().default("draft"),
    approvedBy: text("approved_by").notNull().default(""),
    approvedAt: text("approved_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("site_studio_menu_business_status_idx").on(
      table.businessId,
      table.status,
      table.category,
    ),
  ],
);

export const managedSites = sqliteTable(
  "managed_sites",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    publicSlug: text("public_slug").notNull(),
    status: text("status").notNull().default("draft"),
    activeReleaseId: text("active_release_id"),
    customDomain: text("custom_domain").notNull().default(""),
    customDomainStatus: text("custom_domain_status")
      .notNull()
      .default("not_connected"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("managed_site_business_idx").on(table.businessId),
    uniqueIndex("managed_site_public_slug_idx").on(table.publicSlug),
    index("managed_site_workspace_status_idx").on(
      table.workspaceId,
      table.status,
    ),
  ],
);

export const managedSiteReleases = sqliteTable(
  "managed_site_releases",
  {
    id: text("id").primaryKey(),
    managedSiteId: text("managed_site_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    websiteRevisionId: text("website_revision_id").notNull(),
    releaseNumber: integer("release_number").notNull(),
    status: text("status").notNull().default("prepared"),
    checksJson: text("checks_json").notNull().default("[]"),
    approvalNote: text("approval_note").notNull().default(""),
    approvedBy: text("approved_by").notNull().default(""),
    approvedAt: text("approved_at"),
    activatedAt: text("activated_at"),
    rollbackOfReleaseId: text("rollback_of_release_id"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("managed_site_release_number_idx").on(
      table.managedSiteId,
      table.releaseNumber,
    ),
    index("managed_site_release_business_time_idx").on(
      table.businessId,
      table.createdAt,
    ),
    index("managed_site_release_status_idx").on(
      table.managedSiteId,
      table.status,
    ),
  ],
);

export const contentItems = sqliteTable("content_items", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull(),
  title: text("title").notNull(),
  contentType: text("content_type").notNull(),
  targetQuery: text("target_query").notNull(),
  intent: text("intent").notNull(),
  status: text("status").notNull().default("brief"),
  brief: text("brief").notNull(),
  createdAt: createdAt(),
});

export const contentRevisions = sqliteTable(
  "content_revisions",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    contentItemId: text("content_item_id").notNull(),
    revision: integer("revision").notNull(),
    status: text("status").notNull().default("draft"),
    generator: text("generator").notNull(),
    model: text("model").notNull(),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    metaTitle: text("meta_title").notNull(),
    metaDescription: text("meta_description").notNull(),
    excerpt: text("excerpt").notNull(),
    contentJson: text("content_json").notNull(),
    contentHtml: text("content_html").notNull(),
    schemaJson: text("schema_json").notNull().default("{}"),
    claimsJson: text("claims_json").notNull().default("[]"),
    qualityJson: text("quality_json").notNull().default("[]"),
    approvalNote: text("approval_note").notNull().default(""),
    approvedBy: text("approved_by").notNull().default(""),
    approvedAt: text("approved_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("content_revision_business_time_idx").on(
      table.businessId,
      table.createdAt,
    ),
    uniqueIndex("content_revision_number_idx").on(
      table.contentItemId,
      table.revision,
    ),
  ],
);

export const authorityProspects = sqliteTable("authority_prospects", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull(),
  opportunityType: text("opportunity_type").notNull(),
  name: text("name").notNull(),
  rationale: text("rationale").notNull(),
  status: text("status").notNull().default("research"),
  risk: text("risk").notNull().default("low"),
  createdAt: createdAt(),
});

export const authorityTargets = sqliteTable(
  "authority_targets",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    authorityProspectId: text("authority_prospect_id").notNull(),
    opportunityType: text("opportunity_type").notNull(),
    publisherName: text("publisher_name").notNull(),
    publisherUrl: text("publisher_url").notNull(),
    contactChannel: text("contact_channel").notNull(),
    contactValue: text("contact_value").notNull(),
    discoverySource: text("discovery_source").notNull(),
    evidenceNote: text("evidence_note").notNull(),
    qualificationJson: text("qualification_json").notNull().default("{}"),
    status: text("status").notNull().default("candidate"),
    risk: text("risk").notNull().default("review"),
    reviewNote: text("review_note").notNull().default(""),
    qualifiedBy: text("qualified_by").notNull().default(""),
    qualifiedAt: text("qualified_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("authority_target_business_status_time_idx").on(
      table.businessId,
      table.status,
      table.createdAt,
    ),
    uniqueIndex("authority_target_business_url_idx").on(
      table.businessId,
      table.publisherUrl,
    ),
  ],
);

export const authorityPlacements = sqliteTable(
  "authority_placements",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    authorityTargetId: text("authority_target_id").notNull(),
    outreachDraftId: text("outreach_draft_id"),
    evidenceType: text("evidence_type").notNull(),
    sourceUrl: text("source_url").notNull(),
    destinationUrl: text("destination_url").notNull().default(""),
    status: text("status").notNull().default("unverified"),
    httpStatus: integer("http_status").notNull().default(0),
    anchorText: text("anchor_text").notNull().default(""),
    relAttributes: text("rel_attributes").notNull().default(""),
    evidenceJson: text("evidence_json").notNull().default("{}"),
    checkedAt: text("checked_at"),
    firstVerifiedAt: text("first_verified_at"),
    lastVerifiedAt: text("last_verified_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("authority_placement_business_status_time_idx").on(
      table.businessId,
      table.status,
      table.createdAt,
    ),
    uniqueIndex("authority_placement_evidence_idx").on(
      table.authorityTargetId,
      table.evidenceType,
      table.sourceUrl,
      table.destinationUrl,
    ),
  ],
);

export const authorityFollowUps = sqliteTable(
  "authority_follow_ups",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    outreachDraftId: text("outreach_draft_id").notNull(),
    sequence: integer("sequence").notNull(),
    dueAt: text("due_at").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: text("status").notNull().default("planned"),
    note: text("note").notNull().default(""),
    completedAt: text("completed_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("authority_follow_up_business_due_idx").on(
      table.businessId,
      table.dueAt,
    ),
    uniqueIndex("authority_follow_up_sequence_idx").on(
      table.outreachDraftId,
      table.sequence,
    ),
  ],
);

export const growthPrograms = sqliteTable(
  "growth_programs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    title: text("title").notNull(),
    version: integer("version").notNull().default(1),
    status: text("status").notNull().default("draft"),
    planningMode: text("planning_mode").notNull().default("adaptive"),
    primaryObjective: text("primary_objective").notNull(),
    optimizationProfileJson: text("optimization_profile_json")
      .notNull()
      .default("{}"),
    sourceIdsJson: text("source_ids_json").notNull().default("[]"),
    commitmentIdsJson: text("commitment_ids_json").notNull().default("[]"),
    constraintIdsJson: text("constraint_ids_json").notNull().default("[]"),
    milestoneIdsJson: text("milestone_ids_json").notNull().default("[]"),
    legacyCampaignId: text("legacy_campaign_id").notNull().default(""),
    startsAt: text("starts_at"),
    targetEndAt: text("target_end_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("growth_program_workspace_status_idx").on(
      table.workspaceId,
      table.status,
      table.updatedAt,
    ),
    index("growth_program_business_status_idx").on(
      table.businessId,
      table.status,
      table.updatedAt,
    ),
  ],
);

export const programSources = sqliteTable(
  "program_sources",
  {
    id: text("id").primaryKey(),
    programId: text("program_id").notNull(),
    businessId: text("business_id").notNull(),
    sourceType: text("source_type").notNull(),
    authority: text("authority").notNull(),
    title: text("title").notNull(),
    sourceRef: text("source_ref").notNull(),
    sourceHash: text("source_hash").notNull().default(""),
    version: text("version").notNull().default("1"),
    immutable: integer("immutable", { mode: "boolean" }).notNull().default(false),
    metadataJson: text("metadata_json").notNull().default("{}"),
    createdAt: createdAt(),
  },
  (table) => [
    index("program_source_program_time_idx").on(table.programId, table.createdAt),
    index("program_source_business_type_idx").on(table.businessId, table.sourceType),
  ],
);

export const programCommitments = sqliteTable(
  "program_commitments",
  {
    id: text("id").primaryKey(),
    programId: text("program_id").notNull(),
    businessId: text("business_id").notNull(),
    sourceId: text("source_id").notNull(),
    kind: text("kind").notNull(),
    workstream: text("workstream").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    deliverableType: text("deliverable_type").notNull(),
    required: integer("required", { mode: "boolean" }).notNull().default(false),
    minimumQuantity: integer("minimum_quantity"),
    unit: text("unit").notNull().default("item"),
    priority: text("priority").notNull().default("P1"),
    state: text("state").notNull().default("planned"),
    earliestStartAt: text("earliest_start_at"),
    targetStartAt: text("target_start_at"),
    targetEndAt: text("target_end_at"),
    deadlineAt: text("deadline_at"),
    dependencyIdsJson: text("dependency_ids_json").notNull().default("[]"),
    accessRequirementsJson: text("access_requirements_json").notNull().default("[]"),
    evidenceRequirementsJson: text("evidence_requirements_json").notNull().default("[]"),
    successMetricKeysJson: text("success_metric_keys_json").notNull().default("[]"),
    executionPolicy: text("execution_policy").notNull().default("planning-only"),
    verificationPolicy: text("verification_policy").notNull().default("evidence-required"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("program_commitment_program_state_idx").on(
      table.programId,
      table.state,
      table.priority,
    ),
    index("program_commitment_business_workstream_idx").on(
      table.businessId,
      table.workstream,
      table.state,
    ),
  ],
);

export const programConstraints = sqliteTable(
  "program_constraints",
  {
    id: text("id").primaryKey(),
    programId: text("program_id").notNull(),
    businessId: text("business_id").notNull(),
    sourceId: text("source_id").notNull(),
    kind: text("kind").notNull(),
    state: text("state").notNull().default("active"),
    severity: text("severity").notNull().default("medium"),
    title: text("title").notNull(),
    description: text("description").notNull(),
    blocksWorkstreamsJson: text("blocks_workstreams_json").notNull().default("[]"),
    blocksCommitmentIdsJson: text("blocks_commitment_ids_json").notNull().default("[]"),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    startsAt: text("starts_at"),
    expectedResolutionAt: text("expected_resolution_at"),
    resolvedAt: text("resolved_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("program_constraint_program_state_idx").on(
      table.programId,
      table.state,
      table.severity,
    ),
    index("program_constraint_business_state_idx").on(
      table.businessId,
      table.state,
      table.updatedAt,
    ),
  ],
);

export const programMilestones = sqliteTable(
  "program_milestones",
  {
    id: text("id").primaryKey(),
    programId: text("program_id").notNull(),
    businessId: text("business_id").notNull(),
    sourceId: text("source_id").notNull(),
    title: text("title").notNull(),
    objective: text("objective").notNull(),
    commitmentIdsJson: text("commitment_ids_json").notNull().default("[]"),
    exitCriteriaJson: text("exit_criteria_json").notNull().default("[]"),
    verificationJson: text("verification_json").notNull().default("{}"),
    state: text("state").notNull().default("planned"),
    targetAt: text("target_at"),
    verifiedAt: text("verified_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("program_milestone_program_state_idx").on(
      table.programId,
      table.state,
      table.targetAt,
    ),
    index("program_milestone_business_time_idx").on(table.businessId, table.targetAt),
  ],
);

export const campaignPlans = sqliteTable("campaign_plans", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull(),
  status: text("status").notNull().default("draft"),
  model: text("model").notNull(),
  planJson: text("plan_json").notNull(),
  evidenceJson: text("evidence_json").notNull(),
  createdAt: createdAt(),
  updatedAt: text("updated_at").notNull(),
});

export const campaignAssets = sqliteTable("campaign_assets", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull(),
  campaignId: text("campaign_id").notNull(),
  articleKey: text("article_key").notNull(),
  artifactKey: text("artifact_key").notNull(),
  altText: text("alt_text").notNull(),
  model: text("model").notNull(),
  createdAt: createdAt(),
});

export const campaignTasks = sqliteTable("campaign_tasks", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id").notNull(),
  businessId: text("business_id").notNull(),
  phase: text("phase").notNull(),
  week: integer("week").notNull(),
  workstream: text("workstream").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  priority: text("priority").notNull(),
  executionMode: text("execution_mode").notNull(),
  connector: text("connector").notNull(),
  state: text("state").notNull(),
  approvalStatus: text("approval_status").notNull(),
  blockingReason: text("blocking_reason").notNull().default(""),
  sourceEvidenceJson: text("source_evidence_json").notNull().default("[]"),
  dependencyIdsJson: text("dependency_ids_json").notNull().default("[]"),
  actionJson: text("action_json").notNull().default("{}"),
  verificationJson: text("verification_json").notNull().default("{}"),
  resultJson: text("result_json").notNull().default("{}"),
  scheduledAt: text("scheduled_at").notNull(),
  completedAt: text("completed_at"),
  createdAt: createdAt(),
  updatedAt: text("updated_at").notNull(),
});

export const campaignApprovals = sqliteTable("campaign_approvals", {
  id: text("id").primaryKey(),
  campaignTaskId: text("campaign_task_id").notNull(),
  businessId: text("business_id").notNull(),
  decision: text("decision").notNull(),
  note: text("note").notNull().default(""),
  actor: text("actor").notNull(),
  createdAt: createdAt(),
});

export const campaignExecutions = sqliteTable("campaign_executions", {
  id: text("id").primaryKey(),
  campaignTaskId: text("campaign_task_id").notNull(),
  businessId: text("business_id").notNull(),
  status: text("status").notNull(),
  connector: text("connector").notNull(),
  inputJson: text("input_json").notNull().default("{}"),
  outputJson: text("output_json").notNull().default("{}"),
  error: text("error").notNull().default(""),
  createdAt: createdAt(),
  completedAt: text("completed_at"),
});

export const metrics = sqliteTable("metrics", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull(),
  metric: text("metric").notNull(),
  value: real("value").notNull(),
  evidenceState: text("evidence_state").notNull(),
  capturedAt: createdAt(),
});

export const providerConnectionChecks = sqliteTable(
  "provider_connection_checks",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id"),
    providerId: text("provider_id").notNull(),
    status: text("status").notNull(),
    message: text("message").notNull(),
    capabilitiesJson: text("capabilities_json").notNull().default("[]"),
    evidenceState: text("evidence_state").notNull().default("not-measured"),
    latencyMs: integer("latency_ms").notNull().default(0),
    checkedAt: text("checked_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    index("provider_checks_workspace_provider_time_idx").on(
      table.workspaceId,
      table.providerId,
      table.checkedAt,
    ),
  ],
);

// One workspace-level AI route is shared by planning, reviews and Search
// Evidence. API credentials are encrypted before they reach this table; only
// the non-secret fingerprint is ever returned to a client surface.
export const workspaceIntegrationCredentials = sqliteTable('workspace_integration_credentials', {
  id: text('id').primaryKey(), workspaceId:text('workspace_id').notNull(), providerId:text('provider_id').notNull(),
  secretEncrypted:text('secret_encrypted').notNull().default(''),status:text('status').notNull().default('saved'),updatedBy:text('updated_by').notNull().default(''),updatedAt:text('updated_at').notNull(),
},table=>[uniqueIndex('workspace_integration_credential_provider_idx').on(table.workspaceId,table.providerId)]);

export const aiProviderConnections = sqliteTable(
  "ai_provider_connections",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    providerId: text("provider_id").notNull(),
    mode: text("mode").notNull().default("cloud"),
    model: text("model").notNull(),
    baseUrl: text("base_url").notNull().default(""),
    authType: text("auth_type").notNull().default("bearer"),
    secretEncrypted: text("secret_encrypted").notNull().default(""),
    credentialFingerprint: text("credential_fingerprint").notNull().default(""),
    status: text("status").notNull().default("saved"),
    lastError: text("last_error").notNull().default(""),
    connectedBy: text("connected_by").notNull().default(""),
    verifiedAt: text("verified_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("ai_provider_connection_workspace_idx").on(table.workspaceId),
    index("ai_provider_connection_provider_status_idx").on(
      table.providerId,
      table.status,
    ),
  ],
);

export const aiRouterRoutes = sqliteTable(
  "ai_router_routes",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    providerId: text("provider_id").notNull(),
    mode: text("mode").notNull().default("cloud"),
    model: text("model").notNull(),
    baseUrl: text("base_url").notNull().default(""),
    authType: text("auth_type").notNull().default("bearer"),
    secretEncrypted: text("secret_encrypted").notNull().default(""),
    credentialFingerprint: text("credential_fingerprint").notNull().default(""),
    status: text("status").notNull().default("saved"),
    enabled: integer("enabled").notNull().default(1),
    taskClassesJson: text("task_classes_json").notNull().default("[]"),
    costTier: integer("cost_tier").notNull().default(3),
    qualityTier: integer("quality_tier").notNull().default(3),
    lastError: text("last_error").notNull().default(""),
    connectedBy: text("connected_by").notNull().default(""),
    verifiedAt: text("verified_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("ai_router_route_workspace_provider_model_idx").on(
      table.workspaceId,
      table.providerId,
      table.model,
      table.baseUrl,
    ),
    index("ai_router_route_workspace_status_idx").on(
      table.workspaceId,
      table.status,
      table.enabled,
    ),
  ],
);

export const aiTaskRuns = sqliteTable(
  "ai_task_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull().default(""),
    taskClass: text("task_class").notNull(),
    riskClass: text("risk_class").notNull().default("normal"),
    routeId: text("route_id").notNull(),
    providerId: text("provider_id").notNull(),
    model: text("model").notNull(),
    attempt: integer("attempt").notNull().default(1),
    status: text("status").notNull(),
    validatorState: text("validator_state").notNull().default("not-requested"),
    latencyMs: integer("latency_ms").notNull().default(0),
    costTier: integer("cost_tier").notNull().default(3),
    qualityTier: integer("quality_tier").notNull().default(3),
    responseHash: text("response_hash").notNull().default(""),
    error: text("error").notNull().default(""),
    escalationReason: text("escalation_reason").notNull().default(""),
    independentVerificationRouteId: text("independent_verification_route_id").notNull().default(""),
    independentVerificationState: text("independent_verification_state").notNull().default("not-requested"),
    createdAt: createdAt(),
  },
  (table) => [
    index("ai_task_run_workspace_task_time_idx").on(
      table.workspaceId,
      table.taskClass,
      table.createdAt,
    ),
    index("ai_task_run_route_time_idx").on(table.routeId, table.createdAt),
    index("ai_task_run_business_time_idx").on(table.businessId, table.createdAt),
  ],
);

export const internalAIJobRuns = sqliteTable(
  "internal_ai_job_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    programId: text("program_id").notNull(),
    commitmentId: text("commitment_id").notNull().default(""),
    recipeId: text("recipe_id").notNull(),
    recipeVersion: integer("recipe_version").notNull().default(1),
    taskClass: text("task_class").notNull(),
    riskClass: text("risk_class").notNull().default("normal"),
    status: text("status").notNull(),
    requestHash: text("request_hash").notNull(),
    responseHash: text("response_hash").notNull().default(""),
    routeId: text("route_id").notNull().default(""),
    providerId: text("provider_id").notNull().default(""),
    providerLabel: text("provider_label").notNull().default(""),
    model: text("model").notNull().default(""),
    costTier: integer("cost_tier"),
    qualityTier: integer("quality_tier"),
    latencyMs: integer("latency_ms"),
    validatorState: text("validator_state").notNull().default("failed"),
    independentVerificationRouteId: text("independent_verification_route_id").notNull().default(""),
    independentVerificationState: text("independent_verification_state").notNull().default("not-requested"),
    attemptsJson: text("attempts_json").notNull().default("[]"),
    approvedFactRefsJson: text("approved_fact_refs_json").notNull().default("[]"),
    evidenceClaimIdsJson: text("evidence_claim_ids_json").notNull().default("[]"),
    sourceRefsJson: text("source_refs_json").notNull().default("[]"),
    outputJson: text("output_json").notNull().default("{}"),
    error: text("error").notNull().default(""),
    createdAt: text("created_at").notNull(),
    completedAt: text("completed_at").notNull(),
  },
  (table) => [
    index("internal_ai_job_run_workspace_time_idx").on(table.workspaceId, table.createdAt),
    index("internal_ai_job_run_business_time_idx").on(table.businessId, table.createdAt),
    index("internal_ai_job_run_program_time_idx").on(table.programId, table.createdAt),
    index("internal_ai_job_run_commitment_time_idx").on(table.commitmentId, table.createdAt),
    index("internal_ai_job_run_recipe_time_idx").on(table.recipeId, table.createdAt),
  ],
);

export const analysisArtifacts = sqliteTable(
  "analysis_artifacts",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    artifactType: text("artifact_type").notNull(),
    artifactVersion: integer("artifact_version").notNull().default(1),
    status: text("status").notNull().default("current"),
    evidenceHash: text("evidence_hash").notNull(),
    evidencePacketHash: text("evidence_packet_hash").notNull().default(""),
    compilerRunId: text("compiler_run_id").notNull().default(""),
    nextBestActionId: text("next_best_action_id").notNull().default(""),
    providerId: text("provider_id").notNull().default("deterministic"),
    model: text("model").notNull().default(""),
    sourceRef: text("source_ref").notNull().default(""),
    inputJson: text("input_json").notNull().default("{}"),
    outputJson: text("output_json").notNull().default("{}"),
    validationJson: text("validation_json").notNull().default("{}"),
    boundary: text("boundary").notNull().default(""),
    createdBy: text("created_by").notNull().default("system"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("analysis_artifact_business_type_time_idx").on(table.businessId, table.artifactType, table.updatedAt),
    index("analysis_artifact_workspace_time_idx").on(table.workspaceId, table.updatedAt),
    index("analysis_artifact_evidence_hash_idx").on(table.businessId, table.evidenceHash),
    uniqueIndex("analysis_artifact_identity_idx").on(
      table.businessId,
      table.artifactType,
      table.artifactVersion,
      table.evidenceHash,
      table.compilerRunId,
      table.providerId,
      table.model,
    ),
  ],
);

export const rc34SiteObservations = sqliteTable("site_observations", { id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull(), businessId: text("business_id").notNull(), runId: text("run_id").notNull(), source: text("source").notNull(), requestedUrl: text("requested_url").notNull(), finalUrl: text("final_url").notNull(), capturedAt: text("captured_at").notNull(), coverageRatio: real("coverage_ratio").notNull().default(0), pageCount: integer("page_count").notNull().default(0), observationJson: text("observation_json").notNull().default("{}"), createdAt: text("created_at").notNull() }, (table) => [index("rc34_site_obs_business_time_idx").on(table.businessId, table.capturedAt)]);
export const rc34AuditFindings = sqliteTable("audit_findings", { id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull(), businessId: text("business_id").notNull(), observationId: text("observation_id").notNull(), runId: text("run_id").notNull(), checkId: text("check_id").notNull(), state: text("state").notNull(), severity: text("severity").notNull(), affectedCount: integer("affected_count").notNull().default(0), evidenceRefsJson: text("evidence_refs_json").notNull().default("[]"), findingJson: text("finding_json").notNull().default("{}"), createdAt: text("created_at").notNull() });
export const rc34KeywordClusters = sqliteTable("keyword_clusters", { id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull(), businessId: text("business_id").notNull(), runId: text("run_id").notNull(), clusterId: text("cluster_id").notNull(), headTerm: text("head_term").notNull(), modifierClassesJson: text("modifier_classes_json").notNull().default("[]"), signalsJson: text("signals_json").notNull().default("{}"), measurementBoundaryJson: text("measurement_boundary_json").notNull().default("{}"), clusterJson: text("cluster_json").notNull().default("{}"), createdAt: text("created_at").notNull() });
export const rc34Opportunities = sqliteTable("opportunities", { id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull(), businessId: text("business_id").notNull(), runId: text("run_id").notNull(), opportunityId: text("opportunity_id").notNull(), type: text("type").notNull(), score: real("score").notNull(), priority: text("priority").notNull(), componentsJson: text("components_json").notNull().default("{}"), evidenceRefsJson: text("evidence_refs_json").notNull().default("[]"), precisionJson: text("precision_json").notNull().default("[]"), opportunityJson: text("opportunity_json").notNull().default("{}"), createdAt: text("created_at").notNull() });
export const rc34ImplementationPackages = sqliteTable("implementation_packages", { id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull(), businessId: text("business_id").notNull(), runId: text("run_id").notNull(), packageHash: text("package_hash").notNull(), packageText: text("package_text").notNull(), appendixJson: text("appendix_json").notNull().default("{}"), createdAt: text("created_at").notNull() });
export const rc34VerificationReceipts = sqliteTable("rc34_verification_receipts", { id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull(), businessId: text("business_id").notNull(), baselineRunId: text("baseline_run_id").notNull(), verifyRunId: text("verify_run_id").notNull(), receiptJson: text("receipt_json").notNull().default("{}"), receiptHash: text("receipt_hash").notNull(), createdAt: text("created_at").notNull() });

export const providerConnections = sqliteTable(
  "provider_connections",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    providerId: text("provider_id").notNull(),
    status: text("status").notNull().default("authorizing"),
    accessTokenEncrypted: text("access_token_encrypted").notNull().default(""),
    refreshTokenEncrypted: text("refresh_token_encrypted").notNull().default(""),
    accessTokenExpiresAt: text("access_token_expires_at"),
    scopesJson: text("scopes_json").notNull().default("[]"),
    tokenType: text("token_type").notNull().default("Bearer"),
    externalAccountId: text("external_account_id").notNull().default(""),
    externalLocationName: text("external_location_name").notNull().default(""),
    externalLocationLabel: text("external_location_label").notNull().default(""),
    lastError: text("last_error").notNull().default(""),
    connectedBy: text("connected_by").notNull().default(""),
    connectedAt: text("connected_at"),
    refreshedAt: text("refreshed_at"),
    revokedAt: text("revoked_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("provider_connection_business_provider_idx").on(
      table.workspaceId,
      table.businessId,
      table.providerId,
    ),
    index("provider_connection_workspace_status_idx").on(
      table.workspaceId,
      table.status,
    ),
  ],
);

export const providerOauthStates = sqliteTable(
  "provider_oauth_states",
  {
    id: text("id").primaryKey(),
    stateHash: text("state_hash").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    providerId: text("provider_id").notNull(),
    redirectUri: text("redirect_uri").notNull(),
    expiresAt: text("expires_at").notNull(),
    consumedAt: text("consumed_at"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("provider_oauth_state_hash_idx").on(table.stateHash),
    index("provider_oauth_state_expiry_idx").on(table.expiresAt),
  ],
);

export const providerMeasurements = sqliteTable(
  "provider_measurements",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    providerId: text("provider_id").notNull(),
    metric: text("metric").notNull(),
    value: real("value").notNull(),
    unit: text("unit").notNull(),
    periodStart: text("period_start").notNull(),
    periodEnd: text("period_end").notNull(),
    evidenceState: text("evidence_state").notNull(),
    source: text("source").notNull(),
    metadataJson: text("metadata_json").notNull().default("{}"),
    capturedAt: text("captured_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    index("provider_measurements_business_time_idx").on(
      table.businessId,
      table.capturedAt,
    ),
    index("provider_measurements_provider_metric_idx").on(
      table.providerId,
      table.metric,
    ),
    uniqueIndex("provider_measurements_period_idx").on(
      table.businessId,
      table.providerId,
      table.metric,
      table.periodStart,
      table.periodEnd,
    ),
  ],
);

export const usageEvents = sqliteTable(
  "usage_events",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id"),
    meter: text("meter").notNull(),
    quantity: integer("quantity").notNull().default(1),
    unitCost: real("unit_cost").notNull().default(0),
    totalCost: real("total_cost").notNull().default(0),
    source: text("source").notNull(),
    referenceId: text("reference_id").notNull().default(""),
    metadataJson: text("metadata_json").notNull().default("{}"),
    createdAt: createdAt(),
  },
  (table) => [
    index("usage_workspace_meter_time_idx").on(
      table.workspaceId,
      table.meter,
      table.createdAt,
    ),
    uniqueIndex("usage_reference_meter_idx").on(
      table.workspaceId,
      table.meter,
      table.referenceId,
    ),
  ],
);

export const deliveryJobs = sqliteTable(
  "delivery_jobs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    contentItemId: text("content_item_id").notNull(),
    contentRevisionId: text("content_revision_id"),
    campaignTaskId: text("campaign_task_id"),
    channel: text("channel").notNull(),
    status: text("status").notNull().default("awaiting_approval"),
    targetUrl: text("target_url").notNull().default(""),
    externalId: text("external_id").notNull().default(""),
    requestJson: text("request_json").notNull(),
    responseJson: text("response_json").notNull().default("{}"),
    error: text("error").notNull().default(""),
    approvedBy: text("approved_by").notNull().default(""),
    approvedAt: text("approved_at"),
    publishedAt: text("published_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("delivery_business_time_idx").on(
      table.businessId,
      table.createdAt,
    ),
    uniqueIndex("delivery_revision_channel_idx").on(
      table.contentRevisionId,
      table.channel,
    ),
  ],
);

export const businessProfileReviews = sqliteTable(
  "business_profile_reviews",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    providerReviewName: text("provider_review_name").notNull(),
    reviewId: text("review_id").notNull(),
    reviewerDisplayName: text("reviewer_display_name")
      .notNull()
      .default("Anonymous reviewer"),
    reviewerProfilePhotoUrl: text("reviewer_profile_photo_url")
      .notNull()
      .default(""),
    reviewerIsAnonymous: integer("reviewer_is_anonymous", {
      mode: "boolean",
    })
      .notNull()
      .default(false),
    starRating: integer("star_rating").notNull().default(0),
    comment: text("comment").notNull().default(""),
    reviewCreateTime: text("review_create_time").notNull(),
    reviewUpdateTime: text("review_update_time").notNull(),
    existingReplyComment: text("existing_reply_comment").notNull().default(""),
    existingReplyUpdateTime: text("existing_reply_update_time"),
    existingReplyState: text("existing_reply_state").notNull().default(""),
    existingReplyPolicyViolation: text("existing_reply_policy_violation")
      .notNull()
      .default(""),
    reviewReplyUrl: text("review_reply_url").notNull().default(""),
    source: text("source").notNull().default("Google Business Profile API"),
    evidenceHash: text("evidence_hash").notNull(),
    observedAt: text("observed_at").notNull(),
    expiresAt: text("expires_at").notNull(),
    draftComment: text("draft_comment").notNull().default(""),
    draftStatus: text("draft_status").notNull().default("not_prepared"),
    draftPayloadHash: text("draft_payload_hash").notNull().default(""),
    sourceReviewHash: text("source_review_hash").notNull().default(""),
    approvedBy: text("approved_by").notNull().default(""),
    approvedAt: text("approved_at"),
    publishedAt: text("published_at"),
    responseJson: text("response_json").notNull().default("{}"),
    error: text("error").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("business_profile_review_business_time_idx").on(
      table.businessId,
      table.reviewUpdateTime,
    ),
    index("business_profile_review_expiry_idx").on(table.expiresAt),
    uniqueIndex("business_profile_review_workspace_name_idx").on(
      table.workspaceId,
      table.providerReviewName,
    ),
  ],
);

export const outreachDrafts = sqliteTable(
  "outreach_drafts",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    authorityProspectId: text("authority_prospect_id").notNull(),
    authorityTargetId: text("authority_target_id"),
    publisherName: text("publisher_name").notNull(),
    publisherUrl: text("publisher_url").notNull(),
    contactChannel: text("contact_channel").notNull(),
    contactValue: text("contact_value").notNull().default(""),
    contentArtifactId: text("content_artifact_id"),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: text("status").notNull().default("draft"),
    approvalNote: text("approval_note").notNull().default(""),
    approvedBy: text("approved_by").notNull().default(""),
    approvedAt: text("approved_at"),
    sentAt: text("sent_at"),
    placementState: text("placement_state").notNull().default("not-claimed"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("outreach_business_time_idx").on(
      table.businessId,
      table.createdAt,
    ),
    index("outreach_content_artifact_idx").on(
      table.workspaceId,
      table.businessId,
      table.contentArtifactId,
    ),
  ],
);

export const subscriptions = sqliteTable(
  "subscriptions",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    providerCustomerId: text("provider_customer_id"),
    providerSubscriptionId: text("provider_subscription_id"),
    plan: text("plan").notNull(),
    status: text("status").notNull(),
    renewalAt: text("renewal_at"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("subscriptions_workspace_idx").on(table.workspaceId)],
);

export const productLicenses = sqliteTable(
  "product_licenses",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id"),
    email: text("email").notNull(),
    product: text("product").notNull(),
    status: text("status").notNull().default("active"),
    providerSessionId: text("provider_session_id").notNull(),
    providerCustomerId: text("provider_customer_id"),
    issuedAt: text("issued_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("product_license_session_idx").on(table.providerSessionId),
    index("product_license_email_product_idx").on(
      table.email,
      table.product,
      table.status,
    ),
  ],
);

export const dossierShares = sqliteTable(
  "dossier_shares",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    tokenHash: text("token_hash").notNull(),
    label: text("label").notNull().default("Client dossier"),
    permission: text("permission").notNull().default("view"),
    clientName: text("client_name").notNull().default(""),
    clientEmail: text("client_email").notNull().default(""),
    expiresAt: text("expires_at").notNull(),
    revokedAt: text("revoked_at"),
    revokedBy: text("revoked_by").notNull().default(""),
    revocationNote: text("revocation_note").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("dossier_share_token_idx").on(table.tokenHash),
    index("dossier_share_business_time_idx").on(
      table.businessId,
      table.createdAt,
    ),
  ],
);

export const dossierFeedback = sqliteTable(
  "dossier_feedback",
  {
    id: text("id").primaryKey(),
    shareId: text("share_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    decision: text("decision").notNull(),
    reviewerName: text("reviewer_name").notNull(),
    reviewerEmail: text("reviewer_email").notNull().default(""),
    note: text("note").notNull().default(""),
    identityState: text("identity_state")
      .notNull()
      .default("unverified-link-holder"),
    snapshotHash: text("snapshot_hash").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("dossier_feedback_business_time_idx").on(
      table.businessId,
      table.createdAt,
    ),
    index("dossier_feedback_share_time_idx").on(
      table.shareId,
      table.createdAt,
    ),
  ],
);

export const activityEvents = sqliteTable("activity_events", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  businessId: text("business_id"),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  detail: text("detail").notNull(),
  createdAt: createdAt(),
}, table => [index("website_review_budget_idx").on(table.workspaceId, table.createdAt, table.detail).where(sql`${table.action} = 'website.public-assessment'`), index("activity_event_created_idx").on(table.createdAt, table.id)]);

export const publicApiCredentials = sqliteTable(
  "public_api_credentials",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    name: text("name").notNull(),
    mode: text("mode").notNull().default("live"),
    secretHash: text("secret_hash").notNull(),
    secretFingerprint: text("secret_fingerprint").notNull(),
    tokenPrefix: text("token_prefix").notNull(),
    tokenLastFour: text("token_last_four").notNull(),
    scopesJson: text("scopes_json").notNull().default("[]"),
    businessScopeJson: text("business_scope_json").notNull().default('["*"]'),
    status: text("status").notNull().default("active"),
    rateLimitPerMinute: integer("rate_limit_per_minute").notNull().default(120),
    monthlyRequestQuota: integer("monthly_request_quota").notNull().default(10000),
    monthlyCostQuotaUnits: integer("monthly_cost_quota_units").notNull().default(25000),
    predecessorCredentialId: text("predecessor_credential_id").notNull().default(""),
    successorCredentialId: text("successor_credential_id").notNull().default(""),
    expiresAt: text("expires_at"),
    lastUsedAt: text("last_used_at"),
    rotatedAt: text("rotated_at"),
    revokedAt: text("revoked_at"),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("public_api_credential_secret_hash_idx").on(table.secretHash),
    index("public_api_credential_workspace_status_idx").on(
      table.workspaceId,
      table.status,
      table.updatedAt,
    ),
  ],
);

export const publicApiNonces = sqliteTable(
  "public_api_nonces",
  {
    id: text("id").primaryKey(),
    credentialId: text("credential_id").notNull(),
    nonceHash: text("nonce_hash").notNull(),
    requestTimestamp: text("request_timestamp").notNull(),
    expiresAt: text("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("public_api_nonce_credential_hash_idx").on(
      table.credentialId,
      table.nonceHash,
    ),
    index("public_api_nonce_expiry_idx").on(table.expiresAt),
  ],
);

export const publicApiIdempotencyRecords = sqliteTable(
  "public_api_idempotency_records",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    credentialId: text("credential_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    method: text("method").notNull(),
    path: text("path").notNull(),
    requestHash: text("request_hash").notNull(),
    state: text("state").notNull().default("processing"),
    leaseToken: text('lease_token').notNull().default(''),
    leaseExpiresAt: text('lease_expires_at'),
    responseStatus: integer("response_status"),
    responseHeadersJson: text("response_headers_json").notNull().default("{}"),
    responseBody: text("response_body").notNull().default(""),
    errorCode: text("error_code").notNull().default(""),
    expiresAt: text("expires_at").notNull(),
    completedAt: text("completed_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("public_api_idempotency_credential_key_idx").on(
      table.credentialId,
      table.idempotencyKey,
    ),
    index("public_api_idempotency_expiry_idx").on(table.expiresAt),
    index('public_api_idempotency_workspace_state_idx').on(table.workspaceId,table.state,table.updatedAt),
  ],
);

export const publicApiReceiptOutbox = sqliteTable('public_api_receipt_outbox', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  recordId: text('record_id').notNull(),
  auditJson: text('audit_json').notNull(),
  eventJson: text('event_json').notNull().default(''),
  state: text('state').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: text('next_attempt_at').notNull(),
  lastError: text('last_error').notNull().default(''),
  leaseToken: text('lease_token').notNull().default(''),
  leaseExpiresAt: text('lease_expires_at'),
  createdAt: createdAt(),
  updatedAt: text('updated_at').notNull(),
}, table => [
  uniqueIndex('public_api_receipt_record_idx').on(table.recordId),
  index('public_api_receipt_due_idx').on(table.state,table.nextAttemptAt),
  index('public_api_receipt_workspace_idx').on(table.workspaceId,table.updatedAt),
  check('public_api_receipt_attempts_nonnegative',sql`${table.attempts} >= 0`),
]);

export const publicApiRateWindows = sqliteTable(
  "public_api_rate_windows",
  {
    id: text("id").primaryKey(),
    credentialId: text("credential_id").notNull(),
    windowStart: text("window_start").notNull(),
    requestCount: integer("request_count").notNull().default(0),
    costUnits: integer("cost_units").notNull().default(0),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("public_api_rate_credential_window_idx").on(
      table.credentialId,
      table.windowStart,
    ),
  ],
);

export const publicApiUsageMonthly = sqliteTable(
  "public_api_usage_monthly",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    credentialId: text("credential_id").notNull(),
    periodStart: text("period_start").notNull(),
    requestCount: integer("request_count").notNull().default(0),
    costUnits: integer("cost_units").notNull().default(0),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("public_api_usage_credential_period_idx").on(
      table.credentialId,
      table.periodStart,
    ),
    index("public_api_usage_workspace_period_idx").on(
      table.workspaceId,
      table.periodStart,
    ),
  ],
);

export const publicApiAuditEvents = sqliteTable(
  "public_api_audit_events",
  {
    id: text("id").primaryKey(),
    requestId: text("request_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    credentialId: text("credential_id").notNull(),
    businessId: text("business_id"),
    actor: text("actor").notNull(),
    method: text("method").notNull(),
    path: text("path").notNull(),
    requiredScope: text("required_scope").notNull(),
    outcome: text("outcome").notNull(),
    statusCode: integer("status_code").notNull(),
    idempotencyKey: text("idempotency_key").notNull().default(""),
    requestHash: text("request_hash").notNull().default(""),
    ipHash: text("ip_hash").notNull().default(""),
    userAgent: text("user_agent").notNull().default(""),
    detail: text("detail").notNull().default(""),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("public_api_audit_request_idx").on(table.requestId),
    index("public_api_audit_workspace_time_idx").on(
      table.workspaceId,
      table.createdAt,
    ),
    index("public_api_audit_credential_time_idx").on(
      table.credentialId,
      table.createdAt,
    ),
  ],
);

export const webhookSubscriptions = sqliteTable(
  "webhook_subscriptions",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    name: text("name").notNull(),
    endpointUrl: text("endpoint_url").notNull(),
    eventTypesJson: text("event_types_json").notNull().default("[]"),
    status: text("status").notNull().default("active"),
    signingVersion: text("signing_version").notNull().default("v1"),
    secretEncrypted: text("secret_encrypted").notNull(),
    secretFingerprint: text("secret_fingerprint").notNull(),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    lastDeliveryAt: text("last_delivery_at"),
    lastDeliveryStatus: text("last_delivery_status").notNull().default("never"),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("webhook_subscription_workspace_status_idx").on(
      table.workspaceId,
      table.status,
      table.updatedAt,
    ),
  ],
);

export const webhookDeliveries = sqliteTable(
  "webhook_deliveries",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id"),
    subscriptionId: text("subscription_id").notNull(),
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    payloadJson: text("payload_json").notNull(),
    payloadHash: text("payload_hash").notNull(),
    status: text("status").notNull().default("queued"),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextAttemptAt: text("next_attempt_at"),
    leaseToken: text("lease_token").notNull().default(""),
    leaseExpiresAt: text("lease_expires_at"),
    lastHttpStatus: integer("last_http_status"),
    lastError: text("last_error").notNull().default(""),
    deliveredAt: text("delivered_at"),
    deadLetteredAt: text("dead_lettered_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("webhook_delivery_subscription_event_idx").on(
      table.subscriptionId,
      table.eventId,
    ),
    index("webhook_delivery_due_idx").on(table.status, table.nextAttemptAt),
    index("webhook_delivery_lease_idx").on(table.status, table.leaseExpiresAt),
    index("webhook_delivery_workspace_time_idx").on(
      table.workspaceId,
      table.createdAt,
    ),
  ],
);

export const webhookDeliveryAttempts = sqliteTable(
  "webhook_delivery_attempts",
  {
    id: text("id").primaryKey(),
    deliveryId: text("delivery_id").notNull(),
    subscriptionId: text("subscription_id").notNull(),
    attemptNumber: integer("attempt_number").notNull(),
    status: text("status").notNull(),
    httpStatus: integer("http_status"),
    durationMs: integer("duration_ms").notNull().default(0),
    error: text("error").notNull().default(""),
    attemptedAt: text("attempted_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("webhook_attempt_delivery_number_idx").on(
      table.deliveryId,
      table.attemptNumber,
    ),
    index("webhook_attempt_subscription_time_idx").on(
      table.subscriptionId,
      table.attemptedAt,
    ),
  ],
);

export const agencyBatches = sqliteTable(
  "agency_batches",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    operation: text("operation").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    requestedBusinessIdsJson: text("requested_business_ids_json")
      .notNull()
      .default("[]"),
    status: text("status").notNull().default("queued"),
    itemCount: integer("item_count").notNull().default(0),
    succeededCount: integer("succeeded_count").notNull().default(0),
    skippedCount: integer("skipped_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    cancelledCount: integer("cancelled_count").notNull().default(0),
    requestedBy: text("requested_by").notNull(),
    note: text("note").notNull().default(""),
    completedAt: text("completed_at"),
    cancelledAt: text("cancelled_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("agency_batch_workspace_idempotency_idx").on(
      table.workspaceId,
      table.idempotencyKey,
    ),
    index("agency_batch_workspace_status_time_idx").on(
      table.workspaceId,
      table.status,
      table.updatedAt,
    ),
  ],
);

export const agencyBatchItems = sqliteTable(
  "agency_batch_items",
  {
    id: text("id").primaryKey(),
    batchId: text("batch_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    operation: text("operation").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull().default("queued"),
    attemptCount: integer("attempt_count").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    nextAttemptAt: text("next_attempt_at"),
    leaseToken: text("lease_token").notNull().default(""),
    leaseExpiresAt: text("lease_expires_at"),
    resultJson: text("result_json").notNull().default("{}"),
    lastError: text("last_error").notNull().default(""),
    completedAt: text("completed_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("agency_batch_item_batch_business_idx").on(
      table.batchId,
      table.businessId,
    ),
    uniqueIndex("agency_batch_item_idempotency_idx").on(table.idempotencyKey),
    index("agency_batch_item_due_idx").on(
      table.status,
      table.nextAttemptAt,
    ),
    index("agency_batch_item_lease_idx").on(
      table.status,
      table.leaseExpiresAt,
    ),
    index("agency_batch_item_workspace_time_idx").on(
      table.workspaceId,
      table.updatedAt,
    ),
  ],
);

export const agencyAttentionStates = sqliteTable(
  "agency_attention_states",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    attentionKey: text("attention_key").notNull(),
    state: text("state").notNull().default("active"),
    snoozedUntil: text("snoozed_until"),
    note: text("note").notNull().default(""),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("agency_attention_workspace_key_idx").on(
      table.workspaceId,
      table.attentionKey,
    ),
    index("agency_attention_workspace_state_time_idx").on(
      table.workspaceId,
      table.state,
      table.updatedAt,
    ),
    index("agency_attention_workspace_snooze_idx").on(
      table.workspaceId,
      table.snoozedUntil,
    ),
  ],
);

export const productionCertificationRuns = sqliteTable(
  "production_certification_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    releaseVersion: text("release_version").notNull(),
    status: text("status").notNull().default("running"),
    passiveJson: text("passive_json").notNull().default("{}"),
    activeJson: text("active_json").notNull().default("{}"),
    queueObservedAt: text("queue_observed_at"),
    workflowObservedAt: text("workflow_observed_at"),
    workflowInstanceId: text("workflow_instance_id").notNull().default(""),
    lastError: text("last_error").notNull().default(""),
    requestedBy: text("requested_by").notNull().default(""),
    startedAt: text("started_at").notNull(),
    completedAt: text("completed_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("production_certification_workspace_time_idx").on(
      table.workspaceId,
      table.startedAt,
    ),
    index("production_certification_status_time_idx").on(
      table.status,
      table.updatedAt,
    ),
  ],
);

export const businessLifecycleProfiles = sqliteTable(
  "business_lifecycle_profiles",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    mode: text("mode").notNull().default("unclassified"),
    stage: text("stage").notNull().default("new"),
    evidenceBoundary: text("evidence_boundary")
      .notNull()
      .default("public-only"),
    contactName: text("contact_name").notNull().default(""),
    contactEmail: text("contact_email").notNull().default(""),
    assignedTo: text("assigned_to").notNull().default(""),
    nextAction: text("next_action").notNull().default(""),
    nextActionAt: text("next_action_at"),
    source: text("source").notNull().default("operator"),
    convertedAt: text("converted_at"),
    convertedBy: text("converted_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("business_lifecycle_business_idx").on(table.businessId),
    index("business_lifecycle_workspace_mode_stage_idx").on(
      table.workspaceId,
      table.mode,
      table.stage,
      table.updatedAt,
    ),
  ],
);

export const agencyServiceCatalogItems = sqliteTable(
  "agency_service_catalog_items",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    status: text("status").notNull().default("active"),
    currency: text("currency").notNull().default("EUR"),
    priceType: text("price_type").notNull().default("custom"),
    amount: real("amount"),
    billingCadence: text("billing_cadence").notNull().default("one-time"),
    deliverablesJson: text("deliverables_json").notNull().default("[]"),
    eligibilityJson: text("eligibility_json").notNull().default("{}"),
    createdBy: text("created_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("agency_service_catalog_workspace_code_idx").on(
      table.workspaceId,
      table.code,
    ),
    index("agency_service_catalog_workspace_status_idx").on(
      table.workspaceId,
      table.status,
      table.updatedAt,
    ),
  ],
);

export const agencyProposals = sqliteTable(
  "agency_proposals",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    proposalNumber: text("proposal_number").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    status: text("status").notNull().default("draft"),
    audienceMode: text("audience_mode").notNull().default("prospect"),
    evidenceBoundary: text("evidence_boundary")
      .notNull()
      .default("prospect-public-only"),
    title: text("title").notNull(),
    clientName: text("client_name").notNull().default(""),
    clientEmail: text("client_email").notNull().default(""),
    currency: text("currency").notNull().default("EUR"),
    serviceLinesJson: text("service_lines_json").notNull().default("[]"),
    opportunityLinesJson: text("opportunity_lines_json")
      .notNull()
      .default("[]"),
    evidenceSnapshotJson: text("evidence_snapshot_json")
      .notNull()
      .default("[]"),
    pricingJson: text("pricing_json").notNull().default("{}"),
    expectedValueJson: text("expected_value_json").notNull().default("{}"),
    snapshotHash: text("snapshot_hash").notNull(),
    terms: text("terms").notNull().default(""),
    validUntil: text("valid_until").notNull(),
    shareTokenHash: text("share_token_hash"),
    shareExpiresAt: text("share_expires_at"),
    sentAt: text("sent_at"),
    acceptedAt: text("accepted_at"),
    declinedAt: text("declined_at"),
    withdrawnAt: text("withdrawn_at"),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("agency_proposal_workspace_idempotency_idx").on(
      table.workspaceId,
      table.idempotencyKey,
    ),
    uniqueIndex("agency_proposal_workspace_number_idx").on(
      table.workspaceId,
      table.proposalNumber,
    ),
    uniqueIndex("agency_proposal_share_token_idx").on(table.shareTokenHash),
    index("agency_proposal_business_status_time_idx").on(
      table.businessId,
      table.status,
      table.updatedAt,
    ),
    index("agency_proposal_workspace_status_time_idx").on(
      table.workspaceId,
      table.status,
      table.updatedAt,
    ),
  ],
);

export const agencyProposalResponses = sqliteTable(
  "agency_proposal_responses",
  {
    id: text("id").primaryKey(),
    proposalId: text("proposal_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    decision: text("decision").notNull(),
    proposalSnapshotHash: text("proposal_snapshot_hash").notNull(),
    reviewerName: text("reviewer_name").notNull().default(""),
    reviewerEmail: text("reviewer_email").notNull().default(""),
    note: text("note").notNull().default(""),
    source: text("source").notNull().default("shared-proposal"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("agency_proposal_response_proposal_idx").on(table.proposalId),
    index("agency_proposal_response_workspace_time_idx").on(
      table.workspaceId,
      table.createdAt,
    ),
  ],
);

export const agencyOrderPortals = sqliteTable(
  "agency_order_portals",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull().default("draft"),
    headline: text("headline").notNull(),
    introduction: text("introduction").notNull().default(""),
    catalogItemIdsJson: text("catalog_item_ids_json").notNull().default("[]"),
    defaultCountry: text("default_country").notNull().default("Lithuania"),
    shareTokenHash: text("share_token_hash"),
    validUntil: text("valid_until").notNull(),
    activatedAt: text("activated_at"),
    revokedAt: text("revoked_at"),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("agency_order_portal_share_token_idx").on(
      table.shareTokenHash,
    ),
    index("agency_order_portal_workspace_status_idx").on(
      table.workspaceId,
      table.status,
      table.updatedAt,
    ),
  ],
);

export const agencyOrderRequests = sqliteTable(
  "agency_order_requests",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    portalId: text("portal_id").notNull(),
    publicReference: text("public_reference").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    status: text("status").notNull().default("new"),
    linkedBusinessId: text("linked_business_id"),
    qualificationRunId: text("qualification_run_id"),
    proposalId: text("proposal_id"),
    contactName: text("contact_name").notNull(),
    contactEmail: text("contact_email").notNull(),
    contactPhone: text("contact_phone").notNull().default(""),
    businessName: text("business_name").notNull(),
    category: text("category").notNull(),
    city: text("city").notNull(),
    country: text("country").notNull(),
    website: text("website").notNull().default(""),
    goal: text("goal").notNull(),
    budgetAmount: real("budget_amount"),
    budgetCurrency: text("budget_currency").notNull().default("EUR"),
    budgetCadence: text("budget_cadence").notNull().default("unknown"),
    autonomyPreference: text("autonomy_preference")
      .notNull()
      .default("approve-before-changes"),
    selectedServiceIdsJson: text("selected_service_ids_json")
      .notNull()
      .default("[]"),
    intakeSnapshotJson: text("intake_snapshot_json").notNull(),
    intakeHash: text("intake_hash").notNull(),
    consentVersion: text("consent_version").notNull(),
    source: text("source").notNull().default("public-order-portal"),
    submittedAt: text("submitted_at").notNull(),
    linkedAt: text("linked_at"),
    linkedBy: text("linked_by").notNull().default(""),
    proposalAt: text("proposal_at"),
    closedAt: text("closed_at"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("agency_order_request_portal_idempotency_idx").on(
      table.portalId,
      table.idempotencyKey,
    ),
    uniqueIndex("agency_order_request_reference_idx").on(
      table.publicReference,
    ),
    index("agency_order_request_workspace_status_idx").on(
      table.workspaceId,
      table.status,
      table.updatedAt,
    ),
    index("agency_order_request_business_idx").on(
      table.linkedBusinessId,
      table.updatedAt,
    ),
  ],
);

export const agencyOrderQualificationRuns = sqliteTable(
  "agency_order_qualification_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    orderRequestId: text("order_request_id").notNull(),
    businessId: text("business_id"),
    engineVersion: text("engine_version").notNull(),
    inputHash: text("input_hash").notNull(),
    outcome: text("outcome").notNull(),
    serviceResultsJson: text("service_results_json").notNull().default("[]"),
    recommendedServiceIdsJson: text("recommended_service_ids_json")
      .notNull()
      .default("[]"),
    missingPrerequisitesJson: text("missing_prerequisites_json")
      .notNull()
      .default("[]"),
    proposalReady: integer("proposal_ready", { mode: "boolean" })
      .notNull()
      .default(false),
    qualificationHash: text("qualification_hash").notNull(),
    boundary: text("boundary").notNull(),
    createdBy: text("created_by").notNull().default("system"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("agency_order_qualification_request_input_idx").on(
      table.orderRequestId,
      table.inputHash,
    ),
    index("agency_order_qualification_workspace_outcome_idx").on(
      table.workspaceId,
      table.outcome,
      table.createdAt,
    ),
  ],
);

export const resourceAllocationScenarios = sqliteTable(
  "resource_allocation_scenarios",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    strategyCompilerRunId: text("strategy_compiler_run_id").notNull().default(""),
    scenarioHash: text("scenario_hash").notNull(),
    goal: text("goal").notNull().default("balanced"),
    horizonDays: integer("horizon_days").notNull().default(30),
    budgetAmount: real("budget_amount"),
    budgetCurrency: text("budget_currency").notNull().default("EUR"),
    availableHours: real("available_hours"),
    maxActions: integer("max_actions"),
    inputJson: text("input_json").notNull().default("{}"),
    resultJson: text("result_json").notNull().default("{}"),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("resource_allocation_scenario_hash_idx").on(table.workspaceId, table.businessId, table.scenarioHash),
    index("resource_allocation_business_time_idx").on(table.businessId, table.createdAt),
    index("resource_allocation_run_time_idx").on(table.strategyCompilerRunId, table.createdAt),
  ],
);

export const businessOutcomeReceipts = sqliteTable(
  "business_outcome_receipts",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    eventType: text("event_type").notNull(),
    status: text("status").notNull().default("active"),
    quantity: integer("quantity").notNull().default(1),
    amount: real("amount"),
    currency: text("currency").notNull().default("EUR"),
    sourceType: text("source_type").notNull(),
    sourceSystem: text("source_system").notNull(),
    provenance: text("provenance").notNull(),
    sourceEventIdHash: text("source_event_id_hash").notNull().default(""),
    idempotencyHash: text("idempotency_hash").notNull(),
    journeyHash: text("journey_hash").notNull().default(""),
    subjectHash: text("subject_hash").notNull().default(""),
    service: text("service").notNull().default(""),
    channel: text("channel").notNull().default(""),
    relatedActionId: text("related_action_id").notNull().default(""),
    relatedExperimentId: text("related_experiment_id").notNull().default(""),
    association: text("association").notNull().default("unattributed"),
    note: text("note").notNull().default(""),
    metadataJson: text("metadata_json").notNull().default("{}"),
    receiptHash: text("receipt_hash").notNull(),
    occurredAt: text("occurred_at").notNull(),
    recordedBy: text("recorded_by").notNull(),
    recordedAt: text("recorded_at").notNull(),
    voidedAt: text("voided_at"),
    voidedBy: text("voided_by").notNull().default(""),
    voidReason: text("void_reason").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("business_outcome_receipt_hash_idx").on(table.receiptHash),
    uniqueIndex("business_outcome_idempotency_idx").on(table.workspaceId, table.businessId, table.idempotencyHash),
    index("business_outcome_business_time_idx").on(table.businessId, table.occurredAt),
    index("business_outcome_business_type_time_idx").on(table.businessId, table.eventType, table.occurredAt),
    index("business_outcome_action_time_idx").on(table.relatedActionId, table.occurredAt),
    index("business_outcome_experiment_time_idx").on(table.relatedExperimentId, table.occurredAt),
  ],
);

export const businessOutcomeReceiptEvents = sqliteTable(
  "business_outcome_receipt_events",
  {
    id: text("id").primaryKey(),
    receiptId: text("receipt_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    event: text("event").notNull(),
    actor: text("actor").notNull(),
    detail: text("detail").notNull().default(""),
    payloadJson: text("payload_json").notNull().default("{}"),
    createdAt: createdAt(),
  },
  (table) => [
    index("business_outcome_receipt_event_receipt_time_idx").on(table.receiptId, table.createdAt),
    index("business_outcome_receipt_event_business_time_idx").on(table.businessId, table.createdAt),
  ],
);

export const privacyAnalyticsEvents = sqliteTable(
  "privacy_analytics_events",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    sessionHash: text("session_hash").notNull(),
    eventName: text("event_name").notNull(),
    path: text("path").notNull().default("/"),
    referrerHost: text("referrer_host").notNull().default(""),
    metadataJson: text("metadata_json").notNull().default("{}"),
    consentState: text("consent_state").notNull().default("granted"),
    occurredAt: text("occurred_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    index("privacy_analytics_business_time_idx").on(
      table.businessId,
      table.occurredAt,
    ),
    index("privacy_analytics_workspace_time_idx").on(
      table.workspaceId,
      table.occurredAt,
    ),
  ],
);


// ---------------------------------------------------------------------------
// Content & Sales Intelligence (CSI-01)
// ---------------------------------------------------------------------------
export const voiceProfiles = sqliteTable(
  "voice_profiles",
  {
    id: text("id").primaryKey(),
    profileKey: text("profile_key").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id"),
    scope: text("scope").notNull(),
    language: text("language").notNull(),
    version: integer("version").notNull(),
    profileJson: text("profile_json").notNull().default("{}"),
    sourceArtifactIdsJson: text("source_artifact_ids_json").notNull().default("[]"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("voice_profile_key_version_idx").on(table.workspaceId, table.profileKey, table.version),
    index("voice_profile_workspace_business_idx").on(table.workspaceId, table.businessId, table.scope, table.updatedAt),
    index("voice_profile_workspace_language_idx").on(table.workspaceId, table.scope, table.language, table.updatedAt),
  ],
);

export const contentIntelligenceArtifacts = sqliteTable(
  "content_intelligence_artifacts",
  {
    id: text("id").primaryKey(),
    artifactKey: text("artifact_key").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    artifactType: text("artifact_type").notNull(),
    sourceEntityType: text("source_entity_type").notNull(),
    sourceEntityId: text("source_entity_id"),
    revision: integer("revision").notNull(),
    status: text("status").notNull(),
    briefId: text("brief_id").notNull(),
    briefJson: text("brief_json").notNull().default("{}"),
    title: text("title").notNull().default(""),
    subject: text("subject"),
    bodyText: text("body_text").notNull().default(""),
    bodyHtml: text("body_html"),
    evidenceIdsJson: text("evidence_ids_json").notNull().default("[]"),
    opportunityIdsJson: text("opportunity_ids_json").notNull().default("[]"),
    actionIdsJson: text("action_ids_json").notNull().default("[]"),
    claimReferenceIdsJson: text("claim_reference_ids_json").notNull().default("[]"),
    protectedSpanIdsJson: text("protected_span_ids_json").notNull().default("[]"),
    voiceProfileId: text("voice_profile_id"),
    qualityReportId: text("quality_report_id"),
    generatorModel: text("generator_model").notNull(),
    validatorModel: text("validator_model"),
    createdAt: createdAt(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("content_intelligence_artifact_revision_idx").on(table.workspaceId, table.artifactKey, table.revision),
    index("content_intelligence_artifact_business_type_idx").on(table.workspaceId, table.businessId, table.artifactType, table.updatedAt),
    index("content_intelligence_artifact_status_idx").on(table.workspaceId, table.businessId, table.status, table.updatedAt),
  ],
);

export const contentClaimReferences = sqliteTable(
  "content_claim_references",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    artifactId: text("artifact_id").notNull(),
    claimClass: text("claim_class").notNull(),
    claimText: text("claim_text").notNull(),
    evidenceIdsJson: text("evidence_ids_json").notNull().default("[]"),
    canonicalClaimIdsJson: text("canonical_claim_ids_json").notNull().default("[]"),
    status: text("status").notNull(),
    confidence: real("confidence"),
    resolution: text("resolution").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("content_claim_artifact_idx").on(table.workspaceId, table.businessId, table.artifactId, table.createdAt),
    index("content_claim_status_idx").on(table.workspaceId, table.businessId, table.status, table.createdAt),
  ],
);

export const contentQualityRuns = sqliteTable(
  "content_quality_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    artifactId: text("artifact_id").notNull(),
    evaluatorVersion: text("evaluator_version").notNull(),
    state: text("state").notNull(),
    specificityScore: real("specificity_score").notNull(),
    voiceMatchScore: real("voice_match_score"),
    evidenceCoverage: real("evidence_coverage"),
    unsupportedClaimCount: integer("unsupported_claim_count").notNull().default(0),
    protectedSpanViolationCount: integer("protected_span_violation_count").notNull().default(0),
    genericSentenceCount: integer("generic_sentence_count").notNull().default(0),
    repetitionFindingCount: integer("repetition_finding_count").notNull().default(0),
    manipulationRiskFindingCount: integer("manipulation_risk_finding_count").notNull().default(0),
    reportJson: text("report_json").notNull().default("{}"),
    evaluatedAt: text("evaluated_at").notNull(),
  },
  (table) => [
    index("content_quality_artifact_idx").on(table.workspaceId, table.businessId, table.artifactId, table.evaluatedAt),
    index("content_quality_state_idx").on(table.workspaceId, table.businessId, table.state, table.evaluatedAt),
  ],
);

export const contentPerformanceObservations = sqliteTable(
  "content_performance_observations",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    artifactId: text("artifact_id").notNull(),
    outcomeType: text("outcome_type").notNull(),
    valueNumeric: real("value_numeric"),
    valueText: text("value_text"),
    measured: integer("measured", { mode: "boolean" }).notNull().default(false),
    evidenceIdsJson: text("evidence_ids_json").notNull().default("[]"),
    sourceKind: text("source_kind").notNull().default("system"),
    sourceRef: text("source_ref"),
    unit: text("unit"),
    windowStart: text("window_start"),
    windowEnd: text("window_end"),
    experimentId: text("experiment_id"),
    verificationReceiptId: text("verification_receipt_id"),
    verified: integer("verified", { mode: "boolean" }).notNull().default(false),
    observedAt: text("observed_at").notNull(),
  },
  (table) => [
    index("content_performance_artifact_idx").on(table.workspaceId, table.businessId, table.artifactId, table.observedAt),
    index("content_performance_outcome_idx").on(table.workspaceId, table.businessId, table.outcomeType, table.observedAt),
    index("content_performance_experiment_idx").on(table.workspaceId, table.businessId, table.experimentId, table.observedAt),
    index("content_performance_source_idx").on(table.workspaceId, table.businessId, table.sourceKind, table.observedAt),
  ],
);

export const contentLearningRecords = sqliteTable(
  "content_learning_records",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    artifactId: text("artifact_id").notNull(),
    experimentId: text("experiment_id"),
    subjectKind: text("subject_kind").notNull(),
    subjectKey: text("subject_key").notNull(),
    outcome: text("outcome").notNull(),
    mode: text("mode").notNull(),
    confidence: real("confidence"),
    evidenceIdsJson: text("evidence_ids_json").notNull().default("[]"),
    detailJson: text("detail_json").notNull().default("{}"),
    idempotencyKey: text("idempotency_key").notNull(),
    boundary: text("boundary").notNull(),
    recordedAt: text("recorded_at").notNull(),
  },
  (table) => [
    uniqueIndex("content_learning_idempotency_idx").on(table.workspaceId, table.idempotencyKey),
    index("content_learning_artifact_idx").on(table.workspaceId, table.businessId, table.artifactId, table.recordedAt),
    index("content_learning_subject_idx").on(table.workspaceId, table.businessId, table.subjectKind, table.subjectKey, table.recordedAt),
  ],
);

export const contentExperimentLinks = sqliteTable(
  "content_experiment_links",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    experimentId: text("experiment_id").notNull(),
    controlArtifactId: text("control_artifact_id").notNull(),
    variantArtifactId: text("variant_artifact_id").notNull(),
    artifactType: text("artifact_type").notNull(),
    primaryMetric: text("primary_metric").notNull(),
    measurementContractJson: text("measurement_contract_json").notNull().default("{}"),
    status: text("status").notNull().default("prepared"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("content_experiment_id_idx").on(table.workspaceId, table.experimentId),
    index("content_experiment_business_idx").on(table.workspaceId, table.businessId, table.artifactType, table.createdAt),
  ],
);

/* CSI-15 — server-side persistence for the RC36–RC40 kernel, persisted
   intelligence schedules, and immutable generic artifact versions. These
   tables complement (not replace) the typed application tables above. */
export const growthKernelEntities = sqliteTable(
  "growth_kernel_entities",
  {
    rowId: text("row_id").primaryKey(),
    collection: text("collection").notNull(),
    entityId: text("entity_id").notNull(),
    workspaceId: text("workspace_id"),
    businessId: text("business_id"),
    entityJson: text("entity_json").notNull(),
    appendOnly: integer("append_only").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("growth_kernel_entity_idx").on(table.collection, table.entityId),
    index("growth_kernel_workspace_idx").on(table.workspaceId, table.collection, table.updatedAt),
    index("growth_kernel_business_idx").on(table.workspaceId, table.businessId, table.collection, table.updatedAt),
  ],
);

export const intelligenceSchedules = sqliteTable(
  "intelligence_schedules",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id"),
    scheduleType: text("schedule_type").notNull(),
    cadence: text("cadence").notNull(),
    enabled: integer("enabled").notNull().default(1),
    configJson: text("config_json").notNull().default("{}"),
    lastRunAt: text("last_run_at"),
    nextRunAt: text("next_run_at").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("intelligence_schedule_due_idx").on(table.enabled, table.nextRunAt),
    index("intelligence_schedule_business_idx").on(table.workspaceId, table.businessId, table.scheduleType),
  ],
);

export const growthArtifactVersions = sqliteTable(
  "growth_artifact_versions",
  {
    id: text("id").primaryKey(),
    artifactKey: text("artifact_key").notNull(),
    version: integer("version").notNull(),
    workspaceId: text("workspace_id").notNull(),
    businessId: text("business_id").notNull(),
    category: text("category").notNull(),
    name: text("name").notNull(),
    path: text("path").notNull(),
    contentType: text("content_type").notNull(),
    contentJson: text("content_json").notNull(),
    evidenceRefsJson: text("evidence_refs_json").notNull().default("[]"),
    createdByJson: text("created_by_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("growth_artifact_version_idx").on(table.workspaceId, table.artifactKey, table.version),
    index("growth_artifact_business_idx").on(table.workspaceId, table.businessId, table.category, table.createdAt),
  ],
);

/** Durable reservations, provider receipts and client delivery state. */
export const operationReservations = sqliteTable('operation_reservations', {
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),businessId:text('business_id').notNull(),meter:text('meter').notNull(),operationKey:text('operation_key').notNull(),
  quantity:integer('quantity').notNull().default(1),reservedCost:real('reserved_cost').notNull().default(0),actualCost:real('actual_cost').notNull().default(0),
  state:text('state').notNull().default('reserved'),leaseToken:text('lease_token').notNull(),periodStart:text('period_start').notNull(),expiresAt:text('expires_at').notNull(),updatedAt:text('updated_at').notNull(),
},table=>[uniqueIndex('operation_reservation_key_idx').on(table.workspaceId,table.meter,table.operationKey),index('operation_reservation_quota_idx').on(table.workspaceId,table.meter,table.state,table.expiresAt)]);
export const engineOutbox = sqliteTable('engine_outbox', {
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),businessId:text('business_id').notNull(),kind:text('kind').notNull(),payloadJson:text('payload_json').notNull(),
  state:text('state').notNull().default('pending'),attempts:integer('attempts').notNull().default(0),nextAttemptAt:text('next_attempt_at').notNull(),leaseToken:text('lease_token').notNull().default(''),lastError:text('last_error').notNull().default(''),createdAt:createdAt(),updatedAt:text('updated_at').notNull(),
},table=>[index('engine_outbox_due_idx').on(table.state,table.nextAttemptAt)]);
export const stripeEventInbox=sqliteTable('stripe_event_inbox',{
  id:text('id').primaryKey(),eventType:text('event_type').notNull(),providerObjectId:text('provider_object_id').notNull(),providerCreatedAt:integer('provider_created_at').notNull(),payloadHash:text('payload_hash').notNull(),state:text('state').notNull(),receivedAt:text('received_at').notNull().$defaultFn(()=>new Date().toISOString()),processedAt:text('processed_at'),
});
export const billingObjectVersions=sqliteTable('billing_object_versions',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),providerCreatedAt:integer('provider_created_at').notNull(),terminal:integer('terminal').notNull().default(0),lastEventId:text('last_event_id').notNull(),updatedAt:text('updated_at').notNull(),
});
export const clientDeliveryReceipts=sqliteTable('client_delivery_receipts',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),businessId:text('business_id').notNull(),manifestHash:text('manifest_hash').notNull(),stage:text('stage').notNull(),state:text('state').notNull(),artifactKey:text('artifact_key').notNull().default(''),detailsJson:text('details_json').notNull(),actor:text('actor').notNull(),createdAt:createdAt(),
},table=>[index('client_delivery_business_idx').on(table.workspaceId,table.businessId,table.createdAt)]);

/** Delivery state augments immutable intake/research records; it never replaces them. */
export const deliveryProjects = sqliteTable('delivery_projects', {
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),projectKey:text('project_key').notNull(),
  revision:integer('revision').notNull().default(0),settingsJson:text('settings_json').notNull().default('{}'),
  portalVersion:integer('portal_version').notNull().default(1),portalRevoked:integer('portal_revoked',{mode:'boolean'}).notNull().default(false),
  lastCommandId:text('last_command_id').notNull().default(''),createdAt:createdAt(),updatedAt:text('updated_at').notNull(),
},t=>[uniqueIndex('delivery_project_workspace_key_idx').on(t.workspaceId,t.projectKey)]);
export const deliveryProjectEvents = sqliteTable('delivery_project_events', {
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),projectKey:text('project_key').notNull(),
  commandId:text('command_id').notNull(),commandHash:text('command_hash').notNull(),revision:integer('revision').notNull(),
  eventType:text('event_type').notNull(),payloadJson:text('payload_json').notNull(),actor:text('actor').notNull(),createdAt:createdAt(),
},t=>[uniqueIndex('delivery_event_command_idx').on(t.workspaceId,t.projectKey,t.commandId),index('delivery_event_project_idx').on(t.workspaceId,t.projectKey,t.revision)]);
export const deliveryProjectGrants = sqliteTable('delivery_project_grants', {
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),projectKey:text('project_key').notNull(),
  memberEmail:text('member_email').notNull(),capabilitiesJson:text('capabilities_json').notNull().default('[]'),expiresAt:text('expires_at'),
  updatedBy:text('updated_by').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[uniqueIndex('delivery_grant_member_idx').on(t.workspaceId,t.projectKey,t.memberEmail),index('delivery_grant_workspace_member_idx').on(t.workspaceId,t.memberEmail)]);

/** Program configurations the agency drafts per client intake (customer value engine). Ledgers never live here. */
export const engagementBlueprints = sqliteTable('engagement_blueprints', {
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),intakeId:text('intake_id').notNull(),
  businessType:text('business_type').notNull(),typeConfirmed:integer('type_confirmed').notNull().default(0),
  version:integer('version').notNull(),revision:integer('revision').notNull().default(1),
  configJson:text('config_json').notNull(),status:text('status').notNull().default('draft'),
  regulatedConfirmationJson:text('regulated_confirmation_json'),
  createdBy:text('created_by').notNull(),createdAt:createdAt(),updatedBy:text('updated_by').notNull(),updatedAt:text('updated_at').notNull(),
  approvedBy:text('approved_by'),approvedAt:text('approved_at'),
  exportedAt:text('exported_at'),exportHash:text('export_hash'),
},t=>[uniqueIndex('engagement_blueprint_version_idx').on(t.workspaceId,t.intakeId,t.version),index('engagement_blueprint_status_idx').on(t.workspaceId,t.intakeId,t.status)]);

// Scan archive (0078): every provider answer as a dated row; append-only. See lib/market-observations.ts.
export const marketObservations = sqliteTable('market_observations', {
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),scope:text('scope').notNull(),businessId:text('business_id'),
  requestHash:text('request_hash').notNull(),provider:text('provider').notNull(),endpoint:text('endpoint').notNull(),capability:text('capability').notNull(),
  adapterVersion:text('adapter_version').notNull(),subjectKind:text('subject_kind').notNull(),subjectKey:text('subject_key').notNull(),
  locationCode:text('location_code').notNull().default(''),language:text('language').notNull().default(''),device:text('device').notNull().default(''),
  requestJson:text('request_json').notNull(),status:text('status').notNull(),itemCount:integer('item_count').notNull().default(0),costUsd:real('cost_usd').notNull().default(0),
  taskId:text('task_id').notNull().default(''),rowsJson:text('rows_json').notNull().default('[]'),rawKey:text('raw_key'),rawSha256:text('raw_sha256'),
  source:text('source').notNull(),capturedAt:text('captured_at').notNull(),freshUntil:text('fresh_until').notNull(),createdAt:text('created_at').notNull(),
},t=>[index('market_observation_request_idx').on(t.workspaceId,t.requestHash,t.capturedAt),index('market_observation_subject_idx').on(t.workspaceId,t.subjectKind,t.subjectKey,t.capturedAt),
  index('market_observation_market_idx').on(t.workspaceId,t.locationCode,t.language,t.capability,t.capturedAt),index('market_observation_business_idx').on(t.workspaceId,t.businessId,t.capturedAt),
  uniqueIndex('market_observation_source_idx').on(t.workspaceId,t.source,t.requestHash)]);
export const observationUses = sqliteTable('observation_uses', {
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),businessId:text('business_id'),runId:text('run_id').notNull(),observationId:text('observation_id').notNull(),
  provider:text('provider').notNull(),capability:text('capability').notNull(),mode:text('mode').notNull(),costUsd:real('cost_usd').notNull().default(0),usedAt:text('used_at').notNull(),
},t=>[index('observation_use_run_idx').on(t.workspaceId,t.runId),index('observation_use_spend_idx').on(t.workspaceId,t.provider,t.usedAt),uniqueIndex('observation_use_once_idx').on(t.runId,t.observationId)]);

/** Business Case (engine M3): one persisted case per business; stage states are derived from these references. */
export const businessCases=sqliteTable('business_cases',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),businessId:text('business_id').notNull(),
  direction:text('direction').notNull().default(''),runtime:text('runtime').notNull().default('node'),
  selectionJson:text('selection_json').notNull().default('{"explicit":[],"existing":[]}'),
  assessmentArtifactId:text('assessment_artifact_id').notNull().default(''),assessmentEvidenceHash:text('assessment_evidence_hash').notNull().default(''),assessmentIdentityRef:text('assessment_identity_ref').notNull().default(''),
  proposalArtifactId:text('proposal_artifact_id').notNull().default(''),proposalEvidenceHash:text('proposal_evidence_hash').notNull().default(''),proposalIdentityRef:text('proposal_identity_ref').notNull().default(''),proposalSelectionHash:text('proposal_selection_hash').notNull().default(''),
  revision:integer('revision').notNull().default(1),createdBy:text('created_by').notNull(),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[uniqueIndex('business_case_business_idx').on(t.workspaceId,t.businessId),index('business_case_updated_idx').on(t.workspaceId,t.updatedAt)]);

/** Append-only receipts for accepted Business Case commands. */
export const businessCaseEvents=sqliteTable('business_case_events',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),caseId:text('case_id').notNull(),revision:integer('revision').notNull(),
  command:text('command').notNull(),actor:text('actor').notNull(),attribution:text('attribution').notNull().default('worker'),
  payloadHash:text('payload_hash').notNull(),payloadJson:text('payload_json').notNull().default('{}'),createdAt:text('created_at').notNull(),
},t=>[uniqueIndex('business_case_event_revision_idx').on(t.caseId,t.revision),index('business_case_event_workspace_idx').on(t.workspaceId,t.createdAt)]);

// Security hardening (migration 0081). Triggers that make the activity log append-only live in the migration.
export const publicRateLimits=sqliteTable('public_rate_limits',{
  bucketKey:text('bucket_key').notNull(),windowStart:text('window_start').notNull(),hits:integer('hits').notNull().default(0),expiresAt:text('expires_at').notNull(),
},t=>[primaryKey({columns:[t.bucketKey,t.windowStart]}),index('public_rate_limit_expiry_idx').on(t.expiresAt)]);
export const activityEventSeals=sqliteTable('activity_event_seals',{
  seq:integer('seq').primaryKey(),eventCount:integer('event_count').notNull(),firstCreatedAt:text('first_created_at').notNull(),lastCreatedAt:text('last_created_at').notNull(),
  eventsHash:text('events_hash').notNull(),previousHash:text('previous_hash').notNull(),sealHash:text('seal_hash').notNull(),sealedAt:text('sealed_at').notNull(),
});
export const activityEventChain=sqliteTable('activity_event_chain',{
  eventId:text('event_id').primaryKey(),sealSeq:integer('seal_seq').notNull(),
},t=>[index('activity_event_chain_seal_idx').on(t.sealSeq)]);

// Engine host (migration 0082, lib/engine-host.ts). Status checks and the guard triggers live in the migration.
export const engineCommandApprovals=sqliteTable('engine_command_approvals',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),businessId:text('business_id'),projectId:text('project_id'),
  scopeKey:text('scope_key').notNull(),commandId:text('command_id').notNull(),commandVersion:text('command_version').notNull(),inputDigest:text('input_digest').notNull(),
  risk:text('risk').notNull(),permissionsJson:text('permissions_json').notNull().default('[]'),status:text('status').notNull().default('pending'),
  requestedBy:text('requested_by').notNull(),decidedBy:text('decided_by').notNull().default(''),decisionNote:text('decision_note').notNull().default(''),
  expiresAt:text('expires_at').notNull(),decidedAt:text('decided_at'),createdAt:text('created_at').notNull(),
},t=>[index('engine_approval_binding_idx').on(t.workspaceId,t.scopeKey,t.commandId,t.commandVersion,t.inputDigest,t.status),index('engine_approval_workspace_idx').on(t.workspaceId,t.createdAt)]);
export const engineBudgets=sqliteTable('engine_budgets',{
  workspaceId:text('workspace_id').primaryKey(),perRunUsdMicros:integer('per_run_usd_micros').notNull(),periodTotalUsdMicros:integer('period_total_usd_micros').notNull(),
  updatedBy:text('updated_by').notNull().default(''),updatedAt:text('updated_at').notNull(),
});
export const engineBudgetReservations=sqliteTable('engine_budget_reservations',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),businessId:text('business_id'),scopeKey:text('scope_key').notNull(),
  reservationKey:text('reservation_key').notNull(),commandId:text('command_id').notNull(),costUsdMicros:integer('cost_usd_micros').notNull(),
  periodStart:text('period_start').notNull(),status:text('status').notNull().default('reserved'),createdBy:text('created_by').notNull(),createdAt:text('created_at').notNull(),
},t=>[uniqueIndex('engine_budget_reservation_key_idx').on(t.workspaceId,t.reservationKey),index('engine_budget_reservation_period_idx').on(t.workspaceId,t.periodStart,t.status)]);
export const engineRuns=sqliteTable('engine_runs',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),businessId:text('business_id'),projectId:text('project_id'),scopeKey:text('scope_key').notNull(),
  idempotencyKey:text('idempotency_key').notNull(),planId:text('plan_id').notNull(),planDigest:text('plan_digest').notNull(),taskDigest:text('task_digest').notNull(),
  planJson:text('plan_json').notNull(),state:text('state').notNull().default('queued'),resultsJson:text('results_json').notNull().default('[]'),
  requestedBy:text('requested_by').notNull(),leaseToken:text('lease_token').notNull().default(''),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
  startedAt:text('started_at'),completedAt:text('completed_at'),cancelledAt:text('cancelled_at'),
},t=>[uniqueIndex('engine_run_idempotency_idx').on(t.workspaceId,t.idempotencyKey),index('engine_run_scope_time_idx').on(t.workspaceId,t.scopeKey,t.updatedAt)]);
export const engineArtifacts=sqliteTable('engine_artifacts',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),businessId:text('business_id'),projectId:text('project_id'),scopeKey:text('scope_key').notNull(),
  kind:text('kind').notNull(),mediaType:text('media_type').notNull(),sha256:text('sha256').notNull(),sizeBytes:integer('size_bytes').notNull(),
  content:text('content').notNull(),createdBy:text('created_by').notNull(),createdAt:text('created_at').notNull(),
},t=>[index('engine_artifact_scope_idx').on(t.workspaceId,t.scopeKey,t.createdAt)]);
// Lead finder (drizzle/0083_lead_finder.sql): bulk business finding with source and licence per lead.
export const leadFinderRuns=sqliteTable('lead_finder_runs',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),source:text('source').notNull(),typeId:text('type_id').notNull().default(''),
  queryJson:text('query_json').notNull().default('{}'),queryText:text('query_text').notNull().default(''),endpoint:text('endpoint').notNull().default(''),
  status:text('status').notNull(),detail:text('detail').notNull().default(''),resultCount:integer('result_count').notNull().default(0),
  newCount:integer('new_count').notNull().default(0),truncated:integer('truncated').notNull().default(0),responseSha256:text('response_sha256').notNull().default(''),
  sourceTimestamp:text('source_timestamp').notNull().default(''),license:text('license').notNull().default(''),attribution:text('attribution').notNull().default(''),
  requestedBy:text('requested_by').notNull(),createdAt:text('created_at').notNull(),finishedAt:text('finished_at').notNull(),
},t=>[index('lead_finder_run_workspace_idx').on(t.workspaceId,t.createdAt)]);
export const leadFinderLeads=sqliteTable('lead_finder_leads',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),source:text('source').notNull(),sourceKey:text('source_key').notNull(),
  firstRunId:text('first_run_id').notNull(),lastRunId:text('last_run_id').notNull(),typeId:text('type_id').notNull().default(''),name:text('name').notNull(),
  category:text('category').notNull().default(''),address:text('address').notNull().default(''),city:text('city').notNull().default(''),
  postcode:text('postcode').notNull().default(''),country:text('country').notNull().default(''),phone:text('phone').notNull().default(''),
  email:text('email').notNull().default(''),website:text('website').notNull().default(''),linksJson:text('links_json').notNull().default('[]'),
  openingHours:text('opening_hours').notNull().default(''),lat:real('lat'),lon:real('lon'),sourceUrl:text('source_url').notNull().default(''),
  license:text('license').notNull().default(''),attribution:text('attribution').notNull().default(''),observedAt:text('observed_at').notNull(),
  tagsJson:text('tags_json').notNull().default('{}'),searchText:text('search_text').notNull().default(''),status:text('status').notNull().default('new'),businessId:text('business_id'),
  duplicateBusinessId:text('duplicate_business_id'),duplicateReason:text('duplicate_reason').notNull().default(''),
  siteState:text('site_state').notNull().default('not-checked'),siteJson:text('site_json').notNull().default('{}'),siteCheckedAt:text('site_checked_at'),
  decidedBy:text('decided_by').notNull().default(''),decidedAt:text('decided_at'),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[uniqueIndex('lead_finder_lead_source_idx').on(t.workspaceId,t.sourceKey),index('lead_finder_lead_status_idx').on(t.workspaceId,t.status,t.updatedAt),index('lead_finder_lead_run_idx').on(t.workspaceId,t.lastRunId)]);
export const leadFinderSiteChecks=sqliteTable('lead_finder_site_checks',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),leadId:text('lead_id').notNull(),requestedUrl:text('requested_url').notNull(),
  finalUrl:text('final_url').notNull().default(''),robotsStatus:integer('robots_status'),robotsRule:text('robots_rule').notNull().default(''),
  pageStatus:integer('page_status'),state:text('state').notNull(),detail:text('detail').notNull().default(''),factsJson:text('facts_json').notNull().default('{}'),
  contentSha256:text('content_sha256').notNull().default(''),checkedBy:text('checked_by').notNull(),checkedAt:text('checked_at').notNull(),
},t=>[index('lead_finder_site_check_time_idx').on(t.workspaceId,t.checkedAt),index('lead_finder_site_check_lead_idx').on(t.workspaceId,t.leadId,t.checkedAt)]);
// Voice desk (drizzle/0084_voice_desk.sql): shadow-mode call cases; recordings are never stored, reviews are append-only.
export const voiceDeskProfiles=sqliteTable('voice_desk_profiles',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),name:text('name').notNull(),vertical:text('vertical').notNull(),
  timezone:text('timezone').notNull().default('Europe/Vilnius'),hoursJson:text('hours_json').notNull().default('{}'),maxParty:integer('max_party').notNull().default(0),
  vocabularyJson:text('vocabulary_json').notNull().default('[]'),updatedBy:text('updated_by').notNull(),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[index('voice_desk_profile_workspace_idx').on(t.workspaceId,t.updatedAt)]);
export const voiceDeskCases=sqliteTable('voice_desk_cases',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),profileId:text('profile_id').notNull(),source:text('source').notNull(),
  language:text('language').notNull().default(''),transcript:text('transcript').notNull(),transcriptSha256:text('transcript_sha256').notNull(),
  audioSha256:text('audio_sha256').notNull().default(''),audioBytes:integer('audio_bytes').notNull().default(0),audioType:text('audio_type').notNull().default(''),
  sttRouteId:text('stt_route_id').notNull().default(''),sttProvider:text('stt_provider').notNull().default(''),sttModel:text('stt_model').notNull().default(''),
  readingJson:text('reading_json').notNull(),aiState:text('ai_state').notNull().default('not-requested'),aiJson:text('ai_json').notNull().default(''),
  status:text('status').notNull().default('new'),statusNote:text('status_note').notNull().default(''),calledBackAt:text('called_back_at'),
  createdBy:text('created_by').notNull(),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[index('voice_desk_case_workspace_idx').on(t.workspaceId,t.createdAt),index('voice_desk_case_status_idx').on(t.workspaceId,t.status,t.createdAt)]);
export const voiceDeskReviews=sqliteTable('voice_desk_reviews',{
  id:text('id').primaryKey(),workspaceId:text('workspace_id').notNull(),caseId:text('case_id').notNull(),field:text('field').notNull(),
  extracted:text('extracted').notNull().default(''),verdict:text('verdict').notNull(),corrected:text('corrected').notNull().default(''),
  critical:integer('critical').notNull().default(1),reviewedBy:text('reviewed_by').notNull(),createdAt:text('created_at').notNull(),
},t=>[index('voice_desk_review_case_idx').on(t.workspaceId,t.caseId,t.createdAt)]);

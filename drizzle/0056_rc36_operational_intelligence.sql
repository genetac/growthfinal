-- Migration 0056 — RC36 Operational Intelligence Layer (OIL)
-- Persists the RC36 entity model per the store adapter contract
-- (scout-oil-store.js ADAPTER_CONTRACT). Align table/column naming with the
-- repository-native conventions used by migrations 0001..0055 before applying;
-- the structure below is idempotent and additive only.
--
-- Ledger events are append-only: the trigger at the bottom rejects UPDATE/DELETE.

-- D1 migration runner owns the transaction.

-- ---------------------------------------------------------------------------
-- Businesses: persistent entities grown from scan evidence (digital twin owner)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc36_businesses (
  id                    TEXT PRIMARY KEY,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  identity              JSONB NOT NULL,            -- { name, displayName, category, segmentClass, primaryUrl, locale }
  legal                 JSONB,
  addresses             JSONB NOT NULL DEFAULT '[]',
  owners                JSONB NOT NULL DEFAULT '[]',
  contacts              JSONB NOT NULL DEFAULT '[]',
  website               JSONB,
  gbp                   JSONB,
  social                JSONB NOT NULL DEFAULT '[]',
  competitor_ids        JSONB NOT NULL DEFAULT '[]',
  keywords              JSONB NOT NULL DEFAULT '[]',
  scan_history          JSONB NOT NULL DEFAULT '[]', -- twin snapshots: [{ scanId, capturedAt, summaryHash, stateCounts }]
  opportunity_ids       JSONB NOT NULL DEFAULT '[]',
  action_ids            JSONB NOT NULL DEFAULT '[]',
  objective_ids         JSONB NOT NULL DEFAULT '[]',
  pipeline              JSONB NOT NULL,             -- { stage, stageHistory[] }
  commercial            JSONB NOT NULL,             -- { relationship, since, dealIds[] }
  evidence_refs         JSONB NOT NULL DEFAULT '[]',
  tags                  JSONB NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS rc36_businesses_stage_idx    ON rc36_businesses ((pipeline->>'stage'));
CREATE INDEX IF NOT EXISTS rc36_businesses_segment_idx  ON rc36_businesses ((identity->>'segmentClass'));

-- ---------------------------------------------------------------------------
-- Observations: the stored SiteObservation + audit + segmentPlan per scan
-- (business digital twin snapshots referenced by scan_history)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc36_observations (
  id            TEXT PRIMARY KEY,                  -- scanId
  business_id   TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  captured_at   TIMESTAMPTZ NOT NULL,
  final_url     TEXT NOT NULL,
  observation   JSONB NOT NULL,
  audit         JSONB,
  segment_plan  JSONB
);
CREATE INDEX IF NOT EXISTS rc36_observations_business_idx ON rc36_observations (business_id, captured_at);

-- ---------------------------------------------------------------------------
-- Opportunities: evidenced hypotheses (never created without evidence refs)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc36_opportunities (
  id             TEXT PRIMARY KEY,
  business_id    TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  detected_at    TIMESTAMPTZ NOT NULL,
  updated_at     TIMESTAMPTZ NOT NULL,
  source         JSONB NOT NULL,                   -- { type, segmentId, scanId, checkIds[] }
  title          TEXT NOT NULL,
  hypothesis     TEXT,
  evidence_refs  JSONB NOT NULL,                   -- enforced non-empty by the domain layer
  expected_impact JSONB,                           -- { primaryMetric, direction, estimatedLiftLow/High, basis, severity }
  effort         TEXT NOT NULL DEFAULT 'medium',
  confidence     NUMERIC(4,3) NOT NULL DEFAULT 0.5,
  status         TEXT NOT NULL DEFAULT 'OPEN'
                 CHECK (status IN ('OPEN','PLANNED','IN_PROGRESS','ACTIONED','REALIZED','DISMISSED','INVALIDATED')),
  dismissal_reason  TEXT,
  invalidation_reason TEXT,
  action_ids     JSONB NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS rc36_opportunities_business_idx ON rc36_opportunities (business_id, status);

-- ---------------------------------------------------------------------------
-- GrowthActions: verifiable execution units (spec + acceptance + lifecycle)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc36_growth_actions (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  opportunity_id       TEXT REFERENCES rc36_opportunities(id) ON DELETE SET NULL,
  type                TEXT NOT NULL DEFAULT 'other',
  title               TEXT NOT NULL,
  priority            INT NOT NULL DEFAULT 3,
  expected_impact     JSONB,
  effort              TEXT NOT NULL DEFAULT 'medium',
  confidence          NUMERIC(4,3) NOT NULL DEFAULT 0.5,
  depends_on          JSONB NOT NULL DEFAULT '[]',
  implementation_spec JSONB NOT NULL,               -- { summary, steps[], segmentId, promptRef }
  required_facts      JSONB NOT NULL DEFAULT '[]',  -- [{ label, requiredFor, blocking, state, value }]
  acceptance_criteria JSONB NOT NULL,              -- [{ id, statement, method, field, expect, manual }]
  owner               TEXT NOT NULL DEFAULT 'operator',
  status              TEXT NOT NULL DEFAULT 'PROPOSED'
                        CHECK (status IN ('PROPOSED','AWAITING_APPROVAL','APPROVED','BLOCKED','RUNNING','VERIFYING',
                                          'COMPLETED','FAILED','REGRESSED','UNVERIFIABLE','CANCELLED')),
  approval_id         TEXT,
  created_at          TIMESTAMPTZ NOT NULL,
  approved_at         TIMESTAMPTZ,
  started_at          TIMESTAMPTZ,
  completed_at        TIMESTAMPTZ,
  baseline_metrics    JSONB NOT NULL DEFAULT '{}',  -- { metricId: { value, at, sourceId } }
  result_metrics      JSONB,
  verification_result JSONB                         -- { state, verifiedAt, verifiedAgainstScanId, acceptance[], evidenceRefs[] }
);
CREATE INDEX IF NOT EXISTS rc36_actions_business_idx ON rc36_growth_actions (business_id, status);

-- ---------------------------------------------------------------------------
-- Objectives / KeyResults / Outcomes: the growth outcome engine
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc36_objectives (
  id              TEXT PRIMARY KEY,
  business_id     TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  description     TEXT,
  status          TEXT NOT NULL DEFAULT 'DRAFT'
                    CHECK (status IN ('DRAFT','ACTIVE','ACHIEVED','MISSED','RETIRED')),
  key_result_ids  JSONB NOT NULL DEFAULT '[]',
  deadline        TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL,
  source_plan_id  TEXT
);

CREATE TABLE IF NOT EXISTS rc36_key_results (
  id            TEXT PRIMARY KEY,
  objective_id  TEXT NOT NULL REFERENCES rc36_objectives(id) ON DELETE CASCADE,
  business_id   TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  metric_id     TEXT NOT NULL,                    -- must exist in the semantic layer registry
  unit          TEXT,
  baseline      JSONB,                              -- { value, at, sourceId }
  target        JSONB NOT NULL,                    -- { value, deadline }
  updates       JSONB NOT NULL DEFAULT '[]',        -- [{ at, value, sourceId, actionId, evidenceRefs[] }]
  status        TEXT NOT NULL DEFAULT 'PENDING_BASELINE'
                 CHECK (status IN ('PENDING_BASELINE','ON_TRACK','ACHIEVED','MISSED')),
  created_at    TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS rc36_kr_business_idx ON rc36_key_results (business_id);

CREATE TABLE IF NOT EXISTS rc36_outcomes (
  id                       TEXT PRIMARY KEY,
  action_id                TEXT NOT NULL REFERENCES rc36_growth_actions(id) ON DELETE CASCADE,
  business_id              TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  key_result_id            TEXT REFERENCES rc36_key_results(id) ON DELETE SET NULL,
  metric_id                TEXT NOT NULL,
  observed                 JSONB NOT NULL,          -- { value, at, sourceId }
  delta_vs_action_baseline NUMERIC,
  attribution              JSONB NOT NULL           -- { confidence, method }
);

-- ---------------------------------------------------------------------------
-- Approvals: the human gate for mutating agent tool calls and actions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc36_approvals (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL,                    -- 'action' | 'agent_tool_call'
  ref_type        TEXT NOT NULL,
  ref_id          TEXT,
  summary         TEXT NOT NULL,
  payload         JSONB NOT NULL,
  requested_by    JSONB NOT NULL,
  requested_at    TIMESTAMPTZ NOT NULL,
  status          TEXT NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING','GRANTED','REJECTED','EXPIRED')),
  decided_by      JSONB,
  decided_at      TIMESTAMPTZ,
  note            TEXT,
  rejection_reason TEXT,
  result_ref      TEXT
);
CREATE INDEX IF NOT EXISTS rc36_approvals_status_idx ON rc36_approvals (status);

-- ---------------------------------------------------------------------------
-- Deals + Proposals (CRM commercial layer)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc36_deals (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  service_tier  TEXT NOT NULL DEFAULT 'growth-os-core',
  value         NUMERIC,
  currency      TEXT NOT NULL DEFAULT 'EUR',
  status        TEXT NOT NULL DEFAULT 'DRAFT'
                  CHECK (status IN ('DRAFT','PROPOSED','ACCEPTED','REJECTED','CHURNED')),
  proposal_id   TEXT,
  created_at    TIMESTAMPTZ NOT NULL,
  signed_at     TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS rc36_proposals (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'DRAFT',
  created_at    TIMESTAMPTZ NOT NULL,
  opportunity_ids JSONB NOT NULL DEFAULT '[]',
  sections      JSONB NOT NULL                     -- summary / opportunities / projectedOutcomes / pricing
);

-- ---------------------------------------------------------------------------
-- Analytics semantic layer: metric facts (ingested measurements only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc36_metric_facts (
  id            TEXT PRIMARY KEY,
  business_id   TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  metric_id     TEXT NOT NULL,                     -- registry key from scout-oil-analytics.js
  source_id     TEXT NOT NULL,                     -- declared source for that metric
  value         NUMERIC NOT NULL,
  period_start  TIMESTAMPTZ NOT NULL,
  period_end    TIMESTAMPTZ NOT NULL,
  ingested_at   TIMESTAMPTZ NOT NULL,
  evidence_refs JSONB NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS rc36_facts_lookup_idx ON rc36_metric_facts (business_id, metric_id, period_end);

-- ---------------------------------------------------------------------------
-- Outreach memory: versioned templates + sent history + responses
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc36_outreach_templates (
  id                    TEXT PRIMARY KEY,
  name                  TEXT NOT NULL,
  segment_class         TEXT,
  channel               TEXT NOT NULL DEFAULT 'email',
  subject_template      TEXT NOT NULL,
  body_template         TEXT NOT NULL,
  tokens                JSONB NOT NULL DEFAULT '[]',
  version               INT NOT NULL DEFAULT 1,
  superseded_by_version INT,
  created_at            TIMESTAMPTZ NOT NULL,
  updated_at            TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS rc36_outreach_messages (
  id                TEXT PRIMARY KEY,
  business_id       TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  contact_id        TEXT,
  template_id       TEXT NOT NULL,
  template_version  INT NOT NULL,
  proposal_id       TEXT,
  channel           TEXT NOT NULL,
  subject           TEXT NOT NULL,                 -- rendered snapshot actually sent
  body              TEXT NOT NULL,                 -- rendered snapshot actually sent
  sent_at           TIMESTAMPTZ NOT NULL,
  status            TEXT NOT NULL DEFAULT 'SENT'
                      CHECK (status IN ('SENT','RESPONDED','BOUNCED')),
  response          JSONB,                          -- { class, text, at }
  follow_up_of_id   TEXT
);
CREATE INDEX IF NOT EXISTS rc36_outreach_business_idx ON rc36_outreach_messages (business_id, sent_at);

-- ---------------------------------------------------------------------------
-- Continuous intelligence: job state + run log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc36_job_state (
  id           TEXT PRIMARY KEY,                    -- '<businessId>::<jobId>'
  business_id  TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  job_id       TEXT NOT NULL,
  cadence      TEXT NOT NULL,
  last_run_at  TIMESTAMPTZ NOT NULL,
  outcome      TEXT,
  runs         INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS rc36_job_runs (
  id           TEXT PRIMARY KEY,
  business_id  TEXT NOT NULL REFERENCES rc36_businesses(id) ON DELETE CASCADE,
  job_id       TEXT NOT NULL,
  at           TIMESTAMPTZ NOT NULL,
  outcome      TEXT NOT NULL,
  details      JSONB
);

-- ---------------------------------------------------------------------------
-- Agent tool calls + policies + the append-only decision ledger
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc36_tool_calls (
  id          TEXT PRIMARY KEY,
  tool_name   TEXT NOT NULL,
  input       JSONB NOT NULL,
  at          TIMESTAMPTZ NOT NULL,
  status      TEXT NOT NULL,
  approval_id TEXT,
  result      JSONB,
  error       TEXT
);

CREATE TABLE IF NOT EXISTS rc36_policies (
  id         TEXT PRIMARY KEY,                     -- 'agent-policy'
  policy     JSONB NOT NULL,                      -- { maxAutonomyLevel, blockedTools, autoApproveTools, requireApprovalForMutations }
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS rc36_ledger_events (
  id            TEXT PRIMARY KEY,
  seq           BIGINT NOT NULL UNIQUE,            -- append order, hash chain links seq n-1 -> n
  at            TIMESTAMPTZ NOT NULL,
  actor         JSONB NOT NULL,
  business_id   TEXT,
  entity_type   TEXT,
  entity_id     TEXT,
  type          TEXT NOT NULL,
  payload       JSONB NOT NULL DEFAULT '{}',
  evidence_refs JSONB NOT NULL DEFAULT '[]',
  reason        TEXT NOT NULL DEFAULT '',
  model         TEXT,
  confidence    NUMERIC,
  prev_hash     TEXT NOT NULL,
  hash          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rc36_ledger_entity_idx ON rc36_ledger_events (entity_type, entity_id, seq);
CREATE INDEX IF NOT EXISTS rc36_ledger_business_idx ON rc36_ledger_events (business_id, seq);

-- Ledger immutability: append-only by force.
DROP TRIGGER IF EXISTS rc36_ledger_no_update;
CREATE TRIGGER rc36_ledger_no_update BEFORE UPDATE ON rc36_ledger_events
FOR EACH ROW BEGIN
  SELECT RAISE(ABORT, 'rc36_ledger_events is append-only (event ' || OLD.id || ' ' || OLD.seq || ')');
END;
DROP TRIGGER IF EXISTS rc36_ledger_no_delete;
CREATE TRIGGER rc36_ledger_no_delete BEFORE DELETE ON rc36_ledger_events
FOR EACH ROW BEGIN
  SELECT RAISE(ABORT, 'rc36_ledger_events is append-only (event ' || OLD.id || ' ' || OLD.seq || ')');
END;


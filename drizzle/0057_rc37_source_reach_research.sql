-- Migration 0057 — RC37 Source Reach + Research Orchestrator
-- Persists the RC37 entity model per the growth store adapter contract
-- (rc37/scout-growth-store.js). Idempotent and additive only; aligns with the
-- conventions established by migrations 0056 (rc36_*) before applying.
--
-- Truthfulness rules encoded in the schema:
--   * source_observations.value is JSONB and may be SQL NULL-in-JSON ("null"):
--     NO_RESULT is never coerced to false / 0 / "" (blueprint §23).
--   * degraded_provenance / fallback_from record every fallback so evidence
--     consumers can weigh preferred-backend results above fallback results.
--   * research_findings.inference separates model interpretation from
--     observation; weak_evidence marks snippet-only findings (§65).

-- D1 migration runner owns the transaction.

-- ---------------------------------------------------------------------------
-- Source observations: normalized subject/predicate/value facts (§14)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc37_source_observations (
  id                    TEXT PRIMARY KEY,
  workspace_id          TEXT NOT NULL,
  business_id           TEXT,
  source_type           TEXT NOT NULL,
  source_adapter_id     TEXT NOT NULL,
  source_url            TEXT,
  source_query          TEXT,
  observed_at           TIMESTAMPTZ NOT NULL,
  retrieved_at          TIMESTAMPTZ NOT NULL,
  subject               TEXT NOT NULL,
  predicate             TEXT NOT NULL,
  value                 JSONB,                    -- may be JSON null = unknown, never coerced
  content               TEXT,
  raw_hash              TEXT NOT NULL,
  read_depth            TEXT NOT NULL DEFAULT 'READ',    -- SNIPPET | READ | DISCOVER
  degraded_provenance   BOOLEAN NOT NULL DEFAULT FALSE,
  fallback_from         TEXT,
  auth_class            TEXT NOT NULL DEFAULT 'NONE',
  extraction_method     TEXT NOT NULL DEFAULT 'adapter-normalizer',
  source_reliability    DOUBLE PRECISION NOT NULL, -- reliability of the SOURCE (§53)
  extraction_confidence DOUBLE PRECISION NOT NULL, -- confidence of the EXTRACTION (§53)
  research_mission_id   TEXT,
  research_branch_id    TEXT,
  research_run_id       TEXT,
  dedupe_key            TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS rc37_source_obs_dedupe_idx ON rc37_source_observations (dedupe_key);
CREATE INDEX IF NOT EXISTS rc37_source_obs_ws_idx   ON rc37_source_observations (workspace_id, business_id);
CREATE INDEX IF NOT EXISTS rc37_source_obs_mission_idx ON rc37_source_observations (research_mission_id);

-- ---------------------------------------------------------------------------
-- Source health snapshots: latest REAL probe per adapter (§11)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc37_source_health_snapshots (
  adapter_id             TEXT PRIMARY KEY,
  source                 TEXT NOT NULL,
  status                 TEXT NOT NULL,          -- HEALTHY|DEGRADED|UNAVAILABLE|AUTH_REQUIRED|RATE_LIMITED|ERROR
  available_capabilities JSONB NOT NULL DEFAULT '[]',
  unavailable_capabilities JSONB NOT NULL DEFAULT '[]',
  latency_ms             INTEGER,
  checked_at             TIMESTAMPTZ NOT NULL,
  auth_state             TEXT NOT NULL,          -- NONE|READY|REQUIRED|EXPIRED|UNKNOWN
  error_code             TEXT,
  source_adapter         JSONB NOT NULL
);

-- ---------------------------------------------------------------------------
-- Research missions (§15)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc37_research_missions (
  id                 TEXT PRIMARY KEY,
  workspace_id       TEXT NOT NULL,
  business_id        TEXT NOT NULL,
  goal               TEXT NOT NULL,
  status             TEXT NOT NULL,              -- PLANNED..FAILED (§15)
  difficulty         INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 10),
  round_budget       INTEGER NOT NULL,
  concurrency_budget INTEGER NOT NULL,
  rounds_used        INTEGER NOT NULL DEFAULT 0,
  branch_ids         JSONB NOT NULL DEFAULT '[]',
  finding_ids        JSONB NOT NULL DEFAULT '[]',
  synthesis_id       TEXT,
  request_hashes     JSONB NOT NULL DEFAULT '[]',
  created_at         TIMESTAMPTZ NOT NULL,
  completed_at       TIMESTAMPTZ,
  business_context   JSONB NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS rc37_missions_business_idx ON rc37_research_missions (business_id, created_at);

-- ---------------------------------------------------------------------------
-- Research branches (§18) — incl. follow-up lineage and target gaps (§17)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc37_research_branches (
  id                  TEXT PRIMARY KEY,
  mission_id          TEXT NOT NULL,
  round               INTEGER NOT NULL DEFAULT 1,
  facet               TEXT NOT NULL,
  question            TEXT NOT NULL,
  status              TEXT NOT NULL,             -- QUEUED..FAILED (§18)
  allowed_sources     JSONB NOT NULL DEFAULT '[]',
  allowed_capabilities JSONB NOT NULL DEFAULT '[]',
  budget              JSONB NOT NULL,             -- { requests, followUpRounds }
  observation_ids     JSONB NOT NULL DEFAULT '[]',
  request_log         JSONB NOT NULL DEFAULT '[]',
  runs                JSONB NOT NULL DEFAULT '[]',
  target_gap          JSONB,                     -- { branchId, gap } for follow-ups
  parent_id           TEXT,
  worker_session_id   TEXT,
  gap_description     TEXT
);
CREATE INDEX IF NOT EXISTS rc37_branches_mission_idx ON rc37_research_branches (mission_id, round);

-- ---------------------------------------------------------------------------
-- Research findings (§15/§25) — evidence-mapped or explicitly labeled inference
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc37_research_findings (
  id             TEXT PRIMARY KEY,
  mission_id     TEXT NOT NULL,
  branch_id      TEXT NOT NULL,
  statement      TEXT NOT NULL,
  inference      BOOLEAN NOT NULL DEFAULT FALSE,
  confidence     DOUBLE PRECISION NOT NULL,
  evidence_refs  JSONB NOT NULL DEFAULT '[]',
  facet          TEXT,
  read_depth_hint TEXT,
  weak_evidence  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS rc37_findings_mission_idx ON rc37_research_findings (mission_id);

-- ---------------------------------------------------------------------------
-- Research syntheses (§25)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc37_research_syntheses (
  id                      TEXT PRIMARY KEY,
  mission_id              TEXT NOT NULL,
  finding_ids             JSONB NOT NULL DEFAULT '[]',
  unresolved_questions    JSONB NOT NULL DEFAULT '[]',
  conflicts               JSONB NOT NULL DEFAULT '[]',
  coverage                DOUBLE PRECISION NOT NULL,
  evidence_ids            JSONB NOT NULL DEFAULT '[]',
  generated_at            TIMESTAMPTZ NOT NULL,
  model_route_decision_id TEXT,
  model_route_decision    JSONB,
  narrative               TEXT
);


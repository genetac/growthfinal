CREATE TABLE IF NOT EXISTS ai_strategy_augmentation_runs (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  action_id TEXT NOT NULL,
  opportunity_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'strategist',
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  evidence_packet_hash TEXT NOT NULL,
  action_contract_hash TEXT NOT NULL,
  evidence_claim_ids_json TEXT NOT NULL DEFAULT '[]',
  output_json TEXT NOT NULL DEFAULT '{}',
  validation_json TEXT NOT NULL DEFAULT '{}',
  boundary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_strategy_augmentation_business_time_idx ON ai_strategy_augmentation_runs (business_id, updated_at);
CREATE INDEX IF NOT EXISTS ai_strategy_augmentation_action_idx ON ai_strategy_augmentation_runs (action_id, updated_at);
CREATE UNIQUE INDEX IF NOT EXISTS ai_strategy_augmentation_lock_idx ON ai_strategy_augmentation_runs (action_id, evidence_packet_hash, action_contract_hash, provider, model);

WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY business_id
      ORDER BY started_at DESC, id DESC
    ) AS position
  FROM monitoring_runs
  WHERE status = 'running'
)
UPDATE monitoring_runs
SET
  status = 'failed',
  completed_at = COALESCE(completed_at, updated_at),
  note = 'Superseded duplicate active run closed during v0.36.3 migration.'
WHERE id IN (SELECT id FROM ranked WHERE position > 1);

CREATE UNIQUE INDEX IF NOT EXISTS monitoring_run_active_business_idx
  ON monitoring_runs (business_id)
  WHERE status = 'running';

-- Atomic client review reservations use the existing workspace activity ledger.
-- The partial covering index keeps rate checks bounded to review records; no URL,
-- client name, source content or invitation token is stored by the reservation.
CREATE INDEX IF NOT EXISTS website_review_budget_idx
ON activity_events (workspace_id, created_at, detail)
WHERE action = 'website.public-assessment';

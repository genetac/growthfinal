# Canonical event registry

The event ledger is append-only local staging in the extension. It becomes server-authoritative after the Phase B import bridge. Events are historical facts; they are not the job queue.

## Non-overlap invariant

`final_review.requested` is valid only after `analysis.local_completed` and `evidence.bundle_locked` for the exact same `leadId` and `sourceRevision`. The bundle must include a SHA-256 payload fingerprint. A review can never mutate the evidence bundle or prior local analysis.

A queued/running review for the same lead, revision, and evidence bundle blocks another active review. Completed reviews are never re-run by “Review all” for the same bundle.

## Required review flow

1. `analysis.local_completed`
2. `evidence.bundle_locked`
3. `final_review.requested`
4. `final_review.started`
5. one terminal event: `final_review.completed`, `final_review.failed`, `final_review.cancelled`, or `final_review.paused`

`final_review.rejected_precondition` carries the explicit reason when the gate rejects a request.

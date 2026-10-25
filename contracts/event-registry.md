# Event Registry

This registry lists all canonical event types emitted by the Maps SEO Platform.
Events are used to record actions taken by the user or system and to drive
workflows across the extension and the future web backend. New event types can
be added at any time, but **existing identifiers must never change**, as they
serve as stable keys for analytics, audit logging, and job orchestration.

The canonical source of truth is `events/event-registry.js`. This document is a
human-readable mirror; if the two disagree, the JS file wins. The
`tests/contracts-doc-sync.test.js` test asserts they stay in sync.

## Canonical event types

Canonical identifiers use dotted names (`namespace.action`) and are exported
frozen from `EVENT_TYPES` in `events/event-registry.js`.

| Canonical identifier                     | Constant                                  | Description |
|------------------------------------------|-------------------------------------------|-------------|
| `lead.captured`                          | `LEAD_CAPTURED`                           | Emitted when a new lead is captured or imported. |
| `evidence.captured`                      | `EVIDENCE_CAPTURED`                       | A new evidence item has been attached to a lead. |
| `analysis.local_completed`               | `ANALYSIS_LOCAL_COMPLETED`                | Local scanning and analysis finished for a lead revision. |
| `evidence.bundle_locked`                 | `EVIDENCE_BUNDLE_LOCKED`                  | The evidence bundle has been locked and immutably fingerprinted. |
| `final_review.requested`                 | `FINAL_REVIEW_REQUESTED`                  | An AI generation request has been queued. |
| `final_review.started`                   | `FINAL_REVIEW_STARTED`                    | An AI generation request has started executing. |
| `final_review.completed`                 | `FINAL_REVIEW_COMPLETED`                  | An AI generation request has completed successfully. |
| `final_review.failed`                    | `FINAL_REVIEW_FAILED`                     | An AI generation request has failed terminally. |
| `final_review.cancelled`                 | `FINAL_REVIEW_CANCELLED`                  | An AI generation request has been cancelled by the operator. |
| `final_review.paused`                    | `FINAL_REVIEW_PAUSED`                     | An AI generation request has been paused (e.g. service-worker suspension). |
| `final_review.rejected_precondition`     | `FINAL_REVIEW_REJECTED_PRECONDITION`      | The final-review gate rejected the request because a precondition was not met. |
| `approved_fact.proposed`                 | `FACT_PROPOSED`                           | A fact derived from evidence has been proposed. |
| `approved_fact.approved`                 | `FACT_APPROVED`                           | A proposed fact has been approved by an operator. |
| `approved_fact.revoked`                  | `FACT_REVOKED`                            | An approved fact has been revoked. |
| `artifact.created`                       | `ARTIFACT_CREATED`                        | A deliverable artifact (audit, dossier, brief) has been created. |
| `outbox.queued`                          | `OUTBOX_QUEUED`                           | An outbound message has been queued for dispatch. |
| `delivery.attempted`                     | `DELIVERY_ATTEMPTED`                      | A delivery attempt (e.g. email/SMS) has occurred. |
| `provider_query.requested`               | `PROVIDER_QUERY_REQUESTED`                | A live-data provider query has started. |
| `provider_query.completed`               | `PROVIDER_QUERY_COMPLETED`                | A live-data provider query has completed. |
| `recovery_checkpoint.created`            | `RECOVERY_CHECKPOINT_CREATED`             | A recovery checkpoint has been created. |
| `audit.recorded`                         | `AUDIT_RECORDED`                          | An audit event (sensitive operator or system action) has been recorded. |

| `business.outcome.recorded`              | `BUSINESS_OUTCOME_RECORDED`                | A canonical first-party/owner business outcome receipt was recorded. |
| `business.outcome.voided`                | `BUSINESS_OUTCOME_VOIDED`                  | An incorrect outcome receipt was voided while retaining audit history. |
| `business.outcome.summary_updated`        | `BUSINESS_OUTCOME_SUMMARY_UPDATED`         | Active business outcome summaries were recalculated from the canonical receipt ledger. |

## Legacy event aliases

`normalizeEventType` accepts the legacy names below for backward compatibility
with v9.5.7.x and earlier call sites. New code MUST emit the canonical name.

| Legacy name                    | Canonical name                |
|--------------------------------|-------------------------------|
| `lead_created`                 | `lead.captured`               |
| `evidence_added`               | `evidence.captured`           |
| `fact_approved`                | `approved_fact.approved`      |
| `fact_revoked`                 | `approved_fact.revoked`       |
| `ai_requested`                 | `final_review.requested`      |
| `ai_completed`                 | `final_review.completed`      |
| `artifact_created`             | `artifact.created`            |
| `message_queued`               | `outbox.queued`               |
| `delivery_attempted`           | `delivery.attempted`          |
| `provider_query_started`       | `provider_query.requested`    |
| `provider_query_completed`     | `provider_query.completed`    |
| `recovery_checkpoint_created`  | `recovery_checkpoint.created` |
| `audit_logged`                 | `audit.recorded`              |
| `call_logged`                  | `audit.recorded`              |
| `workflow_updated`             | `audit.recorded`              |

The `call_logged` and `workflow_updated` aliases were added in v9.5.9.0 (B0
fix §C.1.3). Lead Desk emits them with `payload: { action: 'call_logged' | 'workflow_updated', ... }`
so the specific operator action is preserved in the audit metadata even though
both alias to `audit.recorded`.

## Final Review Non-Overlap Rule

The **Final AI Client Review** must never overlap with local analysis or
evidence editing. To enforce this, the platform implements the following gate:

1. **Local analysis complete** — All local scanning and analysis must finish
   (`analysis.local_completed`).
2. **Evidence locked** — The evidence bundle must be locked and immutable
   (`evidence.bundle_locked`).
3. **No existing final review** — Only one final review job may run at a time
   for a given lead + revision + bundle.
4. **Immutable input** — If any evidence or analysis changes, a new job must
   be queued from the updated bundle.

If any of these conditions fail, the review request is rejected with a
`final_review.rejected_precondition` event. The UI should surface this error
and guide the user to complete the missing steps.

## Required review flow

The canonical sequence for a successful review is:

1. `analysis.local_completed`
2. `evidence.bundle_locked`
3. `final_review.requested`
4. `final_review.started`
5. Exactly one terminal event: `final_review.completed`,
   `final_review.failed`, `final_review.cancelled`, or `final_review.paused`.

`final_review.rejected_precondition` is emitted instead of step 3 when the
gate rejects the request.

## Adding a new event type

1. Add the canonical identifier to `EVENT_TYPES` in `events/event-registry.js`.
2. Add a legacy alias to `LEGACY_EVENT_ALIASES` only if a v9.5.7.x call site
   still emits the old name.
3. Add a row to the canonical table above.
4. If the event is part of the final-review flow, update the Required review
   flow section.
5. Run `node tests/contracts-doc-sync.test.js` to confirm the doc and the JS
   file are in sync.

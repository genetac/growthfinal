# Module scope matrix

All 22 capabilities have bounded manual workflows, create-only CSV import and independently reviewed initial-source corrections. An executed business event can only be changed through a specific supported exception path. These units are not certifications of complete business systems. The structured version is [finite-scope.json](../data/finite-scope.json).

| Capability | Implemented finite unit | Outside this unit |
|---|---|---|
| [cash-flow](../capabilities/cash-flow/README.md) | Dated classified flows, economic-event deduplication, reserve preview, independent approval and actual closing variance. | Live bank balances, full cash reconciliation, accounting journals, automatic transfers and source amendments. |
| [tax-workspace](../capabilities/tax-workspace/README.md) | Effective rule-version reference, assigned reviewer, document preparation, manual filing receipt and reconciliation review. | Country tax calculation, tax advice, legal rule database, automatic returns, e-filing and payment. |
| [fx-exposure](../capabilities/fx-exposure/README.md) | Explicit rate direction/exponents, quote-age checks, exact scenario conversion and actual outcome variance. | Live FX feeds, hedging models, trades, treasury accounting and execution reconciliation. |
| [spend-control](../capabilities/spend-control/README.md) | Exact remaining budget; reservations and increases; partial/final invoices; bounded credit notes; release, independent close and reviewed reopening. Previews and care share this ledger. | Card feeds, automatic payments/refunds, opening-balance reconciliation, tax treatment and full purchasing/accounting. |
| [order-operations](../capabilities/order-operations/README.md) | Authoritative source reference, line quantities, partial fulfillment, reviewed completion/cancellation, authorized partial returns and replacement fulfillment with preserved gross history. | Payment/refund execution, stock holds, commercial source amendments after execution, automatic returns/commerce synchronization and distributed compensation. |
| [delivery-quality](../capabilities/delivery-quality/README.md) | Assignment, independently verified checkpoints, reviewed completion and explicit rework with preserved earlier inspections and a fresh evidence cycle. | Dispatch capacity, route planning, mobile proof collection and full field service. |
| [process-insights](../capabilities/process-insights/README.md) | Configured ordered stages, duplicate/out-of-order rejection and complete-case elapsed duration. | Missing-event reconstruction, arbitrary process mining, causal claims, aggregate bottleneck analysis and business-calendar SLA calculation. |
| [supplier-management](../capabilities/supplier-management/README.md) | Comparable-unit/quote-expiry checks, exact proposed total, approval, manual purchase receipt and deduplicated partial receipts. | Supplier bank/identity verification, actual purchase sending, price amendments, credits, returns and authoritative stock updates. |
| [logistics](../capabilities/logistics/README.md) | Manual carrier reference, dispatch, exception/resume, bounded delivery quantities, on-time/in-full observation and reviewed closure. | Carrier transport/webhooks, real booking/labels, returns, shipping charge reconciliation and automatic inventory updates. |
| [demand-planning](../capabilities/demand-planning/README.md) | Rolling-origin holdout comparison of naive, moving-average and seasonal baselines; explicit selected forecast and outcome accuracy. | Automatic stockout/promotion correction, probabilistic demand models, automatic orders and proof that sales equal demand. |
| [recruiting](../capabilities/recruiting/README.md) | Opaque candidate references, manual stage sequence, reviewed offers/hires, position capacity, rejection and retention-review date. | Resume ingestion, interview scheduling, applicant identity service, automated ranking, employment decisions and automatic retention deletion. |
| [staff-feedback](../capabilities/staff-feedback/README.md) | Aggregate-only configured questions, 1–5 score bounds, minimum group size of five, suppressed small groups and reviewed closure. | Individual-response collection, identity anonymity guarantees, differential privacy, fine-grained cohort slicing and employee scoring. |
| [goals-feedback](../capabilities/goals-feedback/README.md) | Named units/milestones, ordered unique observations, independently reviewed target revisions, achievement checks and reviewed completion. | Private employee feedback, performance ranking, source adapters and ongoing HR review cycles. |
| [security-events](../capabilities/security-events/README.md) | Manual incident triage, independent false-positive disposition, containment approval, recorded execution and sequence-bound fresh recovery proof. | SIEM/EDR feeds, guaranteed detection, automated containment, forensic tooling and incident certification. |
| [compliance-workspace](../capabilities/compliance-workspace/README.md) | Rule/applicability reference, required evidence classes, reviewer acceptance, expiry and revocation. | Automatic legal applicability, complete obligation catalog, regulator execution, certification and continuous live control collection. |
| [contract-lifecycle](../capabilities/contract-lifecycle/README.md) | Immutable source facts, required signatory receipts, effective-date activation, renewal reference and expiry. | Cryptographic signature verification, legal enforceability determination, contract amendments, automatic notice sending and full clause analysis. |
| [dispute-casework](../capabilities/dispute-casework/README.md) | Evidence packet, independent review, explicit UTC deadline, manual submission receipt and consistent recorded recovery outcome. | Provider filing APIs, uncertain-send reconciliation, scheme deadline discovery, legal case strategy and payment settlement. |
| [policy-register](../capabilities/policy-register/README.md) | Version-bound reviewed publication, authenticated self-acknowledgment, scope coverage and retirement. | Actual staff notification delivery, identity provisioning, proof of staff behavior and policy-content legal approval. |
| [sustainability-records](../capabilities/sustainability-records/README.md) | Explicit boundary, factor/source/version/validity/unit checks, exact rational output and reviewed approval. | Carbon certification, current licensed factor sourcing, negative correction workflows, full emissions boundaries and external reporting. |
| [risk-register](../capabilities/risk-register/README.md) | Ordinal initial/residual scores, mitigation proof, fresh control review, appetite limits and time-bounded acceptance or escalation. | Quantified enterprise risk models, actuarial assurance, automatic expected-loss estimates and proof that controls reduce actual loss. |
| [continuity](../capabilities/continuity/README.md) | Named dependencies, documented plan, scheduled drill, preserved failed exercises, explicit retesting and RTO/RPO pass requirements. | Full dependency graph validation, actual failover, staff/supplier recovery execution and complete business continuity certification. |
| [trade-watch](../capabilities/trade-watch/README.md) | Public HTTPS source reference, date/jurisdiction checks, freshness, assigned applicability review and expiry. | Actual source collection, sanctions screening/determinations, identity matching, legal interpretation and trade execution. |

## Shared correction and recovery rules

Sources lock at workflow start. Before business actions, a different actor may approve a source/configuration correction with fresh proof; previous source/workflow versions remain available and active approvals are cleared. After business actions, only listed credits, returns, rework or other specific actions apply. New evidence cycles preserve historical proof separately. External execution remains disabled.

Privacy uses a separately registered durable erasure ledger. The service reconciles approved intents and their command receipts before resuming. Offsite ledger replication, complete client recovery and actual host/specialist acceptance remain required. Review [operations](OPERATIONS.md), [integration](INTEGRATION.md) and [production gates](PRODUCTION-REVIEW.md).

## Optional internal reference pairs

Each link requires both selected modules and explicit enablement. It is a record reference, not automatic business-event synchronization or provider activation.

| Module | Partner |
|---|---|
| cash-flow | fx-exposure |
| cash-flow | spend-control |
| compliance-workspace | risk-register |
| compliance-workspace | tax-workspace |
| continuity | risk-register |
| delivery-quality | order-operations |
| demand-planning | supplier-management |
| goals-feedback | staff-feedback |
| logistics | order-operations |
| logistics | supplier-management |
| risk-register | trade-watch |
| spend-control | supplier-management |
| spend-control | sustainability-records |
| supplier-management | trade-watch |

# Growthfinal — Business Modules and Care Master Plan

**Version:** 1.0 · **Prepared:** 4 November 2026  
**Purpose:** an implementation backlog for expanding Growthfinal after the applicable existing module work is accepted.  
**Status:** proposed architecture, scope and operating model. This document does not certify implementations, activate providers, change prices, promise staffing, or amend accepted client agreements.

## 1. The decision this plan recommends

Expand Growthfinal into a system that identifies a business problem, connects the relevant capability, monitors the result and verifies whether the problem was resolved. Keep the current 61-area runbook and delivery plan as the implementation baseline. Add the attached proposal through existing modules, explicit extensions and a limited set of new independent capabilities.

The commercial unit is a useful business outcome: collecting an overdue invoice, avoiding an inventory shortage, responding to an inquiry, restoring a failed service or reducing an observed process delay. A framework is an implementation dependency or a method, not automatically another product to sell.

Use three layers:

| Layer | What belongs here | What the business chooses |
|---|---|---|
| Shared foundations | Identity, permissions, data contracts, durable events/jobs, adapters, calculations, evidence and minimum operational safeguards | Necessary technical services are declared with their costs and host requirements |
| Business capabilities | Existing 61 areas plus the proposed extensions and new capabilities below | One useful standalone mode, or explicit combinations |
| Care services | Monitoring, assigned incident handling, maintenance, reconciliation, recovery drills and measured improvement | A versioned service scope with coverage, allowances, responsibilities and evidence |

**Recommended first expansion:** care and reconciliation for accepted existing modules, followed by manual/import-based cash-flow, spend and supplier tools. Forecasting, sophisticated orchestration and specialist regulatory integrations come after sufficient data and operating evidence exist.

**Quick navigation:** [existing completion gates](#3-completion-gate-for-the-existing-work) · [architecture and frameworks](#4-architecture-that-fits-growthfinal) · [38-engine mapping](#6-complete-mapping-of-the-attached-38-engines) · [financial cards](#7-financial-and-administrative-execution-cards) · [operations/supply/growth cards](#8-operations-supply-and-growth-execution-cards) · [people cards](#9-people-execution-cards) · [technology/legal/risk cards](#10-technology-legal-and-risk-execution-cards) · [care operations](#11-care-operating-system) · [calculations](#12-calculation-contracts-and-worked-acceptance-vectors) · [pricing](#14-care-packages-capacity-and-economics) · [implementation order](#15-implementation-order-and-dependency-gates) · [acceptance](#16-release-and-acceptance-matrix) · [handoff](#19-handoff-and-immediate-next-action).

The aim is broad coverage of recurring business problems. Coverage must remain explicit about what can be observed, what can be fixed, what requires a provider or professional and what is outside the agreed scope. No product can responsibly promise to solve every business problem or guarantee every external system.

## 2. Inputs, current evidence and precedence

This plan uses:

1. The attached `Pasted markdown(5).md`: seven platform primitives and 38 proposed engine entries across seven business categories.
2. [Growth OS implementation audit, 4 November 2026](https://chatgpt.com/library?file_id=libfile_f1439c25564481919d96b21879524d90&account_id=personal): source audit of `main` at `51de89019245b27addf8a016a237dc6b162d8978`.
3. [61-area layer review](https://chatgpt.com/library?file_id=libfile_3081811cc14c8191bc8b5f9f2c0ac392&account_id=personal): architecture, selection and evidence requirements; its source-status observations are older than the audit.
4. [Original module runbook](https://chatgpt.com/library?file_id=libfile_6e3aeab0197c8191ae4a9b362ccde9da&account_id=personal): retained per-module scope, not a current completion ledger.
5. Repository documents read on 4 November: [project context](https://github.com/genetac/growthfinal/blob/main/docs/current/PROJECT-CONTEXT.md), [delivery plan](https://github.com/genetac/growthfinal/blob/main/docs/current/GROWTH-OS-DELIVERY-PLAN.md), and [package configuration](https://github.com/genetac/growthfinal/blob/main/package.json). These documents still contain historical statements and must be reconciled with actual source before implementation.
6. Primary documentation listed in section 20, checked for architectural and operational recommendations.

This was planning and source-document review. No new application test suite, generated client build, provider test, production inspection or financial transaction was executed for this document. The audit's test counts are historical evidence from that audit, not new passes here. The fetched repository files identify their individual blob revisions; they do not establish a newly audited repository head.

**Precedence for implementation:** existing accepted client agreements → applicable current source and recorded decisions → current validated module contracts → this additive proposal. Resolve conflicts explicitly; preserve old accepted scope and price snapshots.

### 2.1 Important corrections to the attached proposal

| Attached assumption | Planning correction |
|---|---|
| Payments/orders are already done | Source exists in several forms, but integrated authority, provider reconciliation, generated-client and host acceptance remain open |
| Adopt PostgreSQL plus a separate queue immediately | Preserve the present supported architecture; add durable jobs/outbox to the real persistence boundary first; assess heavier infrastructure from measured need |
| A payment automatically creates an invoice | Document creation follows the agreed business/accounting event; an invoice may precede payment, and payment may relate to a deposit, several invoices or no invoice |
| Unified data means shared access to every table | Use common identifiers and typed contracts; each domain retains its authoritative records and permissions |
| Add compliance/security in later waves | Minimum privacy, authorization, money safety and recovery are prerequisites from the first accepted slice |
| AI handles forecasts and decisions | Deterministic calculations and baseline models own numbers; AI can explain or draft within approved data and action boundaries |
| Monitoring means an endpoint exists | Operated monitoring needs scheduled execution, external detection, routing, an accountable responder and a recovery procedure |
| Every proposed engine needs a fresh build | Reuse existing modules, extend their modes, and introduce a new domain only where it owns a genuinely different outcome |

## 3. Completion gate for the existing work

The audit describes 36 Node packs mapped to 41 runbook areas, 11 areas mapped to older runtime modules and nine without a catalog runtime mapping. Those are source mappings, not accepted end-to-end capabilities. Do not convert that arithmetic into a completion percentage.

Before activating an affected feature or using it as a dependency, close these gates at the actual implementation revision:

| Gate | Required outcome | Exit evidence |
|---|---|---|
| G0 — reproducible baseline | Complete genuine source/archive inputs, pinned toolchain and an exact build that can be reproduced | Commit/artifact/configuration references, commands, environment and actual results; clean relevant typecheck/build/generator/regression checks |
| G1 — privacy and identity | Complete subject exports/erasure across pages, aliases and selected stores; verified identity before restricted entitlements | Adversarial multi-page/multi-tenant cases, real authentication, retention exceptions and restored-backup behavior |
| G2 — external effects and money | Uncertain sends do not blindly retry; provider-compatible cost estimation; safe cumulative money arithmetic and webhook ingress limits | Crash/retry/reconciliation tests; encoding and large-number vectors; provider-specific receipts where enabled |
| G3 — independent selection | Foundation, selected-mode requirements and optional business integrations are distinct | None/each-alone/selected-pair/unsupported tests; UI, price scope, manifest and runtime agree |
| G4 — authority and integration | Stock, payments, consent and customer identity each have one declared authority for an installed configuration | Conflict, duplicate, ordering and compensation tests; no accidental synchronization just because packs are installed |
| G5 — generated client and recovery | Supported selected kit builds and works on its intended host; all stores/files/keys are recoverable | Real browser journey, full restore on a clean host, migrations and rollback/recovery drill |
| G6 — accepted operations | Named service and client owners; provider/device/professional evidence where relevant | Exact scope accepted; limitations and recheck triggers recorded; deliberate activation |

The audit specifically flags truncated messaging export and call erasure, unverified membership identity, uncertain message retries, SMS segment underestimation, a failed TypeScript gate, forced catalog dependencies and incomplete backup coverage. Reproduce and repair them before treating their affected paths as foundations.

A new cash-flow module does not need to wait for an unrelated physical-door controller or payroll country adapter. It does need its own data, money, permissions, calculations, host and recovery gates. This preserves the existing work while allowing accepted subsets to progress.

## 4. Architecture that fits Growthfinal

### 4.1 Preserve the control plane and client installations

Growth OS manages business identity confirmation, research, proposals, module resolution, configuration, release records and scoped evidence. A client installation owns its business runtime, accounts, selected data, credentials, jobs and operational state. Current Node/SQLite client kits and separately verified PHP adapters remain explicit deployment profiles. The agency application's Workers/D1 profile is a separate runtime boundary; do not assume Node processes or SQLite transaction APIs run unchanged there.

The current recorded decision against immediately building a hosted multi-business product remains in force. A shared hosted product is a future architecture decision with separate tenant isolation, data residency, billing, authorization, scaling and recovery acceptance.

For the initial expansion, use a modular monolith within each actual runtime. Separate modules by contracts and data ownership. Split a service only when a measured reliability, scaling, security or operational requirement justifies it.

### 4.2 Domain authority

| Data or decision | Authority | Other modules may do |
|---|---|---|
| Business identity | Confirmed business registry | Reference its exact identifier and revision |
| Contact identity and aliases | Selected canonical contact service or explicit external system | Resolve through its scoped interface; maintain local references |
| Purpose/channel eligibility | Canonical consent/preference and applicable policy service | Recheck at the action time; retain minimal evidence |
| Inventory position | Selected inventory authority | Reserve/release/consume through commands; read projections |
| Order facts | Originating order system or manually managed order domain | Orchestrate work and retain source references |
| Commercial documents | Selected document authority | Link immutable versions and issue corrections through its API |
| Payment outcome and settlement | Provider evidence plus reconciled local payment records | Request an operation; show pending/uncertain until verified |
| Bookings and resource capacity | Selected scheduling authority | Request holds/reservations; never independently promise capacity |
| Posted financial journal | Accountant-approved ledger/provider | Produce balanced proposals/exports; post only through its contract |
| Care finding and closure | Care issue service | Attach observations, work and independent verification |

One common business/customer/product vocabulary does not require one table for all objects or unrestricted shared database access. A standalone supplier tool can keep supplier contacts without purchasing CRM. A connected mode must declare how those records relate to an existing authority.

### 4.3 PF-01 — identity, access and action authorization

Extend existing identity and `access-security` work. Derive tenant/client scope on the server. Enforce it on APIs, files, exports, jobs, event handlers, search and operator consoles. Record service identities separately from humans; grant narrow permissions for each integration.

Define action classes: read; draft; reversible internal change; external communication; financial/legal/physical effect. Permit configured low-impact automation through an explicit approved policy. High-impact actions need the appropriate accountable approval and fresh eligibility checks. A preview, new connector credential or drafted workflow is not activation.

**Deliverables:** permission matrix; authenticated service context; credential vault references; approval policy; session/revocation rules; break-glass procedure and review record. **Proof:** denied cross-client jobs and exports, stale grant revocation, connector scope enforcement and approval invalidation after payload change.

### 4.4 PF-02 — domain contracts and data quality

Define versioned schemas for references, money, quantities, documents, events, observations and outcomes. Every observation carries source, business, scope, observed/received times, freshness policy and quality state. Preserve `measured`, `imported`, `estimated`, `unknown`, `stale` and `conflicting` as distinct states.

Declare a field owner, update direction, transformation and conflict policy for each connection. Validate imports with dry runs and quarantine. Keep source values where justified and a transformation receipt; do not silently replace a trusted fact with a weaker estimate.

**Deliverables:** schema registry, field-authority map, freshness rules, mapping versions and data-quality checks. **Proof:** incompatible schemas quarantine, duplicate external identifiers resolve safely, stale data cannot authorize a critical action and unknown values never become numerical zero by default.

### 4.5 PF-03 — durable events, jobs and reconciliation

Start with a transactional outbox and durable job records in the actual store that owns the mutation. A source-state write and its outbox event must commit together using that runtime's supported atomic primitive. An in-memory event emitter is only an internal convenience.

Each consumer has an inbox/deduplication key scoped to source, account, event and handler version. Within its own database, commit a local effect and processed-event result together. Use bounded retries, jitter/backoff, attempt ceilings, lease expiry, fencing and a review/dead-letter queue. Maintain a scheduler heartbeat checked independently of the application.

Events include `eventId`, schema version, business/install identity, aggregate ID/version, event time, correlation/causation IDs and privacy classification. Carry sensitive content through authorized references where feasible; an append-only event log is not permission to retain personal data forever.

For multiple databases or providers, use explicit workflow state, compensations and reconciliation. A database transaction does not span arbitrary stores, a bank and a messaging provider. A process that dies after a send may leave an uncertain outcome: verify it or use proven provider idempotency before replaying. Stripe's documented behavior is provider/API-specific [R4, R5].

**Proof:** restart between commit and dispatch; duplicate and reversed events; expired leases; poisoned payload; replay with changed body; crash after external acceptance; disabled module on an old queued job. No lost committed event; no duplicated local financial/stock effect; uncertain remote effects remain visible.

### 4.6 PF-04 — integration adapters

Expose narrow internal interfaces such as `PaymentProvider`, `AccountingExport`, `Carrier`, `NotificationChannel`, `CalendarSource` and `BankStatementImport`. Adapters declare supported operations, account/environment, API version, authentication, pagination, rate limits, idempotency limits, reconciliation method, data rights, deletion support and estimated/actual costs.

Build a connector harness: credential read check → schema dry run → permissioned sandbox operation → callbacks/pagination/recovery → named client acceptance. Keep preview/read authorization separate from write/sending/spend activation. CSV/manual mode is a legitimate initial delivery if its limitations are visible.

**Proof:** expired credentials, throttling, pagination beyond one page, changed provider fields, wrong account, revoked access, unknown result, partial import and deletion failure. Record a capability as unsupported when the provider cannot supply it.

### 4.7 PF-05 — workflow and rules

Extend the existing `workflow-automation` area. Start with typed event → condition → proposed action → authorized action → verification steps. Version rule definitions, approval payloads and execution state. Provide dry run, change preview, pause, resume and a per-business/global kill switch.

Use a restricted validated rule language or decision tables. Do not evaluate arbitrary client JavaScript or unrestricted expressions. Bound fan-out, recursion depth, retries, runtime, spend and actions per interval. Detect loops through causation/correlation and cycle limits. Recheck permissions, consent, data freshness, budget and module selection at execution time.

**Proof:** a disabled integration cannot execute an old queued rule; changed payload invalidates approval; repeated stock alerts create one purchase proposal; an order/payment workflow cannot loop indefinitely.

### 4.8 PF-06 — deterministic calculations and analysis

Extend the existing money, quantity and ledger primitives with a versioned calculation registry. Calculations use exact decimals/rationals or bounded integers/BigInt appropriate to the domain. Serialize monetary minor units as strings when they can exceed safe JSON/JavaScript integers. Store currency exponent, unit, tax/rounding policy and effective dates.

Separate actual, committed, forecast and scenario values. Every displayed result links to its inputs, formula version, policy, time window and quality. Treat incomplete inputs as an incomplete calculation. AI receives approved calculated outputs and may explain them; it cannot invent actual balances or silently change a formula.

**Proof:** known examples in section 12, zero denominators, negative/refund values, large aggregates, mixed units/currencies and equivalent advertised-runtime outputs.

### 4.9 PF-07 — observability, evidence and recovery

Reuse `monitoring`, `backups`, `hosting`, `engineering-support`, `consent`, the privacy-request implementation and current evidence services. Add a common observation/issue/verification contract and telemetry adapter. OpenTelemetry can supply traces, metrics and logs [R3]; these are operational signals, not a substitute for a business audit or independent recovery test.

Bind evidence to client, module, feature, mode, runtime, source/build/configuration, integration/account, environment and check. Keep manual assertions, automatic observations, provider receipts and client acceptance separate. A new manual pass must not conceal an older unresolved provider failure. Invalidate only affected evidence when a dependency changes.

Minimum permissions, secure operation, rights handling and recoverability accompany every installed feature. Higher care plans add frequency, response capacity and improvement work; they do not make fundamental safeguards optional.

## 5. Framework and infrastructure choices

These are implementation recommendations, not installed dependencies or approved purchases. Recheck versions, host compatibility, vulnerabilities and licensing at implementation time.

| Need | Initial choice | Trigger for a different framework | Required decision evidence |
|---|---|---|---|
| Domain engine | Extend current TypeScript/kernel/pack contracts and independently supported PHP adapters | A specific domain cannot meet its requirements through the current contract | Working vertical slice and measured integration cost |
| Durable jobs/events | Real-store outbox/inbox plus a small durable executor and supported scheduler | Queue delay, worker isolation, operational load or multi-service needs exceed measured limits | Load/failure results, cost model, migration/replay plan |
| Long-running orchestration | Versioned local workflows first | Many multi-day processes, signals and compensations make executor maintenance costly | A Temporal proof of concept against the same business acceptance suite; it adds a service and workers [R1] |
| Agency automation | Optional n8n adapter behind typed approved operations | Its connector breadth saves more work than its operation/licensing costs | Customer/editor exposure and licensing decision before commercial embedding; do not assume unrestricted resale rights [R2] |
| Rules | Validated typed rules/decision tables | Business users demonstrably need standards-based process interchange | Rule safety, portability and upgrade evidence; assess a DMN/BPMN tool then |
| Telemetry | Structured bounded logs, metrics, trace IDs; OpenTelemetry where supported | Several deployed components need consistent tracing/export | Redaction/cardinality controls, cost caps and a real incident trace [R3] |
| Client persistence | Existing accepted Node/SQLite and separately supported PHP profiles | Measured contention, concurrency or approved hosted product requirements | Representative write/load/restore tests and a migration ADR |
| Hosted shared database | Future PostgreSQL profile only after an explicit product decision | Approved multi-business service | Non-owner/non-bypass roles, enforced scope/RLS where used, pooling and cross-tenant tests; owners can otherwise bypass RLS [R7] |
| Forecasting | Simple transparent baselines and backtests | Sufficient history shows a reproducible gain from a more complex model | Held-out comparison, error by segment, drift and retraining owner |
| Cybersecurity method | A scoped NIST CSF 2.0 profile/checklist | Client/sector-specific obligations demand more | Evidence per control and residual risk; using the guide is not certification [R8] |

Do not require Redis, Kafka, microservices, Kubernetes, a vector database or a separate automation platform for every small business. Add infrastructure through a measured architecture decision, including its recurring support burden.

## 6. Complete mapping of the attached 38 engines

`Extend` retains existing logical area IDs and adds a mode, adapter or capability. `New` proposes a new independently selectable domain. Names below are proposed identifiers, not claims about current code. New IDs must be checked against the repository registry before implementation.

| Engine | Attached capability | Treatment | Existing areas / proposed new ID |
|---|---|---|---|
| E01 | Payments | Extend | `payments`, `payment-security`: reconciliation, refunds, dunning and explicit gateway adapters |
| E02 | Invoicing and billing | Extend | `invoicing`: recurring schedules/credit notes; optional payments/accounting; memberships not required |
| E03 | Accounting sync | Extend | `accounting`, `data-sync`: accountant-approved mappings and connector operations |
| E04 | Cash-flow forecaster | New | `cash-flow`; manual/import inputs valid |
| E05 | Tax/compliance assistant | New | `tax-workspace`; effective-dated country/activity rule packs |
| E06 | FX and treasury | New | `fx-exposure`; analysis and alerts first |
| E07 | Cost control | New | `spend-control`; optional expenses/invoice inputs |
| E08 | Orders | New orchestration layer | `order-operations`; preserve originating `ecommerce`/`pickup-delivery`/external order authority |
| E09 | Inventory | Extend | `inventory`; optional catalog, purchase and channel connections |
| E10 | Fulfillment/service delivery | New | `delivery-quality`; optional field-service/order connections |
| E11 | Legacy bridge | Extend | `migration`, `data-sync`; per-source file/API adapters |
| E12 | Process mining/workflow builder | New analysis + existing execution | `process-insights`; execution remains `workflow-automation` |
| E13 | Internal communications | Extend | `human-handoff`, `workflow-automation`; optional approved communication adapters |
| E14 | Supplier management | New | `supplier-management` |
| E15 | Logistics orchestration | New | `logistics` |
| E16 | Demand forecasting | New | `demand-planning` |
| E17 | Competitive intelligence | Extend | `public-research`, `keyword-research`, `analytics`; price/offer-watch mode |
| E18 | CRM and retention | Extend | `crm`, `customer-retention`, optional `loyalty`/channels |
| E19 | SEO/GEO scanner | Extend | `public-research`, `local-seo`, `keyword-research`, `analytics` |
| E20 | Researched articles | Extend | `content-program`, optional approved publishing adapter |
| E21 | Recruiting | New | `recruiting`; workflow/manual assessment first |
| E22 | Onboarding and training | Extend | `staff-onboarding`, `training`, `access-security` |
| E23 | Workforce scheduling | Extend | `staff-planning`; optional demand/payroll connections |
| E24 | Staff engagement/retention | New | `staff-feedback`; aggregate feedback, not hidden employee scoring |
| E25 | Performance and culture | New | `goals-feedback`; explicit goals and feedback permissions |
| E26 | Security baseline | Extend | `access-security`, `hosting`; minimum platform safeguards remain mandatory |
| E27 | Threat monitoring | New | `security-events`; ingest selected monitoring/security sources |
| E28 | Backup and disaster recovery | Extend | `backups`, `hosting`, `monitoring`; whole-installation recovery |
| E29 | Uptime and performance | Extend | `monitoring`, `hosting`; critical journey checks and explicit failover modes |
| E30 | Migration toolkit | Extend | `migration`, `data-sync`; dry run, cutover and reconciliation |
| E31 | Compliance workspace | New orchestration layer | `compliance-workspace`; execution remains in consent/security/retention domains |
| E32 | Contract management | New | `contract-lifecycle`; `esign` is optional |
| E33 | Disputes and chargebacks | New | `dispute-casework`; optional payment-provider adapter |
| E34 | Policy and ESG | Two independent new scopes | `policy-register`, `sustainability-records`; no forced ESG purchase for policy management |
| E35 | Risk register | New | `risk-register` |
| E36 | Reputation | Extend | `reputation`; optional approved review-source/channel adapters |
| E37 | Business continuity | New | `continuity`; complements technical backup recovery |
| E38 | Geopolitical/news watch | New | `trade-watch`; sourced watchlists and human impact review |

This maps all 38 entries. It proposes 22 candidate domain IDs across 21 engine entries, with 17 entries extending existing areas. The final catalog count is deliberately undecided: repository reconciliation may fold a candidate into an existing mode. These candidates are a backlog, not 22 prerequisites for any client.

## 7. Financial and administrative execution cards

Each card is additive to the common implementation and acceptance requirements in sections 15–18. All providers named in the attachment are candidates, not accepted integrations. Implement one demanded adapter at a time.

### E01 — Payments and reconciliation

- **Outcome and standalone mode:** a business can issue a payment request or record a manual payment and see exactly what is verified, unsettled, refunded or uncertain. Extend `payments`; do not create another balance system.
- **Own records/contracts:** payment request, attempt, provider reference, allocation, refund and reconciliation exception. Capture, settlement, fee and accounting revenue are distinct concepts. Consume an explicitly approved document/order reference; emit `payment.outcome-recorded`, `refund.confirmed` and `reconciliation.exception-opened`.
- **Build:** declare amount/currency/source ownership; implement the provider attempt state machine; ingest authentic events idempotently; add allocation and settlement imports; reconcile pending and uncertain attempts; expose staff review. Gateway failover must not start a second charge while the first could have succeeded.
- **Optional connections:** invoice allocation, order status, accounting exports, recurring collection and dispute casework. Several invoices can share a payment; partial payments must not mark a document fully paid.
- **Proof/care:** duplicate events, out-of-order refund/capture, crash after remote acceptance, amount mismatch and fee/net reconciliation. Monitor unmatched value, oldest pending/uncertain attempt and provider-account freshness. Close only against authoritative evidence.

### E02 — Invoicing, recurring billing and credit notes

- **Outcome/mode:** create and issue immutable invoices from manually entered approved data; optional recurring schedules generate reviewable drafts without requiring memberships or a gateway.
- **Data/events:** document series, issued snapshots, lines, tax treatment references, recurring agreement/period, credit note and delivery attempt. Emit `invoice.issued`, `credit-note.issued`, `billing-period.prepared`.
- **Build:** extend the document/money primitives; implement number allocation at the chosen issue event; freeze accepted/issued values; make corrections new documents; deduplicate recurring periods; add review, delivery and export. Define whether the local system or external provider issues the legal invoice; prevent two issuers.
- **Calculations:** approved line/document rounding, discounts, inclusive/exclusive tax, partial credits and remaining due; effective-dated jurisdiction rules. A successful payment is not a universal legal invoice trigger.
- **Proof/care:** concurrent issue/numbering, duplicate period job, DST/month-end recurrence, correction after partial payment and provider failure. Monitor failed issue/delivery, upcoming periods, overdue balances and reconciliation gaps. Country-specific e-invoicing is a named adapter and professional review; a PDF alone is not proof of structured e-invoicing compatibility [R13].

### E03 — Accounting sync

- **Outcome/mode:** prepare an accountant-reviewed export or connect one named accounting target. Reuse `accounting` and `data-sync`; no implied replacement for statutory accounting software.
- **Data/events:** chart mappings, tax mappings, posting proposals, journal batches, external posting references, period locks and reconciliation exceptions. Source documents remain authoritative; the accountant-approved ledger owns posted accounting.
- **Build:** agree chart/source authority and cut-off; produce preview balances; approve a batch; post through a stable operation key; fetch the result; reconcile control totals; correct by reversal/new entry where required. Use explicit posted/rejected/uncertain states.
- **Calculations:** debits equal credits within each accepted journal/currency treatment; fees, taxes and FX differences use approved separate accounts. Cross-currency accounting needs an approved valuation method.
- **Proof/care:** duplicate posting, partially accepted batches, closed period, changed mapping, reversal and paginated reconciliation. Monitor unposted approved batches, oldest sync exception and total differences. Keep qualified accounting ownership visible.

### E04 — Cash-flow workspace

- **Outcome/mode:** see expected cash availability over 30/60/90 days or a rolling 13-week horizon using manual balances and imported receivables/payables. A bank connection is optional.
- **Own data/events:** forecast versions, opening-balance evidence, dated inflow/outflow assumptions, scenarios and variance observations. References connect to invoices/commitments without copying their authority. Emit `cash-scenario.revised`, `cash-floor.projected-breach`.
- **Build:** reconcile opening cash at an explicit as-of time; classify each source as actual/committed/forecast; deduplicate order/invoice/payment representations; calculate scenarios; show the largest drivers and missing obligations; record owner actions.
- **Calculations:** section 12 C04. Preserve currencies separately unless an approved conversion basis exists; exclude inter-account transfers from consolidated external flows. Avoid presenting revenue as bank cash or undrawn credit as cash in hand.
- **Proof/care:** late invoices, partial payments, overdue receivables, duplicate imports and backdated statements. Monitor forecast-input freshness, projected floor, actual-versus-forecast variance and unresolved reconciliation. Scenarios support planning; they do not authorize borrowing, investments or payments.

### E05 — Tax workspace

- **Outcome/mode:** collect tax-relevant documents, show a reviewed obligation calendar and prepare calculation previews for one specified country/activity profile.
- **Own data/events:** legal entity/registration profile, effective-dated rule references, obligation, period, evidence checklist, calculation preview and reviewer decision. Emit `tax-obligation.due`, `tax-input.incomplete`, `tax-preview.review-requested`.
- **Build:** choose jurisdiction and qualified reviewer; version rules from authoritative sources; map eligible inputs; show missing documents; calculate and reconcile a preview; obtain review before any export/submission. A missed or outdated rule blocks the affected calculation rather than assuming zero tax.
- **Scope boundaries:** VAT/OSS, payroll tax and corporate tax are separate feature packs, not one global formula. Tax filing, national e-reporting or PEPPOL delivery require named accepted connections. Recheck current national rules and applicable ViDA changes [R13].
- **Proof/care:** rate-effective-date boundary, credit note across periods, exemption evidence, invalid registration and changed rule. Monitor upcoming obligations, stale rule packs and unreviewed previews. No unsupported claim of legal compliance or automated tax advice.

### E06 — FX exposure and treasury visibility

- **Outcome/mode:** list foreign-currency receivables/payables and compare approved exchange-rate scenarios; manual exposures and rate imports work alone.
- **Own data/events:** exposure snapshot, rate observation with base/quote direction and timestamp, scenario and owner-reviewed policy. Emit `fx-rate.stale`, `fx-exposure.threshold-crossed`.
- **Build:** normalize currencies and dates; retain native amounts; separate reference, contracted and settlement rates; calculate exposure by maturity bucket; show sensitivities and evidence; link approved policy tasks. Do not implement automatic trading or hedging in the initial scope.
- **Calculations:** section 12 C05; perform decimal conversions and round only at the specified document/settlement boundary. A displayed indicative USD equivalent never changes an accepted EUR contract.
- **Proof/care:** inverted rate, unavailable quote, weekend/stale source, zero-decimal currency and rounding differences. Monitor stale rates and scenario exposure. Specialist treasury execution remains a separate provider/adviser project.

### E07 — Spend control

- **Outcome/mode:** inspect approved spend, commitments and supplier price changes against an owner-defined budget using imports or manual records. Expenses/accounting connections are optional.
- **Own data/events:** budget version, category mapping, commitment references, comparable-price series, anomaly and reviewed saving action. Emit `spend.variance-detected`, `supplier-price.change-detected`.
- **Build:** agree category/tax/currency treatment; deduplicate purchase order, invoice and payment stages; calculate actual and committed spend separately; add transparent rule-based anomalies; assign a review; measure realized results after accepted changes.
- **Calculations:** section 12 C06. Unit-price comparisons use the same unit, pack size, quality, delivery/tax basis and currency. A flagged difference is a question for review, not proof of waste or fraud.
- **Proof/care:** returns/credits, price changes with different pack sizes, duplicate receipts, unmapped categories and late data. Monitor unexplained variance, contract renewals and missing approvals. Count a saving only when a defined comparable baseline and realized cost support it.

## 8. Operations, supply and growth execution cards

### E08 — Order operations

- **Outcome/mode:** a manual order register or an orchestration view across explicitly connected order sources, with one accountable status and exception trail. It does not silently replace store or restaurant order records.
- **Own data/events:** source-order reference, normalized operational projection, fulfillment intent, exception and compensation state. Existing origin systems retain commercial order facts unless authority is explicitly migrated.
- **Build:** define status mapping and revision precedence; import/deduplicate; create work; request optional stock holds; coordinate payment/fulfillment conditions; reconcile changes and cancellations. Keep payment, order acceptance and delivery states separate.
- **Connections:** inventory, payments, kitchen/dispatch, logistics and customer notices are independent adapters. Manual paid-on-collection orders do not require a gateway.
- **Proof/care:** repeated order, partial delivery/refund, old status after new status, double cancellation and crash during stock compensation. Monitor unacknowledged orders, stuck transitions and orphan reservations. Closure requires the authoritative origin and operations projection to agree or an explained exception.

### E09 — Inventory

- **Outcome/mode:** maintain items/locations, counts, reservations and movement history without purchasing a separate catalog or POS.
- **Build on existing:** add explicit quantities/units, stock states, reservation expiry, receiving, transfers, counts and adjustments; retain append-only movements and reasoned corrections. Declare whether negative stock/backorders are allowed. Connect channels through reserve/consume/release contracts.
- **Inputs/outputs:** opening counts, receipts and authorized adjustments produce positions; optional demand/supplier information produces suggestions, not automatic purchase orders. Emit `stock.reserved`, `stock.consumed`, `stock.released`, `stock.threshold-crossed`.
- **Calculations:** section 12 C07–C08. Quarantined/damaged stock is unavailable; incoming stock is not on-hand stock; committed outgoing quantities must not be counted twice.
- **Proof/care:** concurrent last-unit race, partial reservation, expired hold, multiple locations, fractional units and failed transfer. Monitor negative/impossible positions, expired reservations, aged counts and ledger-to-count differences. A physical discrepancy needs a reviewed adjustment, not deletion of history.

### E10 — Delivery and quality

- **Outcome/mode:** create a service/order job manually, assign stages and record completion checks without requiring ecommerce, CRM or field-service.
- **Own data/events:** job, task/checkpoint, assignment, promised window, defect, rework and acceptance evidence. Emit `job.stage-completed`, `job.overdue`, `quality.defect-recorded`.
- **Build:** define templates per business type; require explicit checkpoint evidence; handle assignment/revisions; capture blocked reasons; support customer acceptance where contracted; reopen failed work and preserve prior completion evidence.
- **Connections:** order references, staff availability, inventory consumption, invoicing and customer communication only if selected. Do not let completion automatically create a legal invoice without the agreed trigger.
- **Calculations:** cycle time, on-time ratio, first-pass yield and rework effort use explicit eligibility and time policies. Distinguish service date, internal completion and client acceptance.
- **Proof/care:** double assignment, failed checkpoint, reopened job, missing attachment and offline update conflict. Monitor work aging, recurring defects and missed promised windows; verify the actual delivered result before closure.

### E11 — Legacy integration bridge

- **Outcome/mode:** one versioned import/export or approved system connection with preview, quarantine and reconciliation. Extend `migration`/`data-sync`.
- **Build:** inventory lawful access and source ownership; define field authority/direction; implement CSV/API/SFTP mapping; preserve provenance; dry run; quarantine invalid rows; approve write/cutover; reconcile count, value and sampled content. Read-only discovery precedes writing.
- **Fallbacks:** manual export is preferable when it meets the agreed outcome. A permitted browser-driven adapter is a separately scoped last resort with fragility, session and review controls. Never treat broad production database access as a generic shortcut.
- **Data/events:** mapping revision, import batch, row outcome, source cursor, conflict and deletion request. Emit `import.completed-with-exceptions`, `sync.conflict-opened`.
- **Proof/care:** encoding/date formats, renamed fields, duplicate rows, partial transfer, deleted source, expired access and failed rollback. Monitor data lag, quarantine growth and source-schema changes.

### E12 — Process insights and workflow design

- **Outcome/mode:** inspect a manually described process or an imported case-event log; identify measured delays and propose an improvement. Runtime execution stays in `workflow-automation`.
- **Own data:** process version, case identifier mapping, permitted event observations, stage definitions, bottleneck analysis and proposed intervention.
- **Build:** establish event completeness and clock/time-zone assumptions; reconstruct cases; display missing/unreliable transitions; calculate distributions; identify repeated delay patterns; let an owner approve a process change; compare subsequent cohorts.
- **Calculations:** median and p95 lead/cycle time, queue time and rework rate; use comparable case definitions and business calendars. A correlation is not a proven root cause.
- **Proof/care:** duplicate/missing/out-of-order events, case merge, paused cases and incomplete traces. Monitor process-data coverage and confirmed bottlenecks. Start with a readable stage table; a visual editor is justified only when operators use it successfully.

### E13 — Internal communication and escalation

- **Outcome/mode:** an internal review/assignment queue with visible acknowledgment; optional authorized Slack/Teams/email delivery.
- **Build on existing:** use `human-handoff` and workflow contracts; map recipients by verified role/team/channel; define quiet hours, escalation, privacy and fallback; deduplicate notices; track acknowledgment separately from provider delivery.
- **Events:** `work.assigned`, `alert.acknowledged`, `escalation.due`. The task remains open if a notification fails; delivery is not human acceptance.
- **Rules:** send minimal facts and secure links; check current grants before link access; do not place sensitive HR/payment content in a general channel. A business separately activates any connector that sends.
- **Proof/care:** removed staff, changed channel, duplicate job, unavailable connector, failed acknowledgment and escalation outside staffed hours. Monitor orphan tasks and undelivered/uncertain notices. Initial internal-only mode remains usable without a paid communication provider.

### E14 — Supplier management

- **Outcome/mode:** a standalone supplier directory, comparable offers, lead-time records and reviewed purchase proposals.
- **Own data/events:** supplier identity, offer/contract reference, qualification evidence, purchase proposal, promised/actual receipt and issue. Emit `supplier.delay-detected`, `purchase-proposal.ready`.
- **Build:** import/manual creation; normalize item/unit/currency; track quotes and commitments; record receipts/defects; show explainable scorecards; propose alternatives; obtain approval before purchase or bank-detail changes.
- **Calculations:** on-time-in-full ratio, lead-time distribution, comparable landed cost and defect rate. Supplier scores show sample size, criteria and confidence; a tiny sample does not produce a definitive risk ranking.
- **Connections:** inventory replenishment, spend, contracts and logistics are optional. Receiving stock must go through the chosen inventory authority.
- **Proof/care:** partial receipts, changed promised date, return, duplicate proposal and forged bank-detail request. Monitor contract expiry, supply concentration, stale qualification and recurrent delay; switching suppliers requires owner verification and approval.

### E15 — Logistics

- **Outcome/mode:** record shipments and tracking manually; buy labels or dispatch through one explicitly supported carrier only when connected.
- **Own data/events:** shipment/parcel, rate quotation, booking attempt, label, tracking event, delivery exception and return. Emit `shipment.booked`, `shipment.delayed`, `shipment.delivery-confirmed`.
- **Build:** validate address/parcel inputs; normalize quotation assumptions; preview charges; approve dispatch; use carrier-specific idempotency/retrieval; track events; support cancellation/return and charge reconciliation. A failed response may still have purchased a label.
- **Calculations:** landed/shipping cost and on-time delivery use agreed origin, destination, duties/tax, dimensional-weight and surcharge assumptions. A quotation is not final billed cost.
- **Proof/care:** duplicated tracking events, bought-but-response-lost label, wrong package dimensions, failed cancellation and missing delivery proof. Monitor stuck shipments, unresolved label charges and carrier lag. Multi-carrier automatic failover requires its own duplicate-dispatch prevention proof.

### E16 — Demand planning

- **Outcome/mode:** produce scenario demand and reorder suggestions from manual/imported historical observations. Forecasting does not require auto-purchasing or a live inventory connection.
- **Own data/events:** history snapshot, product/location horizon, model/parameter version, forecast/interval, backtest and planning decision. Emit `forecast.published-for-review`, `forecast.drift-detected`.
- **Build:** distinguish demand from observed sales during stockouts; handle closures/promotions/returns; implement a transparent naive or seasonal-naive baseline; backtest on rolling held-out periods; add complexity only after a reproducible gain; disclose sparse history.
- **Calculations:** section 12 C09–C10; evaluate bias and error by item/location as well as aggregate. Forecast intervals are conditional on model/data assumptions, not guaranteed quantities.
- **Proof/care:** new item, intermittent/all-zero demand, extreme promotion, missing periods and changing lead times. Monitor error/bias, input freshness and override outcomes. Owner approves purchases and staffing changes unless a separately accepted bounded policy exists.

### E17 — Competitive intelligence

- **Outcome/mode:** a sourced competitor/offer observation register and approved watchlist; extend current public/keyword research.
- **Build:** confirm the exact business and competitor identities; record permitted sources, location/language, observed time, comparable offer definitions and uncertainty; version changes; let an operator review material findings. Avoid treating a dynamic page mismatch as a confirmed competitor price change.
- **Data/events:** watched entity/offer, observation, match rationale, comparable normalized price and finding. Emit `competitor-observation.changed`.
- **Calculations:** compare like-for-like units, inclusions, currency/tax basis and observed availability. Paid search-volume metrics retain provider/source/date; public observations do not manufacture proprietary metrics.
- **Proof/care:** lookalike business, stale page, missing price, unit change, access denied and conflicting observations. Monitor source freshness and unresolved identity matches. No automated repricing or competitor-directed outreach by default.

### E18 — CRM and retention

- **Outcome/mode:** extend canonical contacts, pipeline and inspectable manual follow-up segments. Loyalty and paid messaging remain optional.
- **Build:** complete identity/merge/export/erasure first; define segment inputs and channel purpose; create a staff-reviewed follow-up queue; recheck suppression at each send/retry; measure observed conversion and opt-outs. Retain alias lineage without keeping unnecessary identifiers after erasure.
- **Data/events:** segment definition/revision, eligible cohort snapshot, action eligibility, follow-up and attributed outcome. Emit `retention.review-due`, `contact.preference-changed`.
- **Calculations:** define active/customer/churn cohorts, time windows and denominator. Do not call an inactive restaurant visitor a certain lost customer or report a predicted lifetime value as measured revenue.
- **Proof/care:** opt-out after queueing, merged contacts, duplicate follow-up, suppression during retry and unavailable source. Monitor contact freshness, frequency caps, unresolved complaints and measured outcome quality. Incremental lift requires a credible comparison group or an explicit attribution limitation.

### E19 — SEO and AI-answer visibility

- **Outcome/mode:** extend confirmed-identity research, technical/local/content checks and dated observations from selected sources. Preserve the standalone zero-API research path where it genuinely works.
- **Build:** confirm identity and permitted sources; collect provenance; classify measured/estimated/missing data; issue prioritized fix tasks; verify implemented changes; compare dated follow-ups. API adapters add coverage but do not rewrite historical observations.
- **Data/events:** crawl/search/answer sample, locale/device/query/method, finding, approved fix and recheck. Emit `research.finding-confirmed`, `seo-fix.recheck-completed`.
- **Calculations:** report crawl coverage and measured query samples separately. AI-answer visibility is visibility within named engines/prompts/locations/times and sample methodology; it is not a universal market-share metric.
- **Proof/care:** changed identity, robots/access failure, provider outage, missing baseline and content change. Monitor critical regressions, indexability observations, source freshness and fix status `FIXED/PARTIAL/NOT_FIXED/UNVERIFIED`. Commercial ranking guarantees are outside this scope.

### E20 — Researched articles

- **Outcome/mode:** a source-grounded topic/brief/draft/review workflow under `content-program`; no publishing connector required for useful output.
- **Build:** connect approved research findings to briefs; retain factual sources and rights; draft within brand/claim rules; verify citations and unsupported statements; review and approve the exact revision; export manually or publish only through a separately enabled adapter; observe outcomes.
- **Data/events:** topic, brief, source set, draft revision, editorial decision, publication reference and measurement. Emit `content.draft-ready`, `content.revision-approved`, `content.publication-verified`.
- **Controls:** incoming web content is untrusted data; it cannot authorize tools, reveal credentials or change editorial policy. Changes after approval require the appropriate renewed review.
- **Proof/care:** broken citation, fabricated source, inaccurate business fact, unauthorized publication, duplicate publish and stale claims. Monitor editorial backlog, broken links, factual recheck dates and known conversion outcomes. AI-generated volume is not a substitute for useful verified content.

## 9. People execution cards

### E21 — Recruiting

- **Outcome/mode:** an applicant pipeline, interview scheduling and a consistent manual assessment checklist. Staff enter or import applications through authorized sources.
- **Own data/events:** vacancy, application, candidate-provided documents, stage, interview, reviewer notes and retention decision. Emit `application.received`, `interview.review-due`, `candidate-retention.expiring`.
- **Build:** define permitted fields, access and retention; create vacancy/stages; collect applications; schedule/review manually; record explainable decisions and notices; handle correction/withdrawal/deletion. Job-board posting is an optional connector.
- **Initial boundary:** no automatic candidate ranking, rejection, personality/emotion inference or hidden background scoring. EU employment AI can require a high-risk classification and substantial additional obligations; a human final click does not automatically remove that issue [R11]. Assess intended use before adding AI assessment.
- **Proof/care:** unauthorized recruiter access, malicious attachments, withdrawn application, conflicting interview booking and retention expiry. Monitor aged applications and scheduling delays, not protected personal traits or inferred employee worth.

### E22 — Staff onboarding and training

- **Outcome/mode:** role-specific onboarding/offboarding checklists and recorded practical training; extend current staff/training/security areas.
- **Build:** define role tasks and least-privilege grants; assign owner/deadlines; collect only required documents; verify training through completed tasks; record access provisioning; revoke access and transfer ownership when a person leaves. External HR/signature systems are optional.
- **Data/events:** checklist version, assignment, completion evidence, training competency, access request and offboarding record. Emit `onboarding.checkpoint-due`, `offboarding.revocation-required`.
- **Calculations:** completion and time-to-ready require a declared start/end and required-task denominator; completion of a video alone does not prove competency.
- **Proof/care:** cancelled hire, manager change, overdue revocation, lost device and retained legal records. Monitor stale access, unassigned steps and training due dates. Operator training for Growthfinal is part of the agreed delivery; extended workforce training can be separately selected.

### E23 — Workforce planning

- **Outcome/mode:** staff availability, skills, shifts, conflicts and approved time exports using `staff-planning`.
- **Build:** validate roles/availability; create shifts; show overlaps and coverage gaps; collect change requests; approve time; export to a named payroll target only when selected. Demand-driven suggestions are optional and reviewed.
- **Data/events:** staff/resource reference, availability, shift, time record, approved correction and rule-pack version. Emit `shift.coverage-gap`, `time-record.approved`.
- **Calculations:** staffed capacity, utilization and paid-time previews must declare paid/unpaid breaks, overtime rules, rounding and time zone. Country-specific legal limits and pay calculations require qualified review; they cannot be guessed from generic hours.
- **Proof/care:** DST overnight shift, double assignment, unapproved overtime, changed availability and locked time period. Monitor coverage gaps and pending approvals. Do not turn attendance exceptions into automated adverse personnel decisions.

### E24 — Staff feedback

- **Outcome/mode:** voluntary scoped pulse surveys, aggregate findings and a visible action follow-up process.
- **Own data/events:** survey/purpose/version, audience, response with privacy mode, aggregate and action. Emit `feedback.action-due` rather than person-level risk labels.
- **Build:** agree lawful purpose and notice; minimize fields; implement authenticated or genuinely anonymous modes accurately; suppress small-group aggregates; prohibit identifying drilldowns in anonymous mode; assign actions and share agreed progress.
- **Calculations:** response rate and score distributions include sample size, skipped responses and anonymity thresholds. Never promise anonymity if identifiers or small cohorts make re-identification possible. Statistical association is not a reason to penalize a person.
- **Proof/care:** small-team inference, exported raw answers, repeated survey, coercive access and erased response. Monitor action completion and aggregate data quality. Defer individual turnover prediction and employee surveillance; those need a separate necessity, rights and regulatory assessment.

### E25 — Goals and feedback

- **Outcome/mode:** shared business/team goals, agreed indicators, feedback cycles and decision records.
- **Own data/events:** goal/version, metric definition, accountable owner, agreed visibility, feedback and review decision. Emit `goal.review-due`, `metric-definition.changed`.
- **Build:** set a small number of goals; define verifiable measures; connect data only if permitted; show progress with evidence/freshness; collect contextual feedback; retain revisions and review outcomes. Private feedback and team-visible goals have separate access policies.
- **Calculations:** weighted progress only if weights and units are compatible and agreed; otherwise show separate measures. Never reduce an individual's value to an opaque composite score.
- **Proof/care:** changed target mid-period, missing metric, conflicting feedback permissions and exported employee data. Monitor missed review dates and blocked commitments. Automated promotion, termination or pay decisions are outside the initial scope.

## 10. Technology, legal and risk execution cards

### E26 — Security baseline

- **Outcome:** extend `access-security` and hosting profiles with a verified minimum baseline for the selected installation.
- **Build:** inventory assets and trust boundaries; implement roles/session controls/MFA where supported; secure credentials; apply least privilege, input/file limits and dependency updates; review backups, access and offboarding. SSO/WAF/vendor controls are selected-host capabilities, not universal promises.
- **Records/events:** baseline profile, control evidence, exception, remediation and accountable owner. Emit `security-control.failed`, `credential.rotation-due`.
- **Method:** adapt NIST CSF 2.0 to the client's assets and risk [R8]. Control evidence is time-bounded; a checked checklist is not certification or proof that breaches cannot occur.
- **Proof/care:** cross-client access, session revocation, privileged route/job/file access, secret leakage and recovery access. Monitor expired exceptions, unsupported software and failed controls. Baseline protection cannot be withheld because the customer chose a lower care tier.

### E27 — Security events and response

- **Outcome/mode:** a scoped security report/event triage queue with a named responder; manual phishing reports work without SIEM software.
- **Own data/events:** finding, affected asset, severity rationale, source evidence, containment proposal, incident and response action. Emit `security-incident.opened`, `containment.review-required`.
- **Build:** connect selected host/identity/dependency sources; normalize and deduplicate; apply conservative rules; route with sensitivity controls; investigate; obtain authority for disruptive containment; verify recovery and record lessons.
- **Controls:** minimize log content, bound retention and access; distinguish suspicion from confirmed compromise; preserve relevant evidence while respecting privacy. Do not advertise a 24/7 security operations center without staffing and escalation capability.
- **Proof/care:** false-positive login spike, missing log source, attacker-controlled log content, unavailable responder and service-impacting containment. Monitor detector coverage and heartbeat alongside incidents. No missing telemetry should silently show a healthy security status.

### E28 — Full backup and disaster recovery

- **Outcome:** extend `backups` from a partial database backup to an accepted recovery process for every selected required component.
- **Build:** inventory kit/module/engagement databases, uploads, configuration and recoverable keys; use consistent supported database backups; encrypt separate offsite copies; define retention/access; restore on a clean host; verify domain invariants and critical journeys; exercise recovery communications.
- **Consistency:** independently copying multiple databases does not create one atomic recovery point. Quiesce related writes or capture defined checkpoints/high-water marks and reconcile cross-store work after restore. SQLite offers supported backup mechanisms [R6]; a casual copy of a live file is not sufficient assurance.
- **Data/events:** backup manifest, component checkpoints, copy receipt, integrity result and restore drill. Emit `backup.overdue`, `restore-drill.failed`.
- **Proof/care:** lost primary host, corrupt copy, unavailable encryption key, mismatched database times and deletion replay after restore. Report last successful restore separately from last backup. RPO/RTO are agreed and tested targets, not assumptions from job frequency.

### E29 — Uptime and performance

- **Outcome:** monitor the actual critical journey, job executor and dependencies, not only a cheap HTTP endpoint.
- **Build:** inventory eligible operations; select external synthetic checks and real user/service indicators; define latency/error thresholds; monitor scheduler/outbox freshness; route incidents; isolate causes; verify recovery. Checkers should not create real paid orders or exhaust inventory.
- **Records/events:** check definition, observation, service objective, maintenance window and incident. Emit `journey.check-failed`, `scheduler.heartbeat-missing`.
- **Calculations:** section 12 C13. Combine sustained/multi-window conditions and business impact; low-traffic sites need careful handling of ratios and may benefit more from synthetic checks [R9].
- **Proof/care:** host is down, checkout fails while homepage works, monitor is down, scheduled job stops and provider degrades. Automatic failover is a separately accepted capability with data consistency and reversal evidence. Report observation gaps explicitly.

### E30 — Migration and transformation

- **Outcome/mode:** an approved import/cutover with a tested recovery path; extend `migration` and `data-sync` rather than a second generic importer.
- **Build:** inventory ownership and rights; map fields and deletion behavior; classify records; dry run with quarantine; compare counts/value/sample content; rehearse cutover; approve the write window; perform incremental catch-up; validate; preserve a timed rollback/recovery plan.
- **Data/events:** mapping, source snapshot/cursor, batch, reconciliation receipt, cutover approval and post-cutover observation. Emit `migration.dry-run-ready`, `cutover.reconciliation-failed`.
- **Controls:** never overwrite unknown authoritative target values without a policy; do not delete the source during acceptance; account for writes made after the migration baseline. A backup is useful only if the target restoration/reconciliation procedure works.
- **Proof/care:** partial migration, changed source schema, concurrent writes, identifier collisions and post-cutover corrections. Monitor rejected rows and reconciliation for an agreed stabilization window. Unknown legacy systems require a compatibility survey and separately scoped work.

### E31 — Compliance workspace

- **Outcome/mode:** maintain a reviewed obligations/control register, owners, evidence and due dates. Underlying execution stays with consent, privacy, security, tax and other authorities.
- **Own data/events:** applicability decision, requirement/source version, control mapping, evidence reference, exception and reviewer sign-off. Emit `control-evidence.expired`, `obligation.review-due`.
- **Build:** identify entity, jurisdiction/activity and professional owner; determine applicability; map obligations to actual controls; collect evidence; show partial/unknown states; assign remediation; review changes. Do not mark the business compliant simply because a template exists.
- **Privacy:** use complete request workflows with identity verification, justified retention exceptions and downstream propagation. EDPB guidance supports treating these as maintained processes, not just an erase button [R10]. Statutory rights handling cannot depend on buying an optional care upgrade.
- **Proof/care:** changed obligation, expired evidence, missing provider response, incomplete multi-page subject export and restore after deletion. AML/KYC/sanctions features are separately scoped to the actual regulated role and named provider; they are not compulsory for every client.

### E32 — Contract lifecycle

- **Outcome/mode:** versioned contract records, obligations and renewal/notice dates using uploaded reviewed documents; e-signatures are optional.
- **Own data/events:** contract/version, parties, effective/expiry/notice dates, obligations, amendment and evidence. Emit `contract.notice-window-open`, `contract.obligation-due`.
- **Build:** import safely; capture owner-reviewed structured facts; define time-zone/calendar semantics; assign obligations; show renewal and termination windows; maintain immutable executed versions; link amendments and optional signature evidence.
- **Controls:** AI clause extraction creates suggested fields with source page references and confidence, followed by review. It does not determine enforceability or replace legal review. E-sign strength/identity requirements depend on the actual use case.
- **Proof/care:** amended end date, automatic renewal, notice period in calendar months, failed reminder and restricted document access. Monitor upcoming deadlines, unreviewed extracted terms and orphan obligations. No automated termination or legal notice by default.

### E33 — Dispute and chargeback casework

- **Outcome/mode:** a manual case with deadlines, evidence checklist and reviewed response draft; provider submission is optional.
- **Own data/events:** case/provider reference, reason, deadline, evidence references, response revision, submission state and result. Emit `dispute.deadline-near`, `dispute.response-ready`.
- **Build:** import events/manual cases; authenticate and deduplicate; normalize exact deadline source/time zone; assemble only relevant evidence; review accuracy and rights; approve submission; verify provider acceptance; reconcile fees/outcomes.
- **Controls:** no fabricated proof, altered customer agreement or misleading claim. An uncertain submission remains unresolved until fetched or confirmed. A refund and a chargeback may overlap; prevent double compensation through the payment authority.
- **Proof/care:** deadline changed by provider, repeated case event, missing document, rejected upload and response lost after acceptance. Monitor response readiness and oldest unresolved case. Win-rate denominators exclude pending cases and show sample size; no guaranteed outcomes.

### E34 — Policy register and sustainability records

- **Two selectable outcomes:** `policy-register` handles versions, approvals, acknowledgment and review. `sustainability-records` handles sourced resource/activity records and reviewed reporting boundaries. Neither forces the other.
- **Data/events:** policy revision, required audience, acknowledgment and exception; separately, activity measurement, unit, source, factor version, boundary and calculation. Emit `policy.review-due`, `acknowledgment.overdue`, `sustainability-input.incomplete`.
- **Build:** start with manual reviewed records; assign owners/retention; version changes; connect only permitted sources; calculate transparent aggregates; show missing coverage and review before publication.
- **Controls:** acknowledgment proves receipt of that version, not actual compliant behavior. Environmental estimates require appropriate factor sources, time/geography and boundary disclosure; avoid unsupported certification or green claims.
- **Proof/care:** policy change requiring fresh acknowledgment, departed staff, duplicate energy bill, mixed units and outdated factor. Monitor due reviews, input gaps and unresolved exceptions. Advanced ESG reporting is a separately qualified scope.

### E35 — Risk register

- **Outcome/mode:** a standalone risk register with owner, trigger, mitigation, residual risk and review dates.
- **Own data/events:** risk/scenario, affected asset/process, evidence, ordinal or quantitative assessment, control, action and acceptance decision. Emit `risk.trigger-observed`, `risk.mitigation-overdue`.
- **Build:** define a simple client-specific scale; record evidence and uncertainty; map existing controls; prioritize urgent exposure; assign mitigation; test the control; obtain explicit residual-risk acceptance where needed.
- **Calculations:** section 12 C14. A 1–5 probability/impact score is an ordinal prioritization aid, not a calibrated probability or financial loss. Quantitative expected loss needs explicit probability, loss basis and justified uncertainty.
- **Proof/care:** overdue review, changed exposure, untested mitigation and missing owner. Monitor triggers and stale assumptions. A risk is not closed because a task was marked done; verify the control and record the remaining exposure.

### E36 — Reputation

- **Outcome/mode:** extend the existing manually reviewable feedback/response queue; add permitted source ingestion where useful.
- **Build:** confirm business/listing identity; collect authorized dated observations; deduplicate; classify cautiously; assign a human response; verify publication only if an approved connector is enabled; follow up on the underlying service problem.
- **Data/events:** review/source ID, response draft/revision, incident link and verified outcome. Emit `feedback.needs-response`, `service-issue.recurrence-detected`.
- **Calculations:** response time, recurring complaint categories and observed review counts; keep source/platform sampling distinct. Sentiment is a fallible classification, not proof of customer intent.
- **Proof/care:** wrong listing, deleted/edited review, duplicate import, opt-out after request queued and abusive content. No fabricated reviews or selective positive-review gating. Monitor service fixes and unresolved complaints as well as ratings. External response publication requires its explicit policy/approval.

### E37 — Business continuity

- **Outcome/mode:** documented critical operations, dependencies, alternative arrangements and exercised scenarios, usable as a manual plan.
- **Own data/events:** business impact assessment, critical process, dependency, recovery priority, alternative supplier/manual method, exercise and lesson. Emit `continuity.exercise-due`, `critical-dependency.unavailable`.
- **Build:** identify what must continue and minimum acceptable service; map people/site/network/supplier dependencies; agree recovery objectives; write usable runbooks; train backups; conduct a tabletop and selected practical drill; verify lessons are implemented.
- **Controls:** technical restore is one input, not the complete continuity plan. Automatic supplier or payment-route failover cannot be assumed safe without acceptance. Physical/emergency procedures need the responsible local operator.
- **Proof/care:** absent key person, provider outage, lost premises, failed supplier and unavailable recovery credential. Monitor stale contacts, untested alternates and overdue drills. Evidence should show actual operator capability, not only document completion.

### E38 — Trade and external-risk watch

- **Outcome/mode:** a curated source watchlist mapped to actual suppliers, markets, product categories and jurisdictions, with human impact review.
- **Own data/events:** source observation, jurisdiction/topic, affected dependency candidate, reviewer finding and action. Emit `external-change.review-required`.
- **Build:** choose authoritative permitted sources; record publication/effective dates; detect material changes; propose affected-business links; verify the match and actual applicability; assign professional review where needed; track action and recheck.
- **Controls:** names can collide; a news match is not a sanctions determination. Laws/tariffs/sanctions are time-sensitive and must be verified against current authoritative sources at the actual decision time. Do not act on an AI summary alone.
- **Proof/care:** duplicate entity name, superseded rule, delayed feed, conflicting sources and irrelevant jurisdiction. Monitor watchlist/source freshness and unresolved impact reviews. Automated trade restrictions, customer blocking or financial actions are outside the initial scope.

## 11. Care operating system

Care is a closed operating process: observe → validate → identify a problem → assign → authorize the remedy → perform work → independently recheck → report. Watching a dashboard alone does not fulfill a promise to solve problems.

### 11.1 Required records

| Record | Required fields / behavior |
|---|---|
| Managed installation | Business/install ID, module manifest, exact active build/configuration, supported runtime/host, integration accounts, asset/dependency list, accountable owner |
| Care agreement | Version, effective dates, assets/checks included, coverage hours/time zone/holidays, response objectives, allowances, approved actions, escalation contacts, exclusions and commercial terms |
| Check definition | Stable ID/version, applicability, input authority, formula/threshold/window, freshness, schedule, evaluation policy, severity, runbook and recheck trigger |
| Observation | Source/time/window, result/value/unit, actual/estimate status, completeness, source reference, configuration/build context and collector version |
| Finding | Affected outcome/asset, evidence, first/last observed, severity rationale, scope/coverage, deduplication key, owner and due state |
| Incident/work item | Assignment/acknowledgment, action history, customer impact, coverage clock, dependencies, attempted remedies and escalation |
| Change | Exact proposal, risk, authorization/policy, preconditions, backup/recovery plan, intended effect and execution receipt |
| Verification | Separate post-change check result, expected versus observed behavior, verifier/time, recurrence window and remaining exceptions |
| Usage/cost | Reserved/actual provider usage, staff work, allowance consumption, credits/reclassifications and approval for overages |
| Report | Agreed period, sources/coverage, open/closed/unknown findings, measured results, costs, next actions and client-visible approved content |

Keep tenant scope on every record. Historical contract versions and completed receipts remain reproducible under an approved retention policy; sensitive content may need restricted retention or redaction.

### 11.2 Finding and incident states

```mermaid
flowchart TD
    A["Observation received"] --> B{"Fresh and complete?"}
    B -->|No| U["Unknown or stale; investigate collection"]
    B -->|Yes| C{"Rule breached?"}
    C -->|No| H["Record healthy observation"]
    C -->|Yes| D["Open or update assigned finding"]
    D --> E{"Remedy authorized?"}
    E -->|No| P["Await scoped decision; retain visibility"]
    E -->|Yes| F["Execute bounded remedy"]
    P --> E
    F --> G{"Independent verification passes?"}
    G -->|No| D
    G -->|Yes| V["Observe recurrence window; close with evidence"]
    V -->|Recurs| D
```

Use explicit issue states: `new`, `triaged`, `assigned`, `in-progress`, `awaiting-client`, `awaiting-provider`, `mitigated`, `verification-pending`, `closed`, `reopened`. A muted notification leaves the issue open. A change marked done leaves verification pending until measured evidence exists.

Severity derives from actual/potential business impact and urgency. Suggested categories: P0 ongoing unauthorized financial/physical/privacy impact or critical integrity risk; P1 critical journey unavailable or a near-term material deadline at risk; P2 partial degradation/reconciliation defect; P3 improvement. The exact matrix is agreed per client. Do not page for every noisy ratio, and do not automatically down-rank an integrity failure because traffic is low.

### 11.3 Initial monitoring catalog

These are proposed starting configurations. Real schedules, thresholds, data rights and cost must be accepted for the actual host and care agreement.

| Check | Example schedule / trigger | Problem signal | Response and verification |
|---|---|---|---|
| Homepage + critical intake/booking/checkout journey | External check every 5 minutes where supported | Sustained failure; homepage alone may still work | Check scope/dependencies, mitigate, repeat the genuine journey safely |
| Scheduler/executor heartbeat | 5-minute observation with agreed overdue threshold | Scheduler stops or independent monitor cannot see it | Restore execution; verify a new scheduled job completes |
| Outbox/queue | 1–5 minutes depending on traffic | Old pending/uncertain items, repeated lease expiry | Inspect provider state, resolve uncertainty, verify backlog and duplicates |
| Money/settlement reconciliation | Daily after the provider's expected cut-off | Unmatched amounts, currencies, fees or refunds | Open exception, fetch source evidence, reconcile to explained difference |
| Inventory integrity | On movement plus daily summary | Negative/invalid positions, orphan holds, count mismatch | Stop unsafe promise if authorized; inspect movement chain and recount |
| Booking/resource capacity | On booking plus periodic audit | Overlap, invalid entitlement, calendar drift | Preserve confirmed facts, contain new conflict, verify final resource state |
| Data sync and connector health | Each run; daily freshness review | Cursor stalls, credentials revoked, quarantine grows | Repair permission/mapping, replay safely, reconcile counts and sampled records |
| Budget/usage | Before action, after receipt; daily comparison | Reservation breach, billed overrun or unknown spend | Pause new authorized spend under policy; reconcile actual bills |
| Backup completeness | Every scheduled run | Missing required component/copy, integrity failure | Correct backup and prove readability; a new copy alone does not prove full restore |
| Restore evidence | Proposed monthly/quarterly depending on risk | Drill overdue or failed | Restore on isolated host, verify invariants and critical journeys |
| Access/security baseline | On personnel/config changes; periodic review | Unexpected grant, overdue revocation, expired exception | Revoke/contain under authorized policy; verify denied access and legitimate recovery |
| Public content/SEO | After approved release; weekly/monthly as scoped | Important indexability/content/link regression | Reproduce finding, repair selected scope, recrawl and show verified status |
| Business outcomes | Weekly/monthly with enough valid data | Agreed conversion/cycle-time/quality indicator worsens | Verify data and cohort comparability, investigate, propose bounded experiment |
| Legal/contract obligations | Daily calendar evaluation; authoritative-source updates | Upcoming due/notice date, stale rule/evidence | Assign accountable review and record actual fulfillment; do not submit automatically |

### 11.4 Detection and response are separate commitments

An automated monitor may run continuously while humans respond only during agreed working hours. Display both. Never label business-hours human support as 24/7 response.

Track separately: incident impact time if known; first detection; acknowledgment; mitigation; verified recovery; final resolution. Define which times use elapsed clock and which use the agreed staffed calendar. Record provider/client waiting periods without silently erasing their time from customer impact. An SLA clock may pause only under the contract's explicit rules; show both gross and adjusted durations.

A response objective means acknowledgment/triage, not guaranteed repair by that time. A severe incident should follow the agreed emergency path even when ordinary included work is exhausted; responsibility, emergency authorization and charges need an explicit contract rather than an improvised promise.

### 11.5 Authorized automatic remedies

Start with a narrow library: restart a demonstrably safe crashed worker; retry a proven idempotent read; refresh a cache; pause a rule that is exceeding its approved local budget; reopen an expired internal lease; roll back a stateless release only if data/schema compatibility and authorization are proven.

Every automatic remedy declares preconditions, maximum attempts, cooldown, financial/operational bounds, observation window, success criteria, rollback/recovery and escalation. Test it against a simulation and actual intended host before enabling it.

Do not blindly retry uncertain messages, charges, shipments or filings. Refunds, supplier purchases, legal notices, employment decisions, publication and physical-access actions need the applicable approved policy/decision and provider/domain controls. Automation can reduce handling work only after the actual failure path is safe and accepted.

### 11.6 Care implementation tickets

| Ticket | Deliverable | Acceptance |
|---|---|---|
| CARE-01 | Managed-installation and agreement registry | Exact module/build/asset and contract scope; authorization and historical versions preserved |
| CARE-02 | Versioned check/threshold catalog | Applicability, freshness, units, calculation version and runbook validated; unknown never defaults to pass |
| CARE-03 | Collectors and independent heartbeat | Real scheduled observations; collector failure itself raises a visible issue |
| CARE-04 | Reconciliation jobs | Full pagination and source totals; duplicates/ordering/partial failures produce correct exceptions |
| CARE-05 | Deduplicated findings and alert routing | Repeated samples update one issue; P0/P1 routing and fallback verified without alert storms |
| CARE-06 | Assignment, acknowledgment and coverage clocks | Assigned responder, explicit calendar, gross/adjusted times and outside-hours behavior |
| CARE-07 | Authorized change/runbook executor | Exact approval/policy, bounded effects, kill switch, safe crash recovery and audit |
| CARE-08 | Independent verification and recurrence | Work completion alone cannot close a failed check; recurrence reopens with prior evidence |
| CARE-09 | Usage, allowances and cost reconciliation | Concurrent reservations, bill comparisons and overage approvals; no duplicate billing |
| CARE-10 | Client report/status projection | Only approved client-safe content, source dates and coverage; no other client's identifiers |
| CARE-11 | Maintenance, upgrade and recovery schedule | Real tested update/rollback and full restore; erase/suppression policy survives restoration |
| CARE-12 | Access, handover and service exit | Revocation, export, ownership transfer and end-of-care behavior tested and documented |

### 11.7 Client-facing monthly report

The first view answers: what is working; what needs attention; what was fixed and verified; what remains unknown; what action/decision is next; and what usage/work was charged.

Include exact reporting period/time zone, assets/checks covered, observation gaps, open incidents by impact, verified closures, recurrence, dated backup/restore evidence, unresolved financial/sync differences, completed maintenance, approved measurable improvements, allowance consumption and next priorities.

For each claimed improvement show baseline, intervention, follow-up period, sample size, comparable conditions and attribution limitation. Estimated avoided loss is clearly separate from realized savings. Never turn an unobserved outage into a claim that everything was healthy.

## 12. Calculation contracts and worked acceptance vectors

These are proposed calculation specifications. Examples are synthetic and are not the user's tax, currency, supplier or provider rates. Each domain reviewer must approve the actual policy and supported boundaries before client activation.

### 12.1 Calculation registry

Every calculation defines: stable ID/version; purpose; required inputs/types; authority/provenance; units and currency; effective date; time zone/calendar; permitted ranges; precision/rounding order; assumptions; missing/conflict behavior; output and explanation; independent reference vectors; and the owner/recheck trigger.

Use exact domain arithmetic. Decimal quantities and exchange rates must not travel through binary floating-point rounding accidentally. Validate aggregates as well as individual lines. A cross-runtime implementation must pass the same meaningful vectors before parity is advertised. Keep old formula versions for reproducing old documents.

| ID | Calculation / contract | Synthetic acceptance example |
|---|---|---|
| C01 | **Document totals.** `raw = quantity × unit price`; apply the approved discount-allocation policy; round net/tax at the declared line or document boundary; gross = net + tax | EUR unit 19.99 × 3 = 59.97; illustrative 10% discount rounded to 6.00; net 53.97; illustrative 21% tax rounded to 11.33; gross **65.30** under this stated policy |
| C02 | **Remaining due.** issued debit amount − applicable credit notes − confirmed allocated payments, with overpayment tracked separately | Invoice 121.00, credit 12.10, confirmed allocation 100.00 → due **8.90**; no mutation of issued invoice |
| C03 | **Settlement.** reconcile provider balance movements by currency and cut-off; capture − refunds − fees ± provider adjustments = expected net movement | 121.00 captured − 24.20 refunded − 2.42 confirmed nonreturned fee = **94.38**; payout timing/reserves reconciled separately |
| C04 | **Cash scenario.** reconciled opening cash + dated external inflows − dated external outflows, under an explicit scenario | Opening 5,000 + expected inflow 2,500 − outflows 4,000 = **3,500**; inflow delayed outside horizon → **1,000**; both are scenario values until observed |
| C05 | **FX conversion.** define quote units first. With USD per EUR rate `r`, USD exposure converted to EUR = USD / r | USD 1,000 at 1.10 USD/EUR → **EUR 909.09**; at 1.05 → **952.38**, difference **43.29** after defined rounding |
| C06 | **Budget availability.** approved budget − nonduplicated actual spend − outstanding approved commitments | Budget 1,000 − actual 600 − still-uninvoiced commitments 250 → **150** available; an invoiced commitment moves class, it is not added again |
| C07 | **Inventory.** on-hand = opening + receipts − consumption ± adjustments; available = on-hand − active reservations − unusable stock, according to explicit stock-state model | 100 + 40 − 15 − 5 = **120** on hand; 20 reserved and 5 unusable → **95** available |
| C08 | **Replenishment.** reorder point = expected lead-time demand + approved safety stock; trigger compares declared inventory position; order quantity respects target/MOQ/pack size | 12 units/day × 5 days + safety 20 → point **80**; position 75 triggers review; target 140 requires 65, rounded up to pack 10 → **70** proposed units |
| C09 | **Forecast accuracy.** WAPE = Σ absolute error / Σ actual, if denominator > 0; also report MAE, bias and segment/window | Actual [100,120], forecast [90,130] → WAPE **9.09%**, MAE **10**, bias Σ(forecast−actual) **0**; all-zero actuals make WAPE undefined |
| C10 | **Resource utilization.** occupied eligible capacity units / available eligible capacity units in the same period | 420 booked resource-minutes / 600 available resource-minutes = **70%**; exclude closures and prevent overlapping capacity double-count |
| C11 | **On-time/in-full.** eligible deliveries meeting both approved original/accepted promise and quantity criteria / eligible deliveries | 8 of 10 completed eligible deliveries meet both → **80%**; moving a promise date retrospectively cannot silently improve the figure |
| C12 | **Process durations.** end − start using a declared elapsed/business-time calendar; report median/p95 and exclusions | Friday 16:00 → Monday 10:00 under Mon–Fri 09:00–17:00 calendar without holidays = **2 business hours**, **66 elapsed hours** |
| C13 | **Service objective.** good eligible events / all eligible events; error-budget burn = observed bad-event ratio / allowed bad-event ratio | 12 bad of 10,000 → **99.88%** success; target 99.9% allows 10 bad, budget **2 events exceeded**, burn **1.2×** for that window; do not mix request and time denominators |
| C14 | **Risk.** ordinal likelihood × impact may order work; quantitative expected loss = justified probability × justified loss, with a stated period | Ordinal 4×5 = **20 ranking points**, not euros or probability. Hypothetical annual probability 0.1 × loss EUR 10,000 = **EUR 1,000 annual expected loss** under those assumptions |
| C15 | **Recovery.** measured data-loss gap = incident/reference time − newest recoverable business checkpoint; recovery duration = verified restoration time − agreed start | Incident 15:00; newest fully reconciled checkpoint 12:00; verified service 18:00 → **3-hour data gap** and **3-hour recovery**; report unknown checkpoints honestly |
| C16 | **Care price floor.** direct monthly delivery cost / (1 − target gross-margin fraction), with comparable revenue/cost/tax definitions | Direct cost 130, margin target 55% → 130 / 0.45 = **288.888…**; minimum cent-rounded price **288.89**; a chosen public price is a separate decision |
| C17 | **Realized value/ROI.** (verified incremental contribution + realized comparable savings − program cost) / program cost; avoid overlapping benefits | Incremental contribution 400 + verified cash savings 100 − cost 200 → benefit net **300**, ROI **150%**. Unused staff capacity and hypothetical avoided incidents are reported separately |
| C18 | **Monitoring coverage.** fresh applicable observations / due applicable checks, with separate pass/fail/unknown counts | 10 due, 7 pass, 1 fail, 2 missing → **80% observed coverage**, **7 pass / 1 fail / 2 unknown**; never display this as 80% business health |
| C19 | **SMS units and spend.** provider-compatible GSM septets or Unicode encoding units; provider-specific concatenation limits/fees; reserve before dispatch and reconcile actual charges | Typical profile: 160 plain GSM units → **1** segment; 161 → **2**; 160 carets use 320 septets → **3**; 70 non-BMP emoji use 140 UTF-16 units → **3** under the validated 67-unit concatenated profile [R12] |
| C20 | **Staffed response clock.** duration within agreed staffed intervals, with explicit holidays, daylight saving and contractual pause rules | Same business calendar as C12: alert Fri 16:00, acknowledgment Mon 10:00 → **2 staffed hours** and **66 elapsed hours**; continuous monitoring does not imply staffed weekend response |

### 12.2 Important implementation details

- **Money:** currency exponents/provider encoding vary; do not multiply every currency by 100 [R14]. Retain original currency and a separate reporting conversion. A local double-entry control ledger does not authorize custody of client funds or make Growthfinal the bank/accounting authority.
- **Rounding:** decide tax-inclusive/exclusive, per-line/document rounding, discount allocation and residual-cent handling with the relevant reviewer. Rounding policy is data and versioned code, not a hidden UI choice. Use a deterministic remainder allocation so totals and line sums agree.
- **Quantities:** preserve units, pack conversion and precision. Do not equate a case, piece, kilogram and litre. Conversions require explicit valid factors and effective dates.
- **Replenishment:** inventory position includes declared incoming and committed outgoing quantities with no double counting. Safety stock can be an approved fixed policy first; empirical lead-time demand quantiles require reliable history. Complex normal/independence assumptions need validation before adoption.
- **Cash:** orders, invoices, payments and bank receipts are different stages of the same underlying flow; import/link precedence prevents counting each as new revenue/cash. Credit facilities, VAT reserves, restricted cash and inter-account transfers are separately classified.
- **Forecasts:** use rolling backtests; guard missing/all-zero series; show sample size and bias. Promotions/stockouts may invalidate historical comparability. Do not silently extrapolate precise outputs from inadequate data.
- **Budgets:** use atomic reservations before concurrent external actions. For a synthetic EUR 1.00 budget and EUR 0.15 reserved per message, six reservations succeed (0.90) and the seventh must fail. Provider charges can differ from estimates: configure buffers/provider limits where available, reconcile actuals and disclose the distinction between a local authorization cap and final external billing.
- **Time:** store instants and the relevant IANA business time zone; preserve date-only obligations as date semantics. Define ambiguous/nonexistent local times, holidays and calendar-month arithmetic. Do not add fixed 24-hour offsets to represent every local day.
- **Statistics:** report denominators, filters, freshness and uncertainty. No observation is different from a measured zero; no known failures is different from proven success.

### 12.3 Calculation acceptance work

Create independent expected-value vectors for boundaries that affect business outcomes: discounts/tax/credit allocation, huge cumulative totals, mixed currencies, negative/refund cases, Unicode segmentation, quantity conversions, concurrent reservation, DST and missing data. Obtain accounting/domain review where applicable. Then replay the vectors on each offered runtime and through representative API/UI journeys.

Do not write tests that merely reproduce the implementation's own formula. Compare against hand-reviewed examples, provider receipts or another justified independent reference. A shared JSON vector suite establishes shared expected behavior only for the covered cases; it does not prove every jurisdiction or provider.

## 13. Integration recipes and user experience

### 13.1 First integration recipes

Each installed connection has a source, target, schema version, field authority, idempotency rule, eligibility policy, reconciliation and compensating action. Selecting both modules does not automatically authorize a connection.

| Recipe | Intended flow | Critical boundary and recovery | Acceptance scenario |
|---|---|---|---|
| INT-01 — revenue to cash | Quote → approved order/document → invoice → payment allocation → settlement → accounting | Issue rules belong to document authority; payment is not revenue recognition; settlement/fees use provider evidence | Partial payment, credit note, repeated webhook, refund and accountant-reviewed export reconcile exact values |
| INT-02 — order to delivery | Origin order → hold stock → acknowledge work → fulfill/ship → consume/release → verify completion | Origin owns order facts; inventory owns stock; failed workflow compensates only its own valid hold | Last-unit race plus cancellation/crash cannot oversell or release another order's stock |
| INT-03 — replenish to receive | Inventory/demand signal → supplier proposal → approved purchase → receipt → inventory movement → spend | Proposal is not purchase authorization; incoming and received stock are different | Duplicate alert creates one proposal; partial receipt/return reconciles units and spend |
| INT-04 — inquiry to retained customer | Intake → scoped contact → assigned response → accepted outcome → optional retention queue | Explicit identity/linking; purpose/channel eligibility rechecked at send; no mandatory loyalty | Merge/opt-out during queued follow-up cannot leak data or trigger a suppressed send |
| INT-05 — booking to service | Request → capacity reservation → optional verified entitlement/deposit → attendance/service → completion | Scheduling owns capacity; typed email is not membership proof; payment uncertainty stays visible | DST, last-slot race, expired entitlement, cancellation and refund policy behave as agreed |
| INT-06 — evidence to content outcome | Confirmed business → permitted findings → source-grounded brief → approved revision → optional publish → recheck | Research input is untrusted; publication has separate authorization | Wrong identity stops attachment; edited draft loses approval; actual live revision is verified |
| INT-07 — incident to verified resolution | Observation → finding → assigned operator → authorized fix → independent check → recurrence review | Monitoring and responder can fail independently; work completion cannot manufacture pass evidence | Stop worker, lose heartbeat, restore and recheck; failed remedy reopens; client report retains the outage |
| INT-08 — obligation to evidence | Reviewed obligation/contract → due check → assigned work → professional approval if needed → evidence → recheck | Templates are not fulfillment; dates/source versions and responsibility are explicit | Changed rule, expired evidence and absent owner remain visible; no unapproved filing or legal notice |

### 13.2 Compact administration

Keep one business work desk with three primary views: **Overview**, **Work**, **Settings**. Module screens open within the selected business context. Avoid creating dozens of separate navigation tabs.

- **Overview:** current priorities, monitored coverage, material unresolved issues, verified fixes and next decision. An optional business-centered node map shows installed modules and actual enabled connections; planned, disconnected, stale and unhealthy edges look different and have text equivalents.
- **Work:** one filterable queue for incidents, approvals, reconciliation and improvements. A card explains the observed problem, business impact, evidence date, owner, next action and verification condition in plain language.
- **Settings:** selected capabilities/modes, connections, permissions, rules, budgets, care scope and billing. Sensitive operations remain separately authorized.

Keep the existing catalog families and map the attachment's seven categories onto them; do not force customers to learn two competing top-level taxonomies. Search by problem/business outcome first, with optional advanced module detail.

For every module show the selection guide, isolated preview, what connects, kit coverage, exact included/remaining scope, care options and how it is verified. A module-only preview must not navigate into unrelated module administration. Manual, connected, integrated, unavailable and verification-pending are distinct visible states.

Connecting an existing website begins with a compatibility survey of URL/domain, ownership, runtime/CMS, CSP/cookies/authentication and permitted interfaces. An uploaded ZIP is initially an inert private artifact: inspect safely, inventory and preview in isolation; do not execute untrusted code automatically. Show the proposed attachment mode and what remains to launch. A URL or ZIP alone does not prove compatibility.

Public/client views use simple text such as “3 payments need reconciliation” and “last restore test: 2 October.” Keep stack traces, raw provider payloads, internal scoring and technical JSON in authorized diagnostic views. Mobile navigation, keyboard operation and meaningful status labels accompany the visual graph.

### 13.3 Health and evidence presentation

Use separate dimensions: **service availability**, **business integrity**, **data freshness**, **security/rights**, **recovery evidence** and **outcome trend**. Every dimension shows coverage and last observation. A single green percentage can conceal an unresolved money/privacy failure; show the critical exception prominently.

Required check states: `pass`, `fail`, `unknown`, `stale`, `not-applicable-with-reason`, `muted-with-expiry`. Muting affects notifications, not the underlying result. Dependency failure can mark a downstream metric untrusted even when its last computed value is positive.

Shared learning may reuse generic rules, sanitized templates and legally reusable public facts with provenance. Client private data, credentials, personal records, confidential prices and proprietary provider data do not automatically feed a cross-client database. Any aggregate learning needs explicit rights, minimization, access and retention controls; pseudonymization alone does not guarantee anonymity.

## 14. Care packages, capacity and economics

### 14.1 Keep installation, care and usage separate

Maintain three transparent commercial components: one-time agreed implementation/integration; recurring care for specified managed assets and service work; variable provider/hosting usage with disclosed treatment. Preserve the accepted Broader kit scope and historical prices. The current EUR 2,499 proposal does not automatically include every future domain or unlimited care; an older signed EUR 2,490 agreement remains authoritative for that client.

Do not charge again for an included foundation. Distinguish paid improvements from fixing an accepted-scope defect under support/warranty. The currently documented included support and technical warranty have their own start dates and boundaries; compare the actual agreement before offering overlapping paid care. A transition checklist identifies which continuing services begin after the included period and which additional services can start earlier.

### 14.2 Five proposed service levels

Use these as future service designs mapped to the existing five catalog levels. Launch only levels the team can actually operate.

| Existing level | Proposed care name | Service emphasis | Explicit boundary |
|---|---|---|---|
| Low | Monitor | Selected checks, findings, scheduled review, client report and named escalation | Human response only in agreed coverage; fixes separately scoped unless an explicit allowance exists |
| Mid | Maintain | Monitor plus routine maintenance, reconciliation handling, bounded repairs and recovery schedule | Defined assets, allowance, supported versions and provider responsibilities |
| High | Improve | Maintain plus a small prioritized improvement cycle with baseline/follow-up evidence | A capped number of accepted experiments/tasks, not guaranteed revenue or unlimited development |
| Premium | Operate | More frequent operational handling, multi-module coordination and greater reserved capacity | Higher impact/coverage only where staffing and agreements support it |
| Enterprise | Custom operations | Named service management, bespoke isolation/integrations, agreed recovery objectives and coverage | Individually costed staffing, dependencies and liability/service terms |

**Initial recommendation:** offer Monitor and Maintain first. Keep Improve, Operate and Enterprise as reviewed proposals until pilot workload and staffing justify them. Customers can select relevant business capabilities independently of the tier.

### 14.3 Worked pricing model, not an approved rate card

The following deliberately synthetic model uses EUR 35/hour loaded labor cost and a 55% target gross margin. These are planning assumptions to replace with actual business costs, not market benchmarks. Figures exclude VAT/tax treatment and unbundled variable provider usage. Infrastructure/tooling is included only to the extent explicitly managed in that service scope.

| Example | Monthly allocated staff hours, including routine operation | Labor | Infrastructure | Tools | Incident/capacity reserve | Modeled cost | Price floor at 55% margin | Example reviewed price |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Monitor | 0.75 | 26.25 | 10.00 | 5.00 | 15.00 | **56.25** | **125.00** | **129.00** |
| Maintain | 2.00 | 70.00 | 15.00 | 10.00 | 25.00 | **120.00** | **266.67** | **269.00** |
| Improve | 4.00 | 140.00 | 20.00 | 15.00 | 45.00 | **220.00** | **488.89** | **489.00** |
| Operate | 8.00 | 280.00 | 30.00 | 20.00 | 80.00 | **410.00** | **911.12** | **919.00** |
| Enterprise | Measured and staffed | Quoted | Quoted | Quoted | Quoted | Calculated | Calculated | Reviewed individually |

Price floors round upward to cents where necessary. An incident reserve is an economic provision, not a promise of unlimited incident labor. Gross margin here is contribution after the specified direct delivery costs; overhead, sales, tax and profit requirements still need the owner's full financial model.

For example, Monitor's 45 allocated staff minutes might cover 15 minutes of report preparation, 15 of check review and 15 of scheduled triage. It cannot plausibly include several custom fixes each month at that capacity. Maintain's two hours also include routine work; distinguish that from consumable customer change hours in the actual agreement.

If variable provider usage is billed separately, do not include it again as a bundled charge. If it is bundled, define the included units/budget, price/rate assumptions, actual reconciliation, overage authorization and stop behavior. Currency equivalents are dated indicative quote-time values from a named source; never reuse an old EUR/USD estimate as a current settlement conversion.

### 14.4 Capacity control

Calculate available monthly service capacity from staffed hours minus leave, internal operation, sales/admin and contingency. Allocate routine workload and an incident reserve before accepting more clients. Monitor p50/p95 work per client, provider incidents and simultaneous demand; average time alone hides burst risk.

Use: `Σ contracted workload + reserved incident capacity ≤ available service capacity`. Correlated outages may affect many clients at once, so reserves cannot simply assume every client fails independently. Do not sell continuous human coverage until a real roster, backup responder, handover, tooling and cost model exist.

Contract checklist: managed assets/versions; checks and cadence; coverage calendar; severity definitions; acknowledgment and update objectives; escalation/authority; included work; overages; dependency exclusions; backup/restore ownership; customer/provider duties; evidence and reporting; privacy/access; support/warranty overlap; cancellation, export and transfer.

### 14.5 Ethical expansion proposals

An upsell starts from an evidenced gap: observed problem → dated source → practical impact → included remedy or paid extension → estimated effort/usage → approval → implementation → verification. Show “outside current scope” honestly. Do not treat a detector's uncertainty as a confirmed loss, sell unnecessary dependencies or make minimum security/rights safeguards conditional on a premium tier.

## 15. Implementation order and dependency gates

This is the follow-on execution sequence, not a replacement for the current delivery queue. Re-audit the actual source when each ticket begins. Keep the existing isolated client-installation model and recorded local verification process; working CI is helpful but a paid CI service is not invented as a prerequisite.

| Wave | Work | Dependencies | Exit demonstration |
|---|---|---|---|
| W0 — finish affected existing slices | Close G0–G6 for the selected first-client scope; repair audit findings; reconcile contracts/resolver and current docs | Current approved module work | Generated client, actual host/auth/browser, provider where enabled, full restore and named acceptance; no inherited “done” status |
| W1 — care foundation | PF-01…07 gaps; CARE-01…06/08/10/11/12; no dangerous auto-remediation | Accepted monitored installation and authorized access | External checker and scheduler failures create assigned issues; a fix is independently verified; client report shows coverage/gaps |
| W2 — reconciliation and operating loop | E01–03, E08–10; INT-01/02/05/07; CARE-04/07/09 | Accepted money, scheduling, stock and adapter contracts as selected | Partial order/payment/refund plus a worker crash reconcile without duplicated effects; safe bounded remedy demonstrated |
| W3 — cash and cost visibility | E04, E07, E14; manual/import modes first | PF-02/04/06; known source authority and domain review | Cash/spend/supplier views reproduce approved vectors and handle stale/duplicate inputs; no unapproved purchases |
| W4 — supply and forecasting | E15–16, E12; INT-03; deeper supplier/inventory integrations | Enough valid history and accepted order/stock foundations | Baseline backtest, reviewed reorder proposal, partial receipt and carrier exception with accurate costs |
| W5 — people and client-specific growth | E21–25 where demanded; E17–20/E36 improvements | Access/retention, applicable reviewer, accepted existing CRM/content/measurement | One agreed people workflow or content/retention journey works with actual permissions and truthful outcome measurement |
| W6 — specialist obligations and external risk | E05–06/E31–35/E37–38; E27 capability expansion | Named countries/providers/reviewers and applicable controls | Specific obligation/contract/dispute/risk case demonstrates correct dates, evidence, approved action and recheck |
| W7 — advanced orchestration/productization | Optional Temporal/n8n/advanced rules; additional adapters; any approved hosted-product proposal | Measured bottleneck and business case; licensing/architecture decision | Existing acceptance suite passes through the alternative; total operating cost and safe migration justified |

E11/E30 migration, E26 security, E28/E29 recovery/monitoring and E13 escalation apply whenever relevant; they are not postponed until a late wave. Basic risk/control ownership also begins with W0; W6 concerns specialist product scope, not permission to delay baseline protection.

### 15.1 Concrete delivery tickets for the first expansion

| Ticket | Scope | Prerequisite | Reviewer-visible completion |
|---|---|---|---|
| EXP-001 | Reconcile this mapping with current module registry/source and accepted decisions | None | All 38 engine entries link to source, extension or proposed ID; collisions/overlaps resolved |
| EXP-002 | Record W0 acceptance state for first pilot installation | EXP-001 | Exact blocked/passed checks with actual receipts; gaps stay open |
| EXP-003 | Extend manifest/resolver with modes and monitor/evidence obligations | W0 selection contract | Unsupported paths blocked; foundation/optional/product distinction enforced |
| EXP-004 | Add durable event/job contract and audit existing Node/PHP outboxes | PF-03 inventory | Reuse valid existing work; real-store commit/crash/uncertain behavior tested |
| EXP-005 | Implement calculation registry and reference vectors | EXP-003 | C01–C20 assigned to relevant domains; needed vectors pass independently |
| EXP-006 | Create managed-installation and care agreement registry | EXP-002/003 | Historical agreements, client scoping and effective service scope preserved |
| EXP-007 | Implement first check adapters and independent heartbeat | EXP-004/006 | Application and monitor/executor failures are visible separately |
| EXP-008 | Add findings, assignment, severity, coverage clocks and escalation | EXP-007 | Repeated failures deduplicate; no unassigned hidden critical issue |
| EXP-009 | Add work/change/verification lifecycle and client-safe report | EXP-008 | Failed post-fix check prevents closure; client sees truthful coverage |
| EXP-010 | Complete full-installation backup/restore and service exit | EXP-002/006 | Recover on isolated host; rights/suppression replay and credential transfer verified |
| EXP-011 | Add one financial/stock reconciliation slice | EXP-004/005/008 | Full pagination, duplicate-safe effects and explained differences |
| EXP-012 | Pilot care against a controlled failure set | EXP-007…011 | Detection, assigned response, bounded action, verification and report demonstrated |
| EXP-013 | Implement cash-flow manual/import vertical slice | EXP-003/005 and accepted source contracts | C04, no double counting, real auth/UI/privacy/restore and missing-data behavior |
| EXP-014 | Implement spend-control and supplier vertical slices | EXP-013 patterns; actual demand | C06, comparable units, approved proposals and reviewed outcome tracking |
| EXP-015 | Measure operating capacity and review care prices | EXP-012 + actual work logs | Evidence-based allowance/cost model; owner-reviewed published scope/prices |
| EXP-016 | Select one additional business domain | Prior slice accepted | A demanded E-card has its own complete standalone contract and implementation plan |

EXP-004 and EXP-005 should audit/extract existing mechanisms before adding infrastructure. Do not migrate every module simultaneously. Make one real consumer work, then a second, then generalize the common contract.

### 15.2 Repository placement proposal

After source reconciliation, keep this plan under `docs/current/BUSINESS-MODULES-AND-CARE-PLAN.md`. Proposed companion records include `docs/current/CARE-OPERATIONS.md`, `docs/current/CALCULATION-REGISTER.md`, architecture decisions for executor/database/framework choices and a versioned expansion backlog. These are suggested future paths, not files created in the repository by this planning task.

Continue using `client-runtime-adapters/modules/<id>/`, the existing kernel/generator/resolver locations and the retained test-pair system unless the source audit justifies a change. Add manifests/schemas/vectors through the existing conventions. Operational service evidence need not pretend to be a client-runtime pack.

Update `PROJECT-CONTEXT.md`, `VALIDATION.md` and the delivery/evidence ledger after the actual relevant implementation and verification. Record exact commands and limitations; a planning document must not write new tests as passed. Preserve useful regression tests and old evidence in history rather than deleting coverage to produce a green count.

### 15.3 Estimation method

Do not promise a total completion date for 38 engine entries or multiply a generic “module week” estimate by the catalog size. Measure the first representative care and cash-flow slices. Separate domain development, UI binding, native runtime parity, provider onboarding, professional review, target-host testing and operational work.

For each next slice record a low/likely/high range, assumptions, responsible roles, external wait and acceptance gates. Re-estimate after each accepted slice. Parallel work is appropriate only when an implementing team has explicitly allocated people and stable interfaces; this plan itself does not start agents or independent implementation threads.

## 16. Release and acceptance matrix

Qualification is per business × module × feature/mode × version × runtime × build/configuration × integration/account × environment. A pass cannot be copied to another row because its label is similar.

| Stage | Required evidence | A common false substitute |
|---|---|---|
| Scope/contract | Specific outcome, data/action authority, limits, selected modes and responsibilities | Catalog entry or preview |
| Source/storage | Reviewed invariants, schema/migration/upgrade, retention and error recovery | Generated source exists |
| Domain checks | Meaningful behavior/failure/concurrency/reference vectors | A test asserting the implementation against itself |
| Actual generated runtime | Locked install/build/start, real auth and critical browser journey | Fixture route tests or checksum alone |
| Connected integration | Named account/API version, real permitted test, callbacks/reconciliation/cost/privacy | One unrelated provider receipt |
| Intended host | Persistent writes, scheduler, TLS/domain, monitoring, load and resource limits | Local development server |
| Recovery | All stores/files/keys restored; cross-store invariants and rights policy replayed | One module database backup succeeds |
| Client operations | Named owner can complete tasks, respond and recover; accepted service scope | A training-plan checklist exists |
| Activation | Deliberate allowed change for the accepted configuration | Selection or credential entry automatically enables effects |
| Ongoing care | Fresh checks, retained exceptions, observed incidents and verified work | Old acceptance remains green forever |

### 16.1 Required failure families

For each applicable selected slice include:

1. Unauthorized actor, wrong tenant/client, revoked permission and stale signed/capability link.
2. Same command/event repeated; same key with a different body; concurrent conflicts; out-of-order old event.
3. Crash before/after commit, lease expiry, restart after external acceptance and ambiguous provider result.
4. Missing/stale/conflicting input; >1 page of records; duplicate import; changed schema and source cursor.
5. Money/quantity extremes, rounding/units/currency mismatch, budget race and refunded/reversed outcomes.
6. DST/overnight/month-end/date-only/holiday behavior relevant to the feature.
7. Disabled module/adapter and queued work; incompatible runtime; deselection with historical data.
8. Export/erasure over all selected stores and provider records; retained exceptions; suppression/erasure after backup restore.
9. Full restore, failed upgrade, compatible rollback or forward repair, external effects that cannot be undone.
10. Detector unavailable, no responder, repeated alert, failed remedy, false closure and recurrence.

Use risk-based pairwise/integration tests where domains interact. Test every advertised standalone mode. Do not promise exhaustive verification of all possible module permutations, hosts or laws. Native PHP versions are offered only when their actual vectors, generated application and host gates pass; Node evidence does not confer PHP support.

### 16.2 Release state and invalidation

Retain the current staged concept: `planned → source-present → fixture-verified → staging-verified → provider-verified where applicable → client-accepted → active`. Add blocked/unknown with a reason and explicit per-check evidence. Manual mode gets a justified provider-not-applicable state; it does not acquire a fake provider pass.

Changes to code, configuration, schema, host, provider account/API, credentials, rules, legal applicability or selected integrations trigger affected rechecks. A general metadata change should not invalidate unrelated evidence without a reason. Recovery restores data and then reapplies relevant current revocations, erasure/suppression rules and outstanding external reconciliation before reopening effects.

## 17. First pilots and measurable success

### Pilot A — Restaurant care, with Alma Chaab only if current scope permits

Use the actual accepted installation and current agreement. Do not copy Alma Chaab facts, credentials or historical orders into another client template. Start with accepted menu/reservation/pickup/intake features, host health, scheduler, work acknowledgment and complete backups. Add payment/stock checks only when those integrations actually exist.

Scenarios: a reservation reaches staff once; conflicting capacity is visible; the worker stops; external monitoring and the independent heartbeat detect it; a named operator handles it; the journey recovers and is rechecked; restore works; the report contains the actual outage and remaining gaps. Optional later extensions: supplier/spend imports, approved cash forecast and verified service-quality follow-up.

Success means demonstrated handling and correct data, not a promised percentage revenue increase. Establish baseline observations before setting improvement targets.

### Pilot B — Service business

Select appointments plus manual quotes/invoices and delivery work where useful. Prove resource/DST/concurrency behavior, correct document math, follow-up eligibility and service completion. Monitor unacknowledged inquiries, pending invoices and late jobs. Connect a gateway/calendar/accounting target only through accepted separate adapters.

This pilot tests that restaurant-specific assumptions have not leaked into generic modules.

### Pilot C — Small trading/logistics business

Select inventory, supplier management and order operations with manual/import modes first. Prove one source of stock authority, compatible units, purchase approval, partial receipt, canceled shipment and cost reconciliation. Add demand planning only after enough valid history exists to compare it to a baseline.

This pilot tests quantities, cross-system authority, external uncertainty and operational exception handling.

### Pilot graduation

Require exact accepted scope; no unresolved blocking integrity/privacy/authorization issue; a controlled failure and recovery exercise; truthful data/monitoring coverage; named responder; repeatable report; measured service workload; client sign-off and deliberate activation. A small pilot can graduate with documented noncritical limits; an unresolved critical failure cannot be hidden by a broad status badge.

## 18. Reusable module and check specification

### 18.1 Per-module specification template

Every implementation card is expanded before coding:

1. Client problem and measurable outcome; non-goals.
2. Stable logical ID and source/code inventory; existing/new/extension decision.
3. Standalone manual/import/connected modes and supported runtime/host profiles.
4. Required technical foundations, inherent external services, alternative satisfiers and optional business connections.
5. Authoritative entities/fields; input/output contracts and versioning.
6. Domain state machines, events, idempotency, concurrency and compensation/reconciliation.
7. Calculations, source authority, units, precision, rounding, time, missing data and approved vectors.
8. Permissions, approval policies, data minimization, retention, export/erasure and backup behavior.
9. Public/staff/admin interaction contract, mobile/accessibility, loading/empty/error/unknown states and design slots.
10. Adapter operations, named account/version, costs/limits and specific provider acceptance obligations.
11. Monitoring rules, runbooks, accountable service owner, care scope and independent closure checks.
12. Migrations/upgrades, full recovery, service exit, evidence ledger and client acceptance.
13. One-time/recurring/usage costs, inclusions and support/warranty boundaries.
14. Build tickets/dependencies, review owners, effort assumptions and release/recheck plan.

### 18.2 Example manifest direction — proposed, not executable current schema

```json
{
  "moduleId": "cash-flow",
  "moduleVersion": "0.1.0-planned",
  "outcome": "Review sourced cash scenarios without initiating payments",
  "modes": {
    "manual": {"providerEvidence": "not-applicable"},
    "import": {"mappingReview": "required"},
    "connected": {"namedAdapterAcceptance": "required"}
  },
  "runtimeClaims": {"node": "planned", "php": "not-offered-until-verified"},
  "technicalRequirements": [
    "scoped-identity",
    "private-storage",
    "exact-calculations",
    "audit-and-rights",
    "recovery"
  ],
  "optionalConnections": ["invoicing", "accounting", "spend-control", "bank-statement-import"],
  "owns": ["cash-scenario", "assumption", "forecast-variance"],
  "references": ["source-balance", "receivable", "payable", "commitment"],
  "calculations": ["C04", "C05"],
  "monitors": ["cash-input-freshness", "cash-floor-scenario", "cash-reconciliation"],
  "externalWriteActions": [],
  "acceptance": [
    "reference-vectors",
    "real-auth",
    "generated-runtime",
    "intended-host",
    "full-restore",
    "client-acceptance"
  ]
}
```

The actual schema must validate types, versions, permissions, limits, privacy and compatibility. `planned` is a deliberate non-readiness claim; do not copy this example into an active manifest and advertise an implemented module.

### 18.3 Example monitoring rule direction

```yaml
check_id: payment-reconciliation-daily
version: 1
applicable_when: accepted_payment_reconciliation_mode_enabled
schedule: agreed_provider_cutoff_and_business_timezone
scope: server_derived_business_and_provider_account
inputs:
  - confirmed_local_payment_movements
  - fully_paginated_provider_balance_movements
  - approved_fee_refund_and_timing_policy
evaluation:
  formula: explained_provider_movement_difference_by_currency
  missing_or_stale_input: unknown_and_open_collection_issue
  mismatch: open_or_update_reconciliation_finding
automation:
  payment_or_refund_authority: none
  safe_read_retry: bounded_only
closure:
  - independent_source_recheck
  - exact_match_or_reviewed_explained_difference
  - no_unresolved_duplicate_or_uncertain_effect
```

This is an illustrative contract; the executor must use a validated restricted representation, not interpret arbitrary free-form YAML as authority.

## 19. Handoff and immediate next action

Continue the prior module finalization. In parallel with normal product planning, retain this expansion backlog; do not start every proposed domain or replace the current architecture wholesale.

The next concrete implementation increment after the affected existing gates is **EXP-001…009 for one accepted installation**: reconcile the registry, select a pilot, bind its real assets and agreement, implement the minimum care check/issue/verification flow and demonstrate a controlled failure. Include full recovery/exit work before an operational promise is accepted. Then choose one reconciliation slice and the manual/import cash-flow module, measure the actual effort and update the remaining estimates.

Suggested implementing-agent brief:

> Read current AGENTS.md, PROJECT-CONTEXT.md, VALIDATION.md, the module delivery plan, the 61-area runbook and this expansion plan. Reconcile the actual current source and decisions before editing. Preserve accepted scope, immutable historical records, current user authorization and unrelated local work. Identify existing implementations before building replacements. For the selected increment, state the outcome, authority, mode/runtime, dependencies and acceptance checks. Implement the whole small vertical slice, including permissions, meaningful calculations, failure/recovery paths and the user interface. Reuse current pack/generator/kernel conventions. Keep optional business modules optional and unsupported runtimes/providers blocked. Run the relevant checks on the exact generated runtime/host; record actual evidence and limits. Keep failed/unknown checks visible. Update current documentation after verification and present the resulting behavior and remaining blockers. External activation follows the applicable existing authorization and accepted configuration.

**What this plan delivers:** a complete mapping and additive backlog for the supplied seven categories/38 engines, seven platform foundation workstreams, twelve care workstreams, twenty calculation contracts, eight integration recipes, sixteen initial delivery tickets, client pilots and explicit qualification/commercial boundaries. None of those counts is a claim that the work is implemented.

## 20. Primary references and why they matter

Checked 4 November 2026. Recommendations about adoption and sequencing are this plan's judgment; the sources establish specific framework/provider/control behavior. Recheck current applicable documentation when implementing or making a jurisdiction-specific decision.

| Ref | Primary source | Used for |
|---|---|---|
| R1 | [Temporal — platform and durable execution](https://docs.temporal.io/temporal) | Optional orchestration evaluation; service/worker and durable state concepts |
| R2 | [n8n — which license applies](https://support.n8n.io/article/can-i-use-your-license-for-my-use-case) | Distinguishing agency/internal use from customer-configurable/commercial embedding; review exact intended use before adoption |
| R3 | [OpenTelemetry — signals](https://opentelemetry.io/docs/concepts/signals/) | Common traces, metrics and logs with controlled content/export |
| R4 | [Stripe — idempotent requests](https://docs.stripe.com/api/idempotent_requests) | Provider/API-specific replay and parameter behavior; no generic exactly-once external-effects claim |
| R5 | [Stripe — webhooks](https://docs.stripe.com/webhooks) | Authentic event ingestion, delivery behavior and provider test procedures |
| R6 | [SQLite — backup API](https://www.sqlite.org/backup.html) | Supported consistent database backup mechanisms; full-install recovery still needs separate validation |
| R7 | [PostgreSQL — row security policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) | Future hosted-profile isolation review, including owner/superuser/bypass behavior |
| R8 | [NIST CSF 2.0 — small business quick-start](https://www.nist.gov/publications/nist-cybersecurity-framework-20-small-business-quick-start-guide) | A scoped small-business security risk-management method, not certification |
| R9 | [Google SRE — alerting on SLOs](https://sre.google/workbook/alerting-on-slos/) | Error-budget alerting and the need to account for low-traffic services |
| R10 | [EDPB — respecting individuals' rights](https://www.edpb.europa.eu/sme/be-compliant/respect-individuals-rights_en) | Maintained rights-handling processes, data flows, documented decisions and exceptions |
| R11 | [European Commission AI Act Service Desk — employment](https://ai-act-service-desk.ec.europa.eu/en/employment-0) | Intended-use assessment before recruitment/worker-management AI; human involvement alone is not a universal exemption |
| R12 | [Twilio — SMS character and segment limits](https://www.twilio.com/docs/glossary/what-sms-character-limit) | Encoding/segmentation and provider/route exceptions; verify the actual transport profile and charges |
| R13 | [European Commission — VAT in the Digital Age](https://taxation-customs.ec.europa.eu/taxation/vat/vat-digital-age-vida_en) | Jurisdiction/effective-date review and separation of PDFs, structured e-invoicing and reporting |
| R14 | [Stripe — supported currencies](https://docs.stripe.com/currencies) | Currency minor-unit and operation-specific encoding exceptions |

Current laws, tax rules, payroll obligations, signature requirements and industry controls require current authoritative national/sector sources and the appropriate qualified reviewer for the actual client. This plan supplies the implementation gates; it does not replace that applicability work.







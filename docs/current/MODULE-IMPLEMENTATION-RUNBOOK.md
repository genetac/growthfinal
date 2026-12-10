# Growth OS — Module Implementation Runbook

This guide translates the final implementation plan and the supplied master plan into practical work for every one of the 62 catalog areas. The steps are a backlog, not a claim that the modules are finished or deployed. Re-audit the current source before starting each card.

## Ground rules

- A business selects the capabilities it needs. Core technical services such as storage, permissions and operations may be shared; other business modules and paid providers are optional unless the selected feature actually requires them.
- Implement each capability as a vertical slice: existing-source audit → contract and data ownership → storage and migration → domain behavior → authorized API and staff/public interface → optional adapters → paired behavior and failure tests → actual-host acceptance and recovery.
- Keep Node and PHP claims separate. A source-only port, generated ZIP, local fixture or passing old test is not acceptance of a client installation.
- Permissions, tenant scope, field ownership, idempotency, version conflicts, data export/erasure, retention, observability and restore apply wherever relevant. Do not use marketing consent for unrelated purposes.
- External effects use an explicitly enabled integration, with real provider/device checks for that feature. An offline feature can be accepted on its intended host without an artificial provider dependency. Never represent uncertain external delivery as exactly once.
- Preserve the existing engine and signed loyalty policies. Marketing email remains disabled until its own provider test pair and owner activation pass. GitHub Actions is not a prerequisite while the recorded local verification process is used; missing actual tests remain open.

## Current implementation and immediate queue

1. **Baseline:** restore the four original archives and a complete pinned toolchain; verify checksums and existing regression/build/browser checks. Existing local results do not replace this work.
2. **CRM and loyalty:** finish native PHP verification of the merged-contact repair, review broader data and backup erasure, implement PHP pipeline parity and complete real generated-client journeys.
3. **Intake:** the local Node storage component now covers versioned forms, durable inbox submissions, retry keys, scope, erasure and a two-connection race. Connect module selection, API, staff/public interfaces and abuse controls; then implement PHP and both-runtime acceptance.
4. **Appointments:** implement a standalone resource calendar and concurrency-safe reservations, then add optional CRM, reminder, deposit and external-calendar adapters.
5. **Continue:** catalog → inventory/commerce → quotes/invoices/payments → messaging/retention → membership/workforce → research/website → advanced AI, hardware and operations. Deliver independent modules as soon as their own prerequisites and tests are satisfied.

Status markers below describe the earlier source audit: **P** partly present, **N** not present in that audited kit, **X** outside that audit, **I** source foundation, **S** delivery service. They are leads for the next audit, not verified current production status.

## Discovery and growth

### public-research — S · M7

**Standalone result:** Approved public research with identity confirmation, source/date and unknowns; provider data and Scout optional.

**Build steps:**
1. Review existing collectors and the identity-confirmation workflow.
2. Store source, observation time, permitted use and unresolved matches for each finding.
3. Present a review queue and optional provider or Scout adapters; keep unknowns explicit.

**Critical proof:** Identity mismatch/denial stops attaching facts; cited data retains provenance.

### local-seo — P · M7

**Standalone result:** Confirmed business profile and owner-reviewed listing tasks; supported provider sync optional.

**Build steps:**
1. Store one owner-confirmed business profile and a revisioned history of facts.
2. Create staff-reviewed tasks for each listing, with manual completion as the default.
3. Add individual listing adapters only where authorized and record failures or stale observations.

**Critical proof:** Wrong profile, stale facts and failed provider edit remain visible.

### keyword-research — S · M7

**Standalone result:** Seed/intent and location research with sourced observations; paid metrics optional.

**Build steps:**
1. Create seed, language, locality and intent records tied to a business.
2. Collect permitted observations and attach source, geography, date and measurement method.
3. Provide clustering and review; connect paid metrics only when selected and label estimates.

**Critical proof:** Estimated keywords do not masquerade as measured volume.

### content-program — S · M7

**Standalone result:** Content plan, approved facts, drafts and human publish workflow; website integration optional.

**Build steps:**
1. Record approved topics, evidence, destinations, revisions and editorial ownership.
2. Create drafts and review states with a manual approval/publish workflow.
3. Connect a website or external publisher only as an optional adapter.

**Critical proof:** Revisions, unsupported claims and publication permissions are checked.

### reputation — P · M7

**Standalone result:** Feedback task and staff response list; review-platform ingestion and messaging optional.

**Build steps:**
1. Create a feedback and response queue with manual review and clear ownership.
2. Add purpose-specific eligibility and suppression before any request is sent.
3. Connect supported review sources and messaging independently; do not gate or fabricate reviews.

**Critical proof:** No fabricated reviews or review-gating; opted-out requests do not send.

### advertising — X · M8

**Standalone result:** Account, campaign and spend plan; execution requires an explicitly connected advertising provider. Analytics integration optional.

**Build steps:**
1. Build a draft campaign, account scope and versioned budget approval.
2. Add spend reservation, hard limits, audit and a disabled default.
3. Implement one authorized provider adapter and reconcile actual spend and conversion evidence.

**Critical proof:** Approved budget is enforced and no campaign becomes active from a draft.

### citations — S · M7

**Standalone result:** Human-reviewed directory submissions and evidence; automated adapters optional.

**Build steps:**
1. Inventory relevant directories against the confirmed business identity.
2. Track proposed, submitted, verified and failed changes with evidence and owner.
3. Add provider automation only where rights and the specific adapter are confirmed.

**Critical proof:** Incorrect identity and failed submissions are not reported as published.

## Website and customer experience

### website — I · M7

**Standalone result:** Responsive website, admin editing and verified contact content; any business module optional.

**Build steps:**
1. Audit the current template, module boundaries and reference-business data.
2. Generate an isolated client site with approved content, role-protected editing and backups.
3. Test selected pages, mobile behavior, publication and restore on the chosen host.

**Critical proof:** Fresh client contains no reference-business data; mobile, restore and publication work.

### visual-editor — I · M7

**Standalone result:** Versioned draft editor, preview and publish authorization; compatible target website required.

**Build steps:**
1. Preserve a bounded page document with revisions, preview and draft/publish states.
2. Enforce separate editing and publishing permissions and detect stale edits.
3. Verify generated pages and responsive layouts in the selected client runtime.

**Critical proof:** Stale publish, mobile layout and role restrictions are tested.

### multilingual — N · M7

**Standalone result:** Locale routing, reviewed translations, fallback, canonical/hreflang and language switching.

**Build steps:**
1. Define enabled locales, translation ownership and fallback behavior.
2. Add reviewed content per locale, localized routes and a language switch.
3. Generate and validate canonical, sitemap and hreflang metadata without inventing translations.

**Critical proof:** Missing translation is explicit; URLs and metadata agree.

### accessibility — S · M7/M9

**Standalone result:** Scoped accessibility review and fixes, with an agreed representative assistive-technology check.

**Build steps:**
1. Select the user journeys and target interfaces for review.
2. Fix keyboard navigation, labels, focus, contrast and responsive issues.
3. Record representative assistive-technology results and remaining issues.

**Critical proof:** Keyboard, labels, contrast and critical task results are recorded without a blanket compliance claim.

### online-intake — P · M2

**Standalone result:** Form builder/submission inbox with spam controls; CRM, email and attachments optional.

**Build steps:**
1. Complete the Node storage foundation with form management, public submission and a protected staff inbox.
2. Enforce trusted rate limits, bounded inputs, purpose-specific notices, retention and safe retry tokens; keep uploads optional.
3. Implement and test the PHP equivalent, generated-client selection and optional CRM handoff; run intake alone on both runtimes.

**Critical proof:** Same submission replay creates one inbox item; no CRM is required.

### customer-portal — I · M6

**Standalone result:** Customer login/recovery and own enabled records; membership, orders and loyalty optional.

**Build steps:**
1. Audit existing registration, session and recovery flows for the selected client runtime.
2. Show only records belonging to the authenticated customer and enabled capabilities.
3. Test cross-customer denial, recovery, session revocation and accessibility.

**Critical proof:** Cross-customer access and recovery misuse are denied.

## Sales and relationships

### crm — P · M1

**Standalone result:** Contact directory, opportunities, assignment, follow-up and history; marketing, loyalty and external CRM optional.

**Build steps:**
1. Complete merge-family privacy and run the PHP native contract; review the Node pipeline against retry, permissions and privacy.
2. Implement the PHP pipeline, then add assignment, follow-up and activity history as separate increments.
3. Generate CRM alone and with loyalty, test both runtimes, and add optional external sync only when selected.

**Critical proof:** Retry, stale write, merge, erasure and staff isolation work in each advertised runtime.

### quotes — X · M4

**Standalone result:** Quote versions, scope, price, expiry and manual approval; CRM/catalog/e-sign/payment optional.

**Build steps:**
1. Create versioned quote lines, currency-safe totals, scope, expiry and an immutable accepted snapshot.
2. Add staff draft/review and manual customer acceptance; keep contacts and catalog optional.
3. Make invoice, signature and payment conversion explicit adapters with retry and conflict checks.

**Critical proof:** Accepted snapshot and exact totals remain unchanged on retry.

### esign — N · M4

**Standalone result:** Document preparation and versioning; actual signatures require the selected provider and suitable signature level.

**Build steps:**
1. Version the document and record its content hash, participants and cancellation state.
2. Implement the chosen signature provider and verify callbacks and signer access.
3. Retain the provider evidence and obtain the appropriate legal review for the intended signature level.

**Critical proof:** Signer identity, document hash, cancellation and provider evidence verified; no blanket legal-validity claim.

### payments — P · M4

**Standalone result:** Configured gateway checkout/refunds and explicit manual-payment mode; invoices and orders optional.

**Build steps:**
1. Define manual-payment state and a separate selected gateway adapter.
2. Store idempotent intents, verified callbacks, refunds and amount/currency checks.
3. Reconcile provider settlement and disputes; never store raw card details.

**Critical proof:** Signed callback, amount/currency match, duplicate/refund and settlement reconciliation.

### invoicing — N · M4

**Standalone result:** Numbered invoice, corrections/credit notes and manual paid status; quote, gateway and accounting optional.

**Build steps:**
1. Create invoice drafts with exact totals, tax snapshots and authorized numbering.
2. Issue immutable invoices and use corrections or credit notes instead of editing issued records.
3. Add manual paid status and optional payment, quote, email and accountant-approved export adapters.

**Critical proof:** Sequence, taxes, exact totals and issued-document immutability verified with accountant.

## Messaging and AI assistance

### transactional-email — I · M5

**Standalone result:** Configured provider can send approved service templates; no marketing module required.

**Build steps:**
1. Define service-message purposes and approved templates independent of marketing.
2. Add an authorized provider adapter with controlled retries and delivery status.
3. Test domain setup and a real client-owned mailbox before activation.

**Critical proof:** Test message through actual configured provider; purpose-specific recipient rules and retry.

### email-marketing — P · M5

**Standalone result:** Existing campaign/consent controls plus configured provider, approved audience, unsubscribe and suppression.

**Build steps:**
1. Retain the existing consent, suppression, unsubscribe and campaign approval rules.
2. Add provider-specific bounce and complaint handling with send-time consent checks.
3. Keep sending disabled until the client’s own provider test pair and owner activation pass.

**Critical proof:** Real test and owner enablement; opt-out between queue and retry suppresses delivery.

### sms-marketing — N · M5

**Standalone result:** Permissioned SMS with selected SMS provider, opt-out and cost limit; CRM optional.

**Build steps:**
1. Record channel permission, sender identity, country support and opt-out.
2. Implement a selected SMS adapter with spend caps, rate controls and verified callbacks.
3. Test STOP handling, retry and a real controlled provider delivery.

**Critical proof:** STOP/opt-out, duplicate callback, destination support and spend cap.

### whatsapp — N · M5

**Standalone result:** Provider-backed approved business messaging and managed conversations; CRM optional.

**Build steps:**
1. Add business onboarding, approved templates and conversation state.
2. Implement the selected provider webhook, message delivery and staff handoff.
3. Verify permissions, templates and real controlled messages before activation.

**Critical proof:** Template/permission state, inbound verification and staff handoff.

### web-chat — N · M8

**Standalone result:** Grounded chat over approved business content and human fallback; inbox/CRM connection optional.

**Build steps:**
1. Define the approved knowledge set, tenant scope and disclosure.
2. Build a chat interface with grounded answers, refusal and a manual escalation path.
3. Add optional inbox/CRM adapters and test adversarial questions and unanswered cases.

**Critical proof:** Escalation and isolation work under unanswered and adversarial questions.

### voice-receptionist — X · M8

**Standalone result:** Explicit telephony provider, reviewed script/language and human fallback; booking/CRM optional.

**Build steps:**
1. Choose the telephony provider, supported languages, scripts and escalation owner.
2. Implement bounded call actions, recording choices, cost limits and manual fallback.
3. Connect booking or CRM only when selected and verify with real test calls.

**Critical proof:** Real test calls, interruption, cost stop and disclosed recording rules.

### back-office-ai — X · M8

**Standalone result:** Bounded drafts/summaries on approved sources; external write actions optional and separately permitted.

**Build steps:**
1. Create a narrow catalog of read and draft actions with per-user permissions.
2. Apply tenant, data, budget and approval boundaries to each requested action.
3. Evaluate unsafe requests, cross-business isolation and the review queue before enabling writes.

**Critical proof:** Cannot read another business or execute an unapproved action.

### campaign-ai — X · M8

**Standalone result:** Draft campaign concepts for review; any selected delivery channel is optional and separately activated.

**Build steps:**
1. Create a draft-only workflow from approved facts, tone and offer inputs.
2. Require human review of claims, audience permissions and budget.
3. Hand an approved draft to an explicitly selected channel; drafting never sends.

**Critical proof:** Drafting makes no provider send or budget commitment.

### human-handoff — P · M5

**Standalone result:** Manual support queue, assignment, notes and escalation; channel and CRM connectors optional.

**Build steps:**
1. Build a scoped conversation or request queue with states, assignment and notes.
2. Add unassigned, escalation and offline paths with staff permissions.
3. Attach individual communication channels and CRM only through optional adapters.

**Critical proof:** Unassigned/offline cases remain visible and customer data stays scoped.

### ai-budgets — X · M8

**Standalone result:** Per-business metering, limits, alerts and override audit for whichever usage is enabled.

**Build steps:**
1. Define per-business budgets, usage units, reservation and alert thresholds.
2. Atomically reserve spend before parallel actions and release or reconcile unused amounts.
3. Test limit exhaustion, provider failures, audit and authorized overrides.

**Critical proof:** Concurrency cannot exceed budget via parallel reservations; outage fails safely.

## Commerce and bookings

### product-catalog — P · M3

**Standalone result:** Products/services, variants, prices and media with no inventory or gateway required.

**Build steps:**
1. Model products and services, variants, categories, prices and revisions.
2. Build owner-managed editing, import and a read-only public projection.
3. Add optional inventory, POS and payment bindings without making them prerequisites.

**Critical proof:** Price/variant revision and isolation; import retry.

### ecommerce — P · M3/M4

**Standalone result:** Product browsing, cart and order with declared manual or online payment mode; inventory integration optional.

**Build steps:**
1. Build a cart and order from a selected catalog with server-checked totals.
2. Support an explicit manual-payment flow and selected online gateway as separate modes.
3. Add optional stock reservation and fulfilment, then test duplicate orders and payment outcomes.

**Critical proof:** Totals and order state persist; only verified payments are marked paid.

### point-of-sale — N · M3/M4

**Standalone result:** Selected POS device/vendor connection or explicitly scoped local till; inventory and gateway per mode.

**Build steps:**
1. Choose an explicitly supported device or define the local till mode and jurisdiction.
2. Implement authorized sales, voids, refunds, offline queue and reconciliation.
3. Test the actual device, recovery and applicable fiscal requirements.

**Critical proof:** Actual device, offline queue, duplicate transaction and end-of-day reconciliation.

### inventory — N · M3

**Standalone result:** Item identifiers, movement ledger, counts and reservations; catalog/POS links optional.

**Build steps:**
1. Create item identifiers, locations, opening counts and append-only movements.
2. Implement reservations, receiving, adjustments and counts with transactional conflict handling.
3. Add optional catalog/POS connectors and reconcile movement totals and last-unit races.

**Critical proof:** Concurrent last-unit reservation and movement reconciliation.

### restaurant-menu — I · M3

**Standalone result:** Restaurant categories, prices, availability and owner-reviewed dietary data; orders optional.

**Build steps:**
1. Audit menu categories, items, prices and available Node/PHP editing.
2. Expose owner-reviewed dietary and allergen fields without unsupported medical claims.
3. Test public display and editing independently of online ordering.

**Critical proof:** Accurate public display, editable allergen flags and no automatic medical claim.

### pickup-delivery — P · M3

**Standalone result:** Existing pickup requests and status; delivery/courier adapter only when selected.

**Build steps:**
1. Preserve pickup requests, pricing and staff status changes.
2. Add capacity and duplicate-request controls without requiring a courier provider.
3. Implement a separately selected courier adapter and expose failed or uncertain dispatches.

**Critical proof:** Capacity/duplicate order checks; courier failure is visible.

### table-reservations — I · M2/M3

**Standalone result:** Reservation requests and staff confirmation; menu selection optional.

**Build steps:**
1. Keep reservations as requests until staff review available capacity.
2. Build duplicate-safe creation, owner/staff confirmation and optional menu choices.
3. Test conflicts and customer-facing wording without promising unverified capacity.

**Critical proof:** No false automatic capacity promise; conflict and staff review shown.

### appointments — N · M2

**Standalone result:** Services/resources/availability and booking without CRM, payments or external calendar.

**Build steps:**
1. Model services, resources, local time zone, availability, buffers and booking states.
2. Check availability and reserve the resource in one database transaction, including cancellation and rescheduling.
3. Handle daylight-saving changes and simultaneous requests; add calendar, CRM, deposits and reminders only as optional adapters.

**Critical proof:** Two clients racing for one slot: at most one confirmed; time-zone edge cases pass.

### classes — N · M6

**Standalone result:** Sessions, recurrence, capacity, attendance and waitlist; paid membership optional.

**Build steps:**
1. Create recurring sessions, instructors, capacity and attendance records.
2. Implement cancellation, waitlists and single promotion under concurrency.
3. Connect memberships or payments only when selected and verify manual enrolment alone.

**Critical proof:** Capacity under concurrency; cancellation promotes at most one next person.

### field-service — N · M6

**Standalone result:** Jobs, dispatch and completion; appointments, quotes, stock and invoices optional.

**Build steps:**
1. Create scoped jobs, dispatch states, assignments and completion records.
2. Add conflict-aware offline notes and controlled attachment handling where needed.
3. Connect scheduling, quotes, inventory or invoices as separate optional steps.

**Critical proof:** Concurrent assignment, offline changes and customer separation.

### furniture-workshop — X · W3 (added 9 December 2026)

**Standalone result:** Configurator import, immutable revisions, cut list, sheet plans and estimate; quotes, offcut stock, DXF and CNC follow as separate steps.

**Build steps:**
1. Import configurator projects into append-only revisions with stable part IDs, input and result hashes and the engine version (built locally as the `workshop` pack, Node and PHP).
2. Add owner-configured edge banding, offcut stock through the inventory ledger and a quote draft from the estimate.
3. Add the 3D design workspace, then DXF and a CNC beta for one named machine, released by an operator.

**Critical proof:** The calibration project matches the configurator's cut list, and a changed size never rewrites an earlier revision.

## Membership and access

### memberships — N · M6

**Standalone result:** Plans, manual membership status and entitlements; portal, billing and invoicing optional.

**Build steps:**
1. Model plans, validity periods, manual status and entitlements.
2. Implement pause, expiry and cancellation with auditable access changes.
3. Add optional customer portal and provider-backed recurring billing with failure handling.

**Critical proof:** Expiry/cancellation revoke eligibility once; manual plans need no gateway.

### check-in — N · M6

**Standalone result:** Guest/attendance check-in and staff override; membership/appointment verification optional.

**Build steps:**
1. Implement guest and staff-recorded attendance with a manual fallback.
2. Deduplicate scans and record authorized overrides without requiring a membership system.
3. Optionally check selected membership or appointment entitlements.

**Critical proof:** Duplicate scan and expired entitlement handling, with manual fallback.

### door-access — N · M8

**Standalone result:** Access rules for a named supported controller; membership/check-in sources optional if manually managed.

**Build steps:**
1. Specify the exact supported controller, access rules and accountable site operator.
2. Build credential provisioning, revocation, monitoring and a safe offline/emergency policy.
3. Run supervised on-site hardware and safety tests before offering activation.

**Critical proof:** On-site emergency, offline and rapid revocation tests with responsible operator.

### member-mobile — N · M8

**Standalone result:** Scoped mobile experience for selected supported functions; billing, check-in and bookings optional.

**Build steps:**
1. Choose the supported mobile stack and the small set of enabled client features.
2. Implement authentication, recovery, notifications and update/error handling.
3. Test real iOS/Android devices and complete the required store-release process.

**Critical proof:** Real iOS/Android device, recovery and store/update acceptance.

### loyalty — I · M1

**Standalone result:** Existing points/stamps/rewards, contact and consent foundations; CRM, marketing and restaurant orders optional.

**Build steps:**
1. Preserve signed rules, approved thresholds, append-only ledger and legacy migration behavior.
2. Complete tenant-scoped merge/erasure and PHP vector/runtime checks, including refunds and holds.
3. Generate loyalty without CRM or restaurant ordering and verify the client’s approved rules and legal review.

**Critical proof:** Signed rules, duplicate awards, refunds after spend, hold expiry and legacy migration vectors.

## People and finance

### staff-planning — N · M6

**Standalone result:** Staff, shifts, time and approval; payroll/accounting optional.

**Build steps:**
1. Model staff availability, shifts, roles and time records independently of payroll.
2. Add approvals, changes, conflict detection and time-zone handling.
3. Export approved time and attach a payroll provider only when selected.

**Critical proof:** Role restrictions, time-zone overlaps and approved time export.

### staff-onboarding — P · M6

**Standalone result:** Task/checklist, authorized access and revocation; optional document/signature integration.

**Build steps:**
1. Create role-scoped onboarding and offboarding checklists with minimal staff data.
2. Provision and revoke access through the existing security service.
3. Add optional document/signature adapters and verify retention and access after departure.

**Critical proof:** Former staff lose access and minimal retained records follow policy.

### payroll — N · M8

**Standalone result:** Selected country/provider integration for payroll processing; scheduling import optional.

**Build steps:**
1. Choose a supported country, qualified reviewer and named payroll provider.
2. Map approved pay inputs, secure employee records and prepare a reviewable preview.
3. Verify provider submission, corrections and reconciliation with the qualified reviewer.

**Critical proof:** Qualified reviewer and real-provider test reconcile pay inputs and corrections.

### accounting — N · M4

**Standalone result:** Accountant-approved chart, mapped records and selected external provider; invoice/payment sources optional.

**Build steps:**
1. Agree source ownership, chart mapping and tax treatment with the accountant.
2. Implement a selected provider adapter with idempotent posting and correction states.
3. Reconcile balances and failed syncs; invoices and payments remain optional sources.

**Critical proof:** Duplicate sync, corrections and totals reconcile; no double posting.

### expenses — N · M4

**Standalone result:** Receipts, expense claims and approvals; accounting export optional.

**Build steps:**
1. Create scoped expense claims with optional receipts and duplicate detection.
2. Add threshold-based approval, rejection and audit history.
3. Export approved claims manually or through an optional accountant-approved adapter.

**Critical proof:** Thresholds, rejection, duplicate receipt and scoped access.

## Data and automation

### migration — S · M0/M9

**Standalone result:** Versioned source/target mapping, dry run, quarantine and approved cutover; selected source adapter when available.

**Build steps:**
1. Inventory the source, rights, target schema and field mapping.
2. Run a dry import with quarantine, counts, sampled records and a verified backup.
3. Approve a cutover window and document rollback, ownership and post-migration reconciliation.

**Critical proof:** Backup/restore, reconciled counts and sampled records, rollback owner.

### workflow-automation — X · M8

**Standalone result:** Typed event/condition/action rules using selected capabilities; adapters optional.

**Build steps:**
1. Define typed event, condition and action contracts for installed capabilities.
2. Add durable state, bounded retries, loop protection and idempotent local effects.
3. Require separate authorization for external effects and surface uncertain outcomes.

**Critical proof:** Loop prevention, retry limits, disabled action and uncertain external result.

### analytics — P · M7

**Standalone result:** Measurement setup and consent-aware dashboard from selected sources; forms/ads/CRM optional.

**Build steps:**
1. Define selected events, consent rules, source ownership and reporting periods.
2. Connect permitted sources and retain provenance and unknown measurements.
3. Verify event lineage and a known test conversion without fabricating missing metrics.

**Critical proof:** Verified event lineage; unknown conversion remains unknown.

### customer-retention — P · M5

**Standalone result:** Inspectable segments and approved manual follow-up; email, SMS and loyalty optional.

**Build steps:**
1. Create inspectable segment definitions and a staff-reviewed follow-up queue.
2. Recheck purpose, consent and suppression for the selected channel at send time.
3. Add optional email, SMS and loyalty adapters with frequency controls and observed results.

**Critical proof:** Consent/purpose and suppression rechecked when any channel sends.

### data-sync — X · M8

**Standalone result:** Explicit source/target mappings, field authority, change/deletion handling; provider adapter per connection.

**Build steps:**
1. Declare each field’s authority, direction, mapping and deletion policy.
2. Build idempotent, retryable adapters with conflict and failure queues.
3. Reconcile counts, out-of-order updates and failed deletion propagation.

**Critical proof:** Duplicates, ordering, conflict and failed deletion reconciliation.

## Care and operations

### hosting — S · M9

**Standalone result:** Agreed host, domain, TLS, persistent storage, release and rollback; chosen runtime only.

**Build steps:**
1. Select the runtime and host for this client, with private configuration and durable storage.
2. Prepare TLS, health, scheduled jobs and a repeatable staged release.
3. Exercise rollback and record the actual host results before launch.

**Critical proof:** Real-host health, scheduler and rollback exercise.

### backups — S · M0/M9

**Standalone result:** Scheduled encrypted backups of every required database/file, with a retention owner.

**Build steps:**
1. List all selected module databases, uploads, secrets recovery and retention owners.
2. Schedule encrypted copies and isolate access to backup material.
3. Restore every required store on the intended recovery host and record the result.

**Critical proof:** Restore both Node databases and files on the intended recovery host.

### access-security — P · continuous

**Standalone result:** Account, role, session, secret and offboarding review for the chosen installation.

**Build steps:**
1. Map roles to selected client actions and enforce checks on every route, job and file.
2. Review sessions, secret storage, rotation, tenant boundaries and offboarding.
3. Test unauthorized, cross-business and recovery paths on the actual installation.

**Critical proof:** Deny cross-client access through routes, jobs, search, files and logs.

### payment-security — P · M4/M9

**Standalone result:** Applicable gateway and operational reconciliation controls; only relevant when payment is chosen.

**Build steps:**
1. Keep payment data and keys within the selected gateway’s approved boundaries.
2. Verify signatures, idempotency, amount/currency and refund/dispute ownership.
3. Reconcile real test transactions and document operational responsibilities.

**Critical proof:** Signed/duplicate callback, no card data exposure and refund/dispute handoff.

### consent — P · continuous

**Standalone result:** Purpose/channel preferences, applicable legal basis, suppression and rights workflow; no messaging provider forced.

**Build steps:**
1. Record channel and purpose choices with applicable notice and history.
2. Apply withdrawal and suppression at the time of an action; support access and erasure requests.
3. Implement module, provider and backup propagation with documented retention exceptions.

**Critical proof:** Withdrawal, export, erasure/retention exceptions and restored-backup case.

### monitoring — S · M9

**Standalone result:** Host health, error/queue alerts and incident owner appropriate to client scope.

**Build steps:**
1. Define health, queue, disk, scheduler and security signals for the selected host.
2. Route alerts to a named operator with thresholds and recovery instructions.
3. Trigger a controlled failure and verify detection and escalation.

**Critical proof:** A real failure is detected and reaches the agreed operator path.

### training — S · M9

**Standalone result:** Role-specific walkthrough and documented handover of selected modules.

**Build steps:**
1. Prepare role-specific walkthroughs for only the selected modules.
2. Have owner and staff perform the daily tasks on accepted staging data.
3. Provide an operating guide, record handover and note unanswered questions.

**Critical proof:** Owner/staff complete the agreed tasks without reference data.

### engineering-support — S · M9

**Standalone result:** Versioned support scope, update, escalation and incident handoff.

**Build steps:**
1. Define supported versions, contact channel, responsibilities and agreed scope.
2. Document update, incident, rollback and escalation procedures.
3. Verify operator access and handover without promising unstaffed response times.

**Critical proof:** Named owner and tested access/rollback; no unsupported response-time promise.

## Release evidence for each selected module

- Record the selected capabilities, runtime, version, input/output ownership, permissions, migrations, configuration, optional connections and documented privacy/retention behavior.
- Preserve passing behavior and failure test results, real generated-client standalone tests, relevant pairwise combinations and an actual-host restore and rollback result.
- Record provider/device and legal/professional acceptance only when applicable, the responsible owner and any unresolved issues. Do not activate unverified sending, payment or automation.
- Keep the module visibly in progress until those applicable checks pass; do not claim the entire system is complete because one slice passes.

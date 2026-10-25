# Growth OS — unified intelligence, delivery and automation plan

Planning version 2.0 · 25 October 2026 · Proposed implementation specification

This revision combines the previous integration master plan and disabled blueprint with the self-owned discovery, enrichment, website-audit and outreach-readiness engine. It supersedes version 1's implementation sequence: research quality comes first; operational writes still require shared authorization and execution controls.

Build one accountable workspace to find opportunities, prove problems, sell appropriate services, deliver them and measure what happened. The defensible asset is a permitted, dated evidence corpus plus reliable implementation and support. Additional integrations matter when their actual daily workflows work.

## 1. Product decisions

1. Standalone Growth OS is the product; Scout becomes an optional collection interface. Core research must work without the extension or Google billing.
2. One evidence/workflow contract connects research, the dossier, selected services, delivery and monitoring. Avoid conflicting business records, CRMs and queues.
3. Start with Lithuania and a few categories, expanding through evaluated unrelated clients. Do not promise every profession and country at launch.
4. Own permitted extraction, normalization, audit rules, identity resolution, history and operational outcomes. Connect specialist measurements where their value justifies their costs.
5. Keep unknown, inaccessible, absent, inferred and verified information distinct. Failed discovery cannot establish that a business has no website.
6. Research, paid implementation and managed operation have separate permissions, completion criteria and cost accounting.

The first commercial version can be an agency engine where a person reviews exceptions and delivers work. A public intelligence API and wider self-service marketplace follow proven data rights, quality, isolation, costs and support capacity.

## 2. Corrections to the supplied proposal

| Assumption | Conservative replacement |
| --- | --- |
| Google billing blocks Search Console | Search Console is free. Account access and property authorization/ownership are separate prerequisites. Billing does not establish the cause of this user's Search Console error [S01]. |
| Linked JAR extended extracts are unrestricted free data | Dataset 4034 marks access restricted. Public dataset 1484 has a separate license and narrower scope. Review every additional feed and field independently [S02–S03]. |
| Registry data supplies owners and their phone numbers | Do not promise this. Legal entity, trading brand, branch and decision-maker are distinct records. A published business phone does not prove personal ownership. |
| Cache everything forever; pay only once | Reuse data only within its source, purpose, retention and redistribution rules. Places content has storage restrictions; place IDs have a specific exception [S04]. Independently observed facts need independent evidence. |
| Own crawler replaces complete keyword/backlink/ranking products | It measures what it observes. Total keyword demand, all backlinks and all search positions require other evidence or a separately built index. |
| GEO readiness proves AI visibility | Separate content/entity readiness from sampled answer mentions and citations. Google documents no special AI schema or additional technical requirement for its AI search features; appearance is not guaranteed [S05]. |
| Lighthouse means real-user performance everywhere | Lighthouse is lab measurement. PSI field data requires sufficient CrUX samples; missing samples are unavailable, not zero [S06–S07]. |
| PostgreSQL/Redis must replace the current stack immediately | Preserve the working platform; add isolated collection workers. Choose a migration from benchmarks and requirements, with one authority per entity. Redis must not be the sole durable job/customer ledger. |
| Public contact means outreach-ready | Evaluate jurisdiction, channel, subscriber/recipient class, purpose, objections and provider terms separately. Lithuania changed relevant legal-entity marketing rules in April 2026 [S08]. |
| Cheapest automation guarantees the best results | Benchmark identical scope, evidence quality, useful outcomes and fully loaded cost. Establish savings from observed baselines. |

## 3. Existing foundation and verification boundary

The current saved rc40.7 catalog and implementation guide document 61 solution areas, nine categories, 12 industry starters, client solution/provider choices, interactive exports, agency service-request handoff and imported Node/PHP runtime foundations. Sender is a bounded encrypted workspace-admin account-read check, not campaign execution. These documents were read for this revision.

This task does not re-audit the complete current application source or rerun its application/browser tests. Earlier results remain historical. The available physical checkout was older than the documented rc40.7 release; do not use it to certify current implementation state. First synchronize the authoritative latest source and map proposed capabilities to code and tests.

Preserve working features through compatibility adapters. A catalog entry, available source, configured credential, passing fixture and live client deployment are different readiness levels.

## 4. One architecture, two connected loops

```mermaid
flowchart TD
    A["Permitted sources and client imports"] --> B["Policy checks and collection jobs"]
    B --> C["Evidence, identity and freshness"]
    C --> D["Measured audit and dossier"]
    D --> E["Selected services and approved scope"]
    E --> F["Authorized workflow execution"]
    F --> G["Node, PHP and provider adapters"]
    G --> H["Receipts and outcome measurement"]
    H --> D
    H --> I["Monitoring and human work queue"]
    I --> B
    C --> J["Rights-filtered API and exports"]
```

Research produces evidence and proposals. Approved delivery produces actions and receipts. Monitoring refreshes evidence and checks operation. The dossier is a read model over these records, not a separate authority.

| Component | Starting choice | Reason / later trigger |
| --- | --- | --- |
| Control plane | Existing app, permissions, business records and durable storage | Keep working dossier/cart/scope behavior. Hide storage details behind shared contracts. |
| HTTP worker | Separate bounded Node process/container; HTTP first | Keep arbitrary websites away from control-plane secrets and UI requests. |
| Browser/Lighthouse worker | Isolated service; low concurrency | Render only selected pages. Do not launch Chromium in unsupported edge/PHP runtimes. |
| Evidence artifacts | Encrypted object storage with scoped access/lifecycle | Store hashes, extraction versions and retention references in the database. |
| Jobs | Suitable existing persistent runner first | Add checkpoints, leases, fencing, outbox, cancel and recovery. BullMQ is an option, with replay-safe jobs and a durable run ledger [S09]. |
| Larger corpus | PostgreSQL/PostGIS candidate | Adopt when measured geographic queries, joins, size or cost justify migration. Avoid uncontrolled dual writes. |
| Local edition | App plus supervised local collector | One launcher reports actual services/ports and health. Closed terminals cannot be assumed to keep processes running. |
| PHP website | Authenticated central-engine adapter | Shared hosting can receive supported HTTP actions without hosting the crawler/voice fleet. |
| Node website | Runtime adapter plus supported background/stream services | Verify on the actual host; another template's source is not deployment proof. |

Render supports queue-consuming background workers. Its default filesystem is ephemeral; persistent disks impose scaling constraints. Choose durable storage appropriate to a fleet [S10–S11]. Docker provides a portability option, not universal hosting compatibility.

If adopting PostgreSQL row security, use scoped non-owner application roles and test owner/superuser/BYPASSRLS exceptions; RLS alone is not an isolation certificate [S12].

## 5. Research without mandatory Google billing

| Acquisition tier | Useful data | Limits |
| --- | --- | --- |
| Owner URL, approved import, business details or website ZIP | Initial subject and first-party facts | Record authority, scope and import rights. |
| Reviewed official open datasets | Legal identity and dated registry fields; candidate seeds | Registration is not proof of an operating storefront or complete brand/branch coverage. |
| Permitted business pages, sitemaps and reviewed directories | Contacts, social links, service facts and technical findings | Apply source policies, robots, rate limits, freshness and retention. |
| Optional authorized/specialist measurement | Search Console, licensed SERP/keyword/backlink data, PSI/CrUX | Missing account disables only its dependent module. |
| Optional supported Maps/provider collection | Additional candidates/platform facts | Consent, denial and policy restrictions become explicit blocked states; no bypass or completeness claim. |

The public registered-entity feed linked from dataset 1484 is `https://get.data.gov.lt/datasets/gov/rc/jar/iregistruoti/JuridinisAsmuo`. Its metadata identifies public access, CC BY 4.0, anonymized names for certain entity types and a monthly update schedule. Validate live schema, pagination, publication dates and observed cadence before implementing ingestion [S02]. Preserve attribution and change notices. Review address/status feeds and their joins separately. A status classifier does not itself establish a company's current status.

A supporting data-portal page returned 429 during this source review. This illustrates a required rate-limit path; it is not an importer benchmark or application test result.

OpenStreetMap can be evaluated as another dataset path. Public Nominatim is unsuitable for this bulk POI/resale design: its policy disallows systematic POI downloads and has additional usage/platform restrictions. Consider properly licensed extracts or a suitable operated service, including ODbL obligations [S13].

### Source policy and cache contract

Each source declares publisher/access method, allowed fields/purposes, reviewed license/terms, attribution, personal-data classification, storage/refresh/retention, permitted derivatives and redistribution, rate limits, robots handling, authentication, deletion and verification state. Unresolved storage/export rights default to deny. Robots permission alone does not grant all rights.

Cache keys include normalized subject/URL, source/license partition, authorization scope, collection profile, extractor/rule versions and content hash. Reprocess retained artifacts only while permitted. A retained artifact may be stale for a current finding.

Proposed freshness defaults, overridden by stricter source rules: technical checks seven days; contacts/domain roles 30 days; legal fields through the verified publication window; lab results seven days or after deployment. These are product defaults, not legal allowances. Require `expiresAt` or an explicit policy-supported indefinite-retention decision. Never infer forever from a missing value.

Private client records, transcripts and outcomes do not enter public or cross-client caches by default. A future intelligence API filters rights per field, including derivatives; an open field cannot authorize exporting an entire mixed-source record.

## 6. Canonical records and confirmation

One versioned **Business Manifest** binds confirmed identity/location/goals, selected solutions, prices/deliverables/exclusions, runtime, account mappings, workflow versions, autonomy, budgets and acceptance.

Record families:

- Identity: legal entity, brand, location/service area, person/contact and sourced role.
- Research: candidate, source policy, observation, permitted artifact, job, audit/check, keyword idea/measured query, competitor observation and issue.
- Commercial: lead/opportunity, quote revision, selected scope, request/order/change request and delivery task.
- Operations: customer, consent/eligibility/suppression, appointment/resource, product/stock/order, payment/subscription/entitlement, staff task and document.
- Execution: connector binding, workflow/run/step, approval/standing policy, budget, outbox/action, callback, receipt, reconciliation and outcome.

Private records are workspace/business scoped, with applicable location/customer scope. Validate references in reads, writes, search, exports, callbacks and background jobs; browser-supplied IDs are not authority.

Discovery collects bounded candidates. Before deeper research, show name, city, address, category, links, source/date and **Confirm / Different business / Edit details**. Persist the decision in UI activity and server run history. Rejection cannot create a confirmed subject or schedule downstream work. Bulk operation can use an operator-approved matching/import policy, with ambiguous matches queued; never silently merge similar names. Company codes identify legal entities, not necessarily a page's brand/branch.

Classify links as `official-site`, `social-profile`, `ordering-platform`, `booking-platform`, `marketplace`, `directory`, `parked`, `broken`, `ambiguous`, `none-discovered` or `owner-confirmed-none`. Wolt is an ordering-platform result unless independent evidence establishes another role. A failed request is not a nonexistent website. Validate domains with brand, location/contact evidence, redirects and legal links; shared domains/phones require care.

## 7. Own crawler and audit engine

Extract permitted contact details/roles, social profiles, language, technology hints, title/description, headings, canonical/noindex, schema, sitemap/robots, viewport, TLS/HTTP status, link samples, image-alt findings and conversion paths. Use rendering only where needed.

Preserve raw source text separately from normalization. Use an evidenced country hint for phone normalization; do not assume Lithuania for international branches. Keep email spelling/context; dedupe must not corrupt local parts. Never derive guessed private contact details from a person's name.

### Proposed pilot limits

| Resource | Initial limit |
| --- | --- |
| HTML pages / depth | 25 / three, within approved scope |
| Per-origin concurrency / gap | One / at least one second, including retries; stricter source limits win |
| Redirect chain | Five; manual destination validation at each hop |
| HTTP / render timeout | 15 / 30 seconds, abortable |
| Decoded HTML | 2 MiB per page |
| Combined transfer budget | 50 MiB per site, including render resources |
| Rendered pages | At most three selected pages |
| Lighthouse | Separate optional task: one representative page, three comparable runs |
| Whole attempt | Eight-minute initial deadline, then truthful partial results |
| Retries | At most three eligible transient attempts, jitter/backoff/Retry-After; no repeated automatic blocked-source attempts |

Bound sitemap expansion, decompression, browser requests, CPU/RAM and file types too. These limits are design defaults, not demonstrated capacity. Apply RFC 9309 plus stricter product/source policy [S14]. Enforce network egress and destination/IP validation for redirects, subresources and DNS changes; deny private, loopback, link-local and metadata targets [S15]. Private-site audits require a separately authorized worker. Keep browser sandboxing and non-root execution.

Each finding has rule version, evidence, observed condition/URLs, confidence basis, severity, suggested fix and acceptance test. Distinguish defects from recommendations. Missing FAQ, a particular word count, multiple H1s, copyright year or schema absence are not universal ranking failures. Validate purpose-appropriate structure and markup against visible approved facts. Avoid empty mass-produced city pages.

A crawl establishes potential indexability, not observed search-engine indexing. Disclose the sampled page scope.

## 8. Defensible SEO/GEO and commercial metrics

Every metric has subject, value/unit, observation kind, source, method/tool/rule version, time/window, scope, device/location as relevant, freshness and limitations. Kinds include measured-lab, measured-field, provider-reported, owner-confirmed, derived, inferred, sampled and unknown. Heuristic confidence is not a calibrated probability.

| Metric family | Own engine can establish | Requires separate evidence |
| --- | --- | --- |
| Website | Fetched status, TLS, metadata, heading/schema checks, link samples, controlled form tests | Search indexing, entire-site completeness, real conversion outcomes |
| Performance | Fixed-profile dated Lighthouse lab metrics | CrUX or appropriately collected real-user measurements; lab TBT is not field INP |
| Local relevance | Evidenced city/services, observed NAP comparisons, entity clarity | Located, permitted search observation for actual local positions |
| Keywords | Localized service/category/city intent ideas and page mapping | Volume/CPC/competition/rank from identified sources, never invented model numbers |
| Competitors | Dated observed nearby peers | Complete market coverage, market share and private economics |
| Authority | Observed citations/links with sample scope | A complete backlink graph requires an independently built/licensed index |
| GEO | Content/entity readiness and accessible business facts | Sampled grounded-answer mentions/citations with recorded protocol |
| Outcomes | Enquiries, CRM outcomes, handled calls, confirmed bookings/orders | Attribution and causal uplift need defined measurements/experiments |

Search Console is authorized property evidence, not competitors' private data or total keyword demand. Its query API returns top rows subject to limitations; absence is not proof of zero demand. Its geographic dimension is country, not city rank [S16].

### Scores and coverage

Separate **Digital Presence Health**, **Service Opportunity**, **Evidence Coverage** and **Outreach Eligibility**. A missing owned site makes website-audit Health not applicable; it does not establish a 0/100 audit or likelihood to buy.

For the versioned applicable check set, assign weights and measured results from zero to one. Initial proposed dimensions total 100: technical 20, performance 20, local/entity 15, content/navigation 15, conversion 15, basic accessibility/security 15. These weights are a product hypothesis, not Google's ranking formula.

- Coverage = measured applicable weight / all applicable weight × 100.
- Health = measured weighted results / measured applicable weight × 100.
- No measured checks means null Health. Below 70% coverage, label the score **Provisional** and show missing dimensions.
- Unknown, blocked, collection-error and stale states cannot become measured pass/fail. Not-applicable needs a rule-based reason, not a missing API.
- Critical blockers stay prominent irrespective of average. Freeze/show the denominator revision so removing a module cannot silently improve the score.

Research coverage is not website quality or knowledge of the entire market. A no-site case gets evidenced creation needs plus useful social/ordering links.

### Local keyword, competitor and AI-answer protocol

Normalize keyword ideas using Unicode-aware lowercase, preserving Lithuanian diacritics and original strings. Lowercase is a useful interface convention, not a search-engine requirement. Bind queries to confirmed city/service area, country, language, category, exact query, source/time and device where relevant. Browser location cannot replace the requested city. Cluster intent and map useful pages; review natural Lithuanian wording.

Select competitors by relevant category/geography, not an exact rating. A 10–20 km radius requires valid coordinates and stated scope. Keep available rating/review-count distributions and dates; five and 500 reviews provide different context. Never invent ratings above five or claim complete coverage. Show limitations when coordinates/platform facts are unavailable.

For AI visibility, record query set, provider/product, model/version if available, language/locale, grounding mode, date, repeated-run count, mention/citation matching and allowed retention. Report sampled counts and variation. Model memory or schema presence cannot establish actual answer visibility or a universal AI rank [S05].

## 9. The UI reflects persisted state

Client default: compact business summary, measured findings, useful free reading, top improvements, explicit unknowns and selected service plan. Use horizontal section navigation, one active panel, optional All view and expandable evidence. Keep raw JSON and compiler diagnostics in an expert drawer/export.

Example plain-language state: **“No action recommended yet: business goals and search-performance evidence are still missing.”** Retain the underlying boundary, version and evidence for review.

A persistent activity strip shows current step, last event time, counts, blocker and next action. Confirmation/rejection is visible and durable. A consent wall offers a labelled collector action and explicit retry. Provider outage leaves completed evidence intact.

Nodes read the same manifest and run/receipt state. Each exposes purpose, account/source mapping, readiness, last test, cost basis, problem and setup action. Drawing a connection creates a draft, not tool authority.

Three progress bars remain separate: research coverage; selected integration readiness; approved delivery acceptance. Credentials, fixture results or a rendered page cannot mark a capability live verified. Downloads preserve the workspace and HTML/JSON revision parity, with clear draft/saved labels and normal link behavior.

## 10. From finding to an accepted delivery

Bind findings to chosen solution, deliverable, dependency, acceptance test and real catalog price in the Business Manifest. The cart, proposal, exports, inbox and runner consume this exact revision. Unpriced work stays quote-required. Separate implementation, provider/usage/infrastructure charges and recurring support.

The 90-day plan is client-specific: foundation, agreed implementation, launch/measurement and improvement. Confirm dates/capacity during scoping. Include chosen tasks rather than copying Alma Chaab's plan to unrelated businesses. Service selection is not approval to send, spend, publish, change DNS or charge money.

Website generation/repair binds approved business facts, template/design revision and runtime capabilities. Propose pages, metadata, applicable schema, sitemap/robots and integration mappings on staging. Test mobile, forms, pricing, redirects, accessibility samples, consent, secrets, errors, backup and rollback; release under valid authority, then re-audit comparably.

Treat uploaded ZIP/source as untrusted: reject traversal/symlinks/bombs, bound counts/sizes, scan dependencies/secrets, quarantine extraction and never run uploaded installation scripts on the control-plane host. Node source does not prove PHP parity; both require supported-adapter tests and real runtime verification.

## 11. Shared connector and execution engine

Every connector declares provider/API version, capabilities, scoped account, scopes/mappings, data authority, callback verification, rate limits, plan prerequisites, costs, sensitivity, retries, acceptance tests and health evidence.

Readiness: Proposed → Scoped → Adapter implemented → Account configured → Mapping approved → Sandbox passed → Live verified, plus Degraded/Paused/Needs attention. Store dated proof. Catalog availability, account permission and operational health are separate.

Persist intended effects before dispatch. Atomically save mutations/outbox where possible; otherwise define a recoverable handoff. Use leases/fencing and stable action keys. A timeout after dispatch means uncertain; reconcile before replay unless documented provider idempotency makes replay safe.

Authenticate callbacks on raw bodies, dedupe scoped event IDs, protect replay and reconcile current provider state/version. Events may duplicate or arrive out of order; timestamp sorting alone is insufficient [S17].

Approval binds exact manifest/workflow/content/audience/account/destination/budget revisions, input digest and expiry. Recheck authority, eligibility, suppression and cost at dispatch. Changes invalidate affected approvals. Observe, Draft, Approved action and narrow Standing rules remain distinct; standing rules avoid repeatedly asking for ordinary already-authorized operations.

Receipts distinguish requested, accepted, confirmed, uncertain, failed and cancelled. Acceptance is not delivery, settlement, booking completion or revenue. Human exceptions need an owner, deadline, impact and safe next action. Support pause/cancel and bounded reconciliation.

### AI task routing

Benchmark extraction, matching suggestions, classification, grounded drafting, translation, visuals, code proposals and conversations independently. Record dataset/task version, quality, abstention, latency, tokens/cost and approved data route. Models receive minimal data, no raw credentials and no uncontrolled write tools.

Fetched pages, code, PDFs, reviews and transcripts are untrusted. Test indirect prompt injection and unsafe HTML/code output. Enforce permissions and tool arguments outside the model; filtering or another model cannot replace those boundaries [S18]. A fallback provider must preserve approved processing/retention rules.

## 12. Connected workflows and the broader work library

| Workflow | End-to-end proof |
| --- | --- |
| Research | Candidate → confirm → permitted collection → measured audit → dossier; correct identity/roles, sources, unknowns and recovery |
| Audit to service | Finding → selected quote → approval → staging fix → launch → rescan; exact revision and no inherited client facts/secrets |
| Enquiry to staff | Inbound/form → dedupe → CRM → assigned task → acknowledgement; outage recovery, marketing eligibility separate |
| Sender | Approved audience/content → current eligibility/suppression → budget → dispatch → supported receipts; scoped routing and uncertainty handling |
| Voice/chat booking | Approved knowledge → availability → customer confirms → reservation/handoff; capacity, language, timing and fallback |
| Advertising | Brief → reviewed creative/landing page → tracking test → paused draft → authorized activation → reporting |
| Membership | Verified billing → entitlement → class/check-in → renewal/cancel; authoritative state and duplicate/old-event handling |
| Managed operation | Health/backup/change event → task → approved repair → verification/report; restore, access rotation and incident ownership |

Sender account-webhook creation is paid-plan only. The existing read-only account check cannot establish audience isolation, sending or delivery tracking. Implement a verified acceptable alternative where necessary or keep dispatch disabled [S19].

Retain all catalog departments: reception/support; sales/proposals; marketing/content; websites; bookings/field services; commerce/restaurants; memberships/mobile/access; finance/purchasing; people/payroll; documents/admin; management/maintenance. Reuse triggers, records, approvals, adapters, receipts and exception queues rather than inventing separate engines.

Declare authority: owner-approved business facts; chosen calendar for capacity; POS/inventory for stock; verified payment provider state; scoped permission/suppression records; approved content revision; qualified accounting/payroll process. Define sync direction, conflicts, correction, deletion and export before two-way updates.

Keep human responsibility for negotiations/commitments, sensitive account access, disputes, safety, dietary facts, unusual stock/finance events, employment decisions, payroll/tax treatment and physical access exceptions. Fiscal POS, health/HR data, devices and payroll require actual country/industry/runtime review.

If considering n8n, review the exact product licensing: its current FAQ distinguishes internal/agency workflows from users configuring workflow logic, even through a custom interface [S22]. Do not assume a hidden builder removes licensing obligations.

## 13. Advertising and the user's own voice agent

### Advertising

Start with provider-neutral briefs, creative drafts, local landing-page mappings and tracking specifications. Add one provider's read-only reporting and paused drafts first. Confirm client asset ownership, permissions, API access, billing and rate limits. Google Ads API access has its own onboarding; an internal research engine cannot replace an advertiser account [S20]. Meta/other channels remain optional reviewed adapters.

Activation approval binds account, currency/time zone, budget, geography, audience, creative/destination and expiry. Monitor/alert/pause early, while disclosing reporting delays and platform spending semantics. Google documents that most campaigns may spend up to twice an average daily budget on a day; it is not an absolute daily cap [S21]. Local software cannot promise instantaneous control over all externally incurred spend.

Keep impressions, clicks, provider conversions, website enquiries, qualified leads, bookings/orders and revenue separate. Validate and dedupe events; account for consent/purpose, attribution windows, lag and refunds. Platform attribution is not causal uplift. Missing verified revenue/cost means unknown ROAS, not a model guess.

### Voice

Place the user's own voice agent behind the same business-scoped tools, receipts and human queue. Begin with inbound reception and staff fallback. Owning the agent does not remove number/media transport/routing/usage costs.

Test Lithuanian/selected languages, accents/noise, interruptions, turn latency, silence/dropouts, private questions, incorrect prices, availability conflicts, time zones/DST, call transfer and emergency-routing behavior. Agree disclosure/recording/transcript/retention for the actual deployment. Keep outbound marketing and sensitive tasks separate until policy and provider capabilities are verified.

## 14. CRM and outreach readiness

Build contact attempts, channel, disposition, objection, follow-up, assigned person, eligibility evidence, last verification and suppression before automated outbound campaigns. Email/phone verification is dated evidence, not permanent reachability or permission.

Version rules by jurisdiction, channel, subscriber/recipient class, purpose and provider. Lithuania's current VDAI guidance describes the April 2026 change allowing relevant marketing to legal-entity subscribers without prior consent while requiring clear free opt-out and honoring objections; its examples and conditions matter [S08]. Do not hard-code either all-B2B-is-allowed or every-B2B-requires-consent. Uncertain classifications require review, with separate personal-data and provider requirements respected.

Recheck eligibility, destination, suppression, frequency/quiet hours where applicable, content and budget at dispatch. Reimport must not reactivate an opted-out contact. Retain minimum necessary suppression evidence under the approved policy. This specifies controls; it does not approve any specific campaign as lawful.

## 15. Security, resilience and honest operation

Use least-privilege scoped credentials, encryption/rotation, authenticated collectors and short-lived job tokens, schema validation, replay defenses, rate limits, CSRF/session controls, safe HTML rendering, upload quarantine, dependency/secret checks, auditable privileged changes and tested restoration.

Research browsers cannot inherit operational email/billing/client-login sessions. Protect/redact artifacts/logs. Client reports exclude private CRM notes, transcripts, credentials, restricted fields and other tenants' references.

Provide per-business pause, global dispatch stop, circuit breakers, incident ownership and recovery playbooks. Backups count after an actual restore drill. Research-cache and operational-ledger loss need different agreed RPO/RTO; after restore, reconcile provider effects and deletion/suppression tombstones before restarting writes.

No finite test run makes a system immortal or bug-free. Aim for bounded failure, visible partial results and safe recovery without losing user work.

## 16. Evaluation and stress-test program

The companion `Growth-OS-Stress-Test-Specification.json` is an unexecuted acceptance inventory. Every actual result must identify commit/build, runtime/configuration, fixture/live-source level, permissions, input/output artifacts, time/cost, exit status and blockers.

Start with 60 manually reviewed cases: three cities × four categories × five presence conditions (official active, moved/broken, social-only, third-party-only, none-discovered). Add same-name branches, legal/brand mismatches, shared phones, diacritics and multilingual pages. Keep designed edge cases separate from a realistic held-out sample. Adjudicate labels and record dates.

Report field-level precision/recall, abstention/coverage, denominators, errors by slice and confidence intervals where justified. Unlabelled is not negative. A small perfect pilot does not establish near-perfect future performance.

Proposed gates:

- All critical factual findings link to dated source/evidence; suggestions are labelled.
- No wrong automatic identity/domain merges in the reviewed pilot. Do not enable general auto-confirmation from a tiny sample.
- Evaluate extracted contacts separately from ownership, reachability and eligibility. An initial target of 200 adjudicated field decisions is an evaluation minimum, not a universal accuracy guarantee.
- Same evidence/rule versions reproduce deterministic results. Unknown-to-unknown rescans cannot inflate coverage.
- Every claimed repair has a matching verification; deployment success alone does not prove SEO/conversion impact.
- Node and PHP each pass supported runtime contracts; unsupported combinations remain explicit.

### Failure families

| Family | Inject | Required behavior |
| --- | --- | --- |
| Identity/geo | Same brand elsewhere, wrong legal entity, incidental browser location | No silent merge/confirmation; exact requested geography persists |
| Website roles | Wolt/social first, cross-brand redirect, temporary denial | Correct role or uncertainty; no fake official website |
| Source rights | Approval revoked, retention expiry, absent attribution, restricted export field | Stop affected operation/export with a dated reason |
| HTTP/browser | 429/403/5xx, slow server, infinite sitemap, redirect loop, resource exhaustion | Bounded use, backoff and recoverable partial evidence |
| Jobs/storage | Duplicate, checkpoint crash, expired lease, database outage | Recover safely; no repeated committed effects or lost acknowledged intent |
| Security | SSRF/rebinding, cross-tenant IDs, ZIP traversal/bomb, stored XSS | Deny/quarantine without private access, leakage or code execution |
| AI | Webpage injection, invented metrics, malformed output, outage | Reject/label output; no additional tool authority |
| Metrics | Missing API, no samples, stale result, changed denominator | Unknown/stale/provisional state and reproducible math |
| Delivery | Changed order, unsupported PHP feature, bad launch/restore | Stale actions blocked; rollback/human queue and truthful progress |
| Messaging/ads | Opt-out in queue, timeout after send, duplicate callback, delayed spend | Fresh suppression, uncertain-effect reconciliation and correct budget semantics |
| Voice/booking | Simultaneous callers, DST, transfer failure, wrong language | Capacity/time correctness, grounded fallback and staff ownership |
| UX/orders | Reload during confirmation, duplicate order, mismatched download revision | Durable progress, one effect and exact scope/export parity |

### Controlled load

Use owned/staging fixture hosts and instrumented provider substitutes. Never stress third-party sites, platforms or customers. Live verification is separately bounded and authorized with a cost cap.

Ramp 1 → 5 → 20 → 50 submitted scans while actual worker concurrency stays limited. Then enqueue 500 synthetic jobs over ten minutes to test admission control, fairness and draining. Perform a four-hour soak only after smaller runs pass. Inject worker restarts and database/object/queue outages. Capture p50/p95/p99 request/job/queue timing, oldest job, errors, CPU/RAM, bytes, artifact growth and cost, with hardware documented.

Proposed targets, not current achievements: request acknowledgement within five seconds; cached dossier/API reads p95 below 1.5 seconds on the agreed staging load; active progress heartbeat within 15 seconds; collection respects its deadline; one tenant cannot exhaust another's reserved capacity.

Release requires every applicable critical test passing with evidence. Skips, missing fixtures and inaccessible providers remain capability gaps, regardless of aggregate pass counts. Separate contract fixtures, runtime/browser checks, permitted live-source checks, live-action pilots and restore exercises. Give residual noncritical issues an owner/disposition.

## 17. Cost and commercial viability

Measure cost per usable audited business: provider/data access + HTTP/browser/Lighthouse compute + AI + storage/egress + failures + operator review. Measure cost per completed workflow separately. Free-license data still has operational cost.

Progress from eligible cache → HTTP identity/site checks → selected deeper crawl → selected rendering/lab audit → optional specialist measurement → reviewed delivery. Coalesce eligible duplicate jobs and refresh only affected evidence. Internal fixture quotas can be generous; billable external actions still need hard approved limits.

Publish what a monthly plan/token buys: scope, refresh, units, included usage, overage and duplicate/failure billing policy. A cached lookup and browser audit need transparent cost units. Reconcile charges against actual work.

Compare competitors on matched country/category, verified fields, freshness, rights, coverage, latency, quality and support. Price sustainably from observed unit costs. Do not promise to undercut every provider or replace their complete indexes without evidence.

Offers can progress from useful free snapshot → deeper evidence audit → scoped implementation → monitoring/managed workflows → rights-filtered API. Initially route service orders to the operator with clear staffed hours, capacity, responsibilities and response targets; a one-hour contact target is not an unstaffed guarantee.

## 18. Implementation waves

| Wave | Delivery | Exit evidence |
| --- | --- | --- |
| 0 | Sync authoritative source; capability/endpoints/jobs/settings/runtime inventory | Implemented/tested/missing ledger and reproducible baseline |
| 1 | Source/evidence policy, brand/legal/location, domain roles, confirmation/activity and isolation | Wrong-match, role and rights gates pass; confirmation schedules research |
| 2 | Standalone bounded HTTP audit, optional browser/Lighthouse, contacts/socials, rules/scores/local keywords and compact dossier | Google-free start-to-report journey, partial failure recovery and source-linked findings |
| 3 | JAR incremental ingestion, cache/freshness/monitoring, golden corpus and quality/cost/load dashboard | Checkpoint/schema/deletion paths pass; held-out results and operating costs measured |
| 4 | Price/deliverable manifest, exact client order, staging repair/generation, approvals/verification/rollback | Two unrelated businesses delivered using shared contracts; Node/PHP supported paths pass |
| 5 | Business-scoped connectors, durable actions/receipts/reconciliation; enquiry → CRM → staff, then Sender | Authorized pilot with duplicate, uncertain, opt-out, budget and fallback proof |
| 6 | Own inbound voice/chat and booking; ads reporting/paused drafts/gated activation | Language, capacity, transfer, tracking and spend-reconciliation proof |
| 7 | Selected commerce/POS/accounting, memberships/classes/mobile, staff/payroll/devices | Actual industry/country/device/runtime acceptance and restore |
| 8 | Public SaaS/API, scoped keys, field rights, async jobs, metering/billing/export/deletion and support | Isolation, abuse/load/cost controls, restore and customer lifecycle proof |

Design the common event/action contract during waves 1–2. Use a durable minimal research runner; full consequential-write dispatch must pass before relevant delivery/operational actions. Avoid building a disposable crawler that cannot join the delivery engine.

First implementation tickets:

1. Sync latest source and create capability ledger.
2. Add source policies, observations/artifacts, freshness and field-level export rules.
3. Add legal/brand/location, website roles and durable confirmation event.
4. Connect confirmation to one bounded standalone audit with resumable progress.
5. Add evidence-backed rules, coverage-aware scores and plain-language findings.
6. Bind keyword city/radius and social/ordering roles in all reports/exports.
7. Add selected lab measurements and monitored/versioned source ingestion.
8. Evaluate corpus and failure/load targets before expanding claims.
9. Bind findings, real services/prices, runtime modules and acceptance in one manifest.
10. Add scoped provider ownership, action authorization and reconciliation.
11. Prove CRM/handoff and own inbound voice/booking on a real authorized pilot.
12. Expand advertising, commerce/finance and industry adapters through their gates.

## 19. Later API and long-term advantage

Expose versioned permitted business/observation/audit lookup and async refresh with scoped keys, cursor pagination, idempotent submission, signed callbacks, quotas, reservations and auditable usage. Long jobs return a job ID, not a held-open browser request.

Return timestamps, provenance, scope, coverage, unknowns, metric type and required attribution. Separate private client intelligence from redistributable data. Add correction/removal, retention/deletion and export behavior; rate-limit enumeration and require additional authority for contact access. No public API precedes a rights inventory and cost benchmark.

The durable advantage is accurate local identity, permitted historical changes, tested delivery/workflow templates, measured outcomes and dependable support. It should not rely on retaining restricted information or preventing clients exporting their own data.

## 20. Deliverables and executed work

This is the unified implementation/operating specification. Blueprint v2 extends the three previous workflow drafts with research, delivery, advertising and membership drafts, source/metric contracts and release gates. All accounts are unbound; all workflows disabled; current-app import/execution support is explicitly false.

The companion stress-test JSON contains 84 planned, unexecuted scenarios across 14 failure families. Local artifact validation checks JSON, references/IDs, workflow acyclicity, disabled execution, guards, phase/test mappings, scoring weights and prior workflow preservation. That validation cannot establish implementation or runtime correctness.

Executed artifact checks passed: eight disabled workflow graphs, seven unbound connection drafts, seven source-policy descriptors, all scenario/phase references and preservation of the previous three workflow definitions. Ten deliberately invalid blueprint mutations were rejected by the local consistency validator. This was not JSON Schema certification or application testing.

No live business scan, account connection, message, call, ad activation, payment, website deployment or new production stress test occurred in this planning revision. Source verification and artifact consistency checks are separate from product certification.

## 21. Primary sources checked on 25 October 2026

Source summaries are narrow; architectural choices, limits and targets are design judgments. Recheck terms/capabilities during implementation.

- [S01] Google Search Console, free service/requirements: https://support.google.com/webmasters/answer/9128668?hl=en ; ownership: https://support.google.com/webmasters/answer/9008080?hl=en
- [S02] Public JAR dataset 1484: https://data.gov.lt/datasets/1484/ ; linked feed: https://get.data.gov.lt/datasets/gov/rc/jar/iregistruoti/JuridinisAsmuo
- [S03] Restricted JAR extract dataset 4034: https://data.gov.lt/datasets/4034/?resource_version=1741
- [S04] Places storage/attribution policies: https://developers.google.com/maps/documentation/places/web-service/policies
- [S05] Google AI search features: https://developers.google.com/search/docs/appearance/ai-features
- [S06] PSI lab/field data: https://developers.google.com/speed/docs/insights/v5/about
- [S07] Lighthouse: https://developer.chrome.com/docs/lighthouse/overview
- [S08] VDAI current legal-entity marketing guidance: https://vdai.lrv.lt/lt/naujienos/pokyciai-tiesiogine-rinkodara-juridiniu-asmenu-atzvilgiu-mrB/ ; linked FAQ: https://vdai.lrv.lt/public/canonical/1779182967/1405/05-19_DUK_Tiesiogin%C4%97%20rinkodara_juridiniai_asm_svetainei.pdf
- [S09] BullMQ idempotence/stalls: https://docs.bullmq.io/patterns/idempotent-jobs ; https://docs.bullmq.io/guide/jobs/stalled
- [S10] Render workers: https://render.com/docs/background-workers
- [S11] Render disks/ephemeral storage: https://render.com/docs/disks
- [S12] PostgreSQL row security: https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- [S13] Public Nominatim policy: https://operations.osmfoundation.org/policies/nominatim/
- [S14] Robots protocol RFC 9309: https://www.rfc-editor.org/info/rfc9309/
- [S15] OWASP SSRF prevention: https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
- [S16] Search Console query/limitations: https://developers.google.com/webmaster-tools/v1/searchanalytics/query
- [S17] Stripe callbacks: https://docs.stripe.com/webhooks
- [S18] OWASP prompt-injection/tool controls: https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html
- [S19] Sender paid account webhooks: https://api.sender.net/account-webhooks/create-webhook/
- [S20] Google Ads API access: https://developers.google.com/google-ads/api/docs/api-policy/developer-token
- [S21] Google Ads spending limits: https://support.google.com/google-ads/answer/10486637?hl=en
- [S22] n8n licensing: https://docs.n8n.io/n8n-community-license/community-license/license-faq

Project baseline: current saved Growth-OS-All-in-One-Catalog.md and Growth-OS-rc40.7-Implementation-Guide.md, read for this revision. The prior generated image remains a concept; its visual connections and the reference's prices do not certify functionality or value.

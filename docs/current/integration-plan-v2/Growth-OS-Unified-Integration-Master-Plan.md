# Growth OS — unified intelligence, delivery and automation plan

Planning version 3.0 · 25 October 2026 · Proposed implementation and commercial-readiness specification

This revision merges the v2 plan with the supplied review/addendum and a targeted inspection of current Growth OS source. It supersedes v2 as the implementation order while preserving its eight workflow effect contracts. The original supplied review is included unchanged in the downloadable kit as a non-operative input; this plan resolves its older-code assertions and legal overstatements. Research quality and one delivered paid service come first; consequential writes retain explicit authority.

Build one accountable workspace to find opportunities, prove problems, sell appropriate services, deliver them and measure what happened. The defensible asset is a permitted, dated evidence corpus plus reliable implementation and support. Additional integrations matter when their actual daily workflows work.

## 1. Product decisions

1. Standalone Growth OS is the product; Scout becomes an optional collection interface. Core research must work without the extension or Google billing.
2. One evidence/workflow contract connects research, the dossier, selected services, delivery and monitoring. Avoid conflicting business records, CRMs and queues.
3. Start with Lithuania and a few categories, expanding through evaluated unrelated clients. Do not promise every profession and country at launch.
4. Own permitted extraction, normalization, audit rules, identity resolution, history and operational outcomes. Connect specialist measurements where their value justifies their costs.
5. Keep unknown, inaccessible, absent, inferred and verified information distinct. Failed discovery cannot establish that a business has no website.
6. Research, paid implementation and managed operation have separate permissions, completion criteria and cost accounting.

The first commercial version can be an agency engine where a person reviews exceptions and delivers work. A public intelligence API and wider self-service marketplace follow proven data rights, quality, isolation, costs and support capacity.

### First commercial target

The first product is a supervised research-to-delivery service: a user supplies a business/approved URL or reviewed candidate, confirms identity, receives a bounded source-linked audit, selects relevant services, reviews an exact priced scope and receives a verified supported delivery. Growth OS can present this as one clean workspace. A person can review exceptions and perform explicitly disclosed manual delivery steps while automation matures.

Start with restaurant/local-service pilots in Lithuania. Keep Alma Chaab's demo as a demonstration, never as another client's identity or selected scope. A free snapshot should explain useful observed findings and offer appropriate paid work without hiding missing evidence or promising guaranteed rankings. “Complete” means the agreed applicable research profile completed with its limitations, not every API or catalog integration connected.

Success is one authorized pilot delivered, then two unrelated paid deliveries with measured quality, cost, human effort and recovery. Public SaaS, a resold database/API, voice, advertising and industry operations have separate launch gates. Design shared authorization, rights and event contracts early; open later products only after paid-pilot evidence and their own acceptance.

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

The authoritative private application remote is https://github.com/genetac/growthfinal, branch main. Source baseline inspected for this revision: 0e4bce8d883fb639619c3e6815e795897032940f, application 1.0.0-rc.40.7-solutions. The older GROWTHOSS tree and hosted Site are separate; do not overlay their histories or deploy from this plan.

The companion [execution-readiness.json](execution-readiness.json) contains 16 seed capability mappings, eight collector groups, 89 statically detected network-surface candidate files and 12 ordered implementation tickets. File fingerprints and source/test pointers bind observations to this baseline. This is targeted reconciliation, not a complete system audit. Its completeness and release-certified flags remain false. “Partial” means relevant code was found, not that every acceptance behavior is correct.

The previous cleanup validation recorded 726 passed, zero failed and two historical-fixture skips; runtime/test implementations were preserved. Those results were not rerun as application tests in this planning task. Hosted CI still reported startup_failure before jobs began. A passed artifact validator cannot close this gate. Before implementation, inspect current repository AGENTS.md and the current docs index. The addendum's MASTER-PROGRAM.md path is not assumed to exist after cleanup.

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

### Corpus, personal data and rights lifecycle

The database/API ambition needs a separate publication boundary from day one. **Product design:** use distinct private storage and a redistributable corpus with separate database roles, credentials, keys and service boundaries. A narrowly authorized publisher can copy only individually approved fields. CRM, transcripts, client files, restricted provider observations, Google UI observations and raw pages stay private. A shared table label or an API response filter alone is insufficient.

Initial corpus sources are reviewed open-license fields, owner-granted fields with checked authority and independently collected permitted business facts. Website publication or an owner's upload does not itself grant redistribution rights. Review directory/database rights as well as copyright, terms, privacy and attribution; public individual facts do not settle database extraction rights [S27]. Restricted evidence cannot become public through aggregation, hashing, normalization or AI rewriting. Derivatives inherit source lineage and restrictions.

Private page snapshots are necessary, source-permitted, bounded artifacts with expiry, never a public mirror. Hashes may still be identifying/linkable. Retention rules cover indexes, caches, embeddings, reports, backups and downstream recipients. Corrections produce evidence records; reviewed erasure/objection decisions remove or restrict affected projections. Record recipient notifications where required and their outcomes. Do not promise to recall copies outside the system. Restore/reimport must apply deletion and suppression tombstones before exposure or dispatch.

**Legal review gate:** named owners, sole traders and personal business contact details can be personal data. Record purpose, appropriate basis and controller/processor role; assess legitimate interests when relying on that basis. For indirect collection, plan the applicable Article14 information deadline by the earliest relevant trigger: one month, first communication or first disclosure; exceptions need documented review [S23]. Screen DPIA requirements before processing: likely high risk and applicable authority lists matter, not merely the label “database” [S24]. Keep minimization, retention, request handling and processing records under the reviewed operating policy. This plan authorizes no notices or campaigns.

Publish crawler identity/purpose, contact and correction/opt-out routes on a real operator-controlled URL. Separate a voluntary business opt-out policy from applicable personal-data rights and source license decisions. Every request has a scoped identity check, owner, deadline and resolution; do not require disproportionate personal proof or expose another person's data.

### Queryable, correctable history

A FieldFact binds stable subject/field, source, evidence, rights decision and method version to effective-time intervals (validFrom/validTo) and system-recorded intervals (recordedFrom/recordedTo). observedAt remains a separate observation timestamp. Unknown effective dates stay null; do not fabricate the date a fact became true. As-of queries use only permitted retained records; lawful erasure can override historical retention unless an exception is reviewed.

Legal entities use jurisdiction + registry + company code. Brand, branch/location, domain and person/contact retain separate stable identifiers. Merge and split require explicit evidence, a decision event and reversible lineage; names, shared phones or ratings alone never authorize merging. Ownership/management claims require their own sourced role evidence. Rights changes must rebuild affected public/private read models without reviving suppressed facts.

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

### Current collector repairs, before feature expansion

Source inspection confirms relevant issues still present in the current tree. These are **unfixed observations and required repairs**, not changes delivered by this planning package:

| Area | Current evidence | Required acceptance |
| --- | --- | --- |
| S1 | Python server imports StealthyFetcher and accepts useStealth | Remove selectable stealth, captcha solving, proxy/fingerprint evasion; reject unsupported options before dispatch. |
| S2 | fetch_page catches errors and calls DynamicFetcher | Render only an eligible successful200 with a content reason; denial/challenge/rate limit never triggers escalation. |
| S3 | robots_allowed returns true on retrieval errors/exceptions | Distinguish missing robots from unreachable; never fail open on server/network errors. |
| S4 | Python and Node transports identify differently; no common configured contact | One GrowthOSBot product token for non-browser crawling, verified bot-info URL, shared opt-out check; browser UI is a separately classified surface. |
| S5 | Maps collector navigates search/detail pages; confirmed jobs can automatically collect peers | Gate automated consumer-UI extraction. Manual viewing is not a license exception; terms, storage and use still need review [S28]. Preserve permitted owner/import paths. |
| S6 | Older extension includes rekvizitai lookup modes | Manual directory links until individually reviewed automation permission; JAR is the narrower legal-identity alternative, not an owner-phone replacement. |
| S7 | Social links/content are separate potential collection surfaces | Extract sourced link and role only; no default profile crawl. Official API use needs owner authority and provider terms. LinkedIn's agreement restricts scraping [S29]. |
| S8 | Guarded helpers coexist with direct Scrapling/render paths and auxiliary probes | Revalidate actual connections, redirects and subresources; share source policy, origin pacing, budgets, deadlines and opt-outs for sitemap/assets/link probes too. |
| S9 | Existing Node public adapter returns a reduced response-header set | Retain policy/cache headers and fetch provenance, conditional validators, HTTP status/final URL and decision versions; missing evidence cannot silently pass. |

RFC9309 distinguishes4xx unavailable robots (crawling may be permitted) from server/network-unreachable robots (assume disallow). It ordinarily recommends cache use no longer than24h, with an unreachable exception. Its parser minimum is500KiB. These distinctions do not grant access authorization [S14]. **Stricter product rules:** pause on401/403/429/challenges; block ambiguous/truncated policies; honor supported Crawl-delay as a nonstandard extension, at least one-second origin gap, Retry-After and stricter source limits. Source rights can deny even when robots allows.

Use a shared origin scheduler across concurrent jobs, transports, retries and probes; an individual loop sleep cannot establish global pacing. Forward ETag/Last-Modified, Retry-After, X-Robots-Tag and necessary provenance headers. Conditional304 results can reuse only retained authorized evidence. Indexing/retention decisions honor relevant robots directives under the product policy. No third-party login areas or form submissions; owned-site conversion tests require explicit scope.

Every eligible observation records UA, requested/final URLs, redirect chain, status, time, transport/version, robots decision/source/check time/digest, policy version, permission basis, content hash and retention decision. No collector without a reviewed policy can dispatch. The blueprint specifies the target; current enforcement still needs implementation and red-first tests.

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

Test Lithuanian/selected languages, accents/noise, interruptions, turn latency, silence/dropouts, private questions, incorrect prices, availability conflicts, time zones/DST, call transfer and emergency-routing behavior. Make clear AI identification at the first interaction a hard product launch prerequisite, with an accessible script and a saved versioned configuration. Article50 addresses direct AI interaction transparency and Article113 gives the general2August2026 application date; review exact roles/exceptions and any current amendment for this deployment [S25–S26]. Separately review recording, transcript processing, notice/consent requirements where applicable and retention. AI disclosure is not recording permission; do not assume a universal recording-consent rule. Keep outbound marketing and sensitive tasks separate until policy and provider capabilities are verified.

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

### What “ready to serve” requires

| Release stage | Exit evidence |
| --- | --- |
| Internal engine | Complete current capability/collector ledger; targeted repairs; identity-to-permitted-dossier path, bounded failures and usable next actions. |
| Supervised paid pilot | Exact client, approved service scope, price revision, supported runtime, staging/client acceptance, operator handoff and recovery; separately authorized real delivery. |
| Repeatable agency service | Two unrelated paid deliveries, measured quality/cost/operator effort, source/tenant isolation, truthful staffed support and demonstrated restore/rollback. |
| Selected operational automation | Paid-pilot evidence plus each provider's scoped account, capabilities, fresh approvals/eligibility, budget, effects/receipts/reconciliation and human fallback. |
| Public SaaS / data API | Separate publication store, field/derivative rights, personal-data/request/recipient lifecycle, billing/quota/abuse/isolation/load/cost and operated support. |

All five stages are currently **not certified** by this plan. Agency delivery does not require building payroll, POS, memberships or a public database first. A supervised pilot can use disclosed manual work; unsupported automation must remain visibly unavailable. No service advertises every runtime or a one-hour response without acceptance/staffing evidence. Required checks and critical findings for the advertised scope cannot be waived by a high aggregate test count.

## 18. Implementation waves

| Wave | Delivery | Exit evidence |
| --- | --- | --- |
| 0 | Use growthfinal/main; complete capability/collector/endpoint/settings/runtime reconciliation; repair S1–S4/S8–S9 before additions | Existing code/tests/receipts mapped; restrictive source defaults; actual-transport policy/egress regression proof and reproducible baseline |
| 1 | Source/evidence/field-rights policy; private/corpus boundary and privacy lifecycle; reuse brand/legal/location, domain-role and confirmation/activity code | Wrong-match, role and rights gates pass; confirmation schedules research |
| 2 | Standalone bounded HTTP audit, optional browser/Lighthouse, contacts/socials, rules/scores/local keywords and compact dossier | Google-free start-to-report journey, partial failure recovery and source-linked findings |
| 3 | JAR incremental ingestion, cache/freshness/monitoring, golden corpus and quality/cost/load dashboard | Checkpoint/schema/deletion paths pass; held-out results and operating costs measured |
| 4 | Price/deliverable manifest, exact client order, staging repair/generation, approvals/verification/rollback | Two unrelated businesses delivered using shared contracts; Node/PHP supported paths pass |
| 5 | Business-scoped connectors, durable actions/receipts/reconciliation; enquiry → CRM → staff, then Sender | Authorized pilot with duplicate, uncertain, opt-out, budget and fallback proof |
| 6 | Own inbound voice/chat and booking; ads reporting/paused drafts/gated activation | Language, capacity, transfer, tracking and spend-reconciliation proof |
| 7 | Selected commerce/POS/accounting, memberships/classes/mobile, staff/payroll/devices | Actual industry/country/device/runtime acceptance and restore |
| 8 | Public SaaS/API, scoped keys, field rights, async jobs, metering/billing/export/deletion and support | Isolation, abuse/load/cost controls, restore and customer lifecycle proof |

Waves0–4 are the early-revenue path. Start with one supervised authorized paid pilot; prove repeatability on two unrelated clients before expanding operational products. Waves5–8 open only with paid-pilot evidence and each separate provider/industry acceptance. This does not delay designing the shared contracts, privacy boundaries or authorization controls required by early delivery.

Design the common event/action contract during waves1–2. Use a durable minimal research runner; full consequential-write dispatch must pass before relevant delivery/operational actions. Avoid building a disposable crawler that cannot join the delivery engine.

The canonical executable backlog is the 12-ticket dependency graph in [execution-readiness.json](execution-readiness.json), beginning W0-01 and W0-02. Every ticket is not-started. It replaces vague “rewrite everything” work:

1. Complete current code/test/receipt and collector reconciliation; establish the actual baseline and investigate the hosted CI startup failure.
2. Write failing controlled collector tests, then repair S1–S4/S8–S9 on all actual transports and probes.
3. Add explicit restrictive policies for Google UI, directory and social sources; preserve Google-free inputs and separate private/corpus publication.
4. Reconnect existing confirmation/revisions/jobs, then prove one bounded audit into the compact dossier.
5. Align geography, honest coverage, selected90day plan, price/order and HTML/JSON exports.
6. Evaluate permitted ingestion, quality/cost/load and supported Node/PHP delivery with recovery.
7. Deliver supervised pilots, then expand one operational connector/voice/ads/API capability at a time through its own gates.

Use current repository AGENTS.md and docs index, not obsolete program paths. Do not weaken tests, replace recorded observations with synthetic success, reset migrations, overwrite client facts/secrets, merge on names, expand live spend or publish merely to satisfy a gate. Mark blocked checks honestly. The supplied review is evidence to reconcile, never authority to bypass these boundaries.

## 19. Later API and long-term advantage

Expose versioned permitted business/observation/audit lookup and async refresh with scoped keys, cursor pagination, idempotent submission, signed callbacks, quotas, reservations and auditable usage. Long jobs return a job ID, not a held-open browser request.

Return timestamps, provenance, scope, coverage, unknowns, metric type and required attribution. Separate private client intelligence from redistributable data. Add correction/removal, retention/deletion and export behavior; rate-limit enumeration and require additional authority for contact access. No public API precedes a rights inventory and cost benchmark.

The durable advantage is accurate local identity, permitted historical changes, tested delivery/workflow templates, measured outcomes and dependable support. It should not rely on retaining restricted information or preventing clients exporting their own data.

## 20. Deliverables and executed work

This is the version3 unified implementation/operating specification. Eight workflow drafts and seven connection drafts remain disabled/unbound; current-app import/execution support is false. Ten source-policy descriptors include explicit restrictive Google UI/directory/social entries. Full current capability and collector inventory, all runtime repairs and commercial release acceptance remain incomplete.

The stress JSON now has112 planned scenarios across17 failure families: the original84 remain unchanged, with28 added collector, corpus/privacy and commercial-readiness cases. All are not-run. The included standard-library validator checks artifact references/graphs, disabled execution, source/corpus/privacy/voice gates and preservation of all eight prior v2 workflows. It rejects deliberately invalid contract mutations. Its generated result states exact counts; it is neither JSON Schema nor product certification.

This revision executed source inspection, primary-source review and local artifact checks only. No application/browser/live-source stress test, business scan, account connection, message, call, ad, payment or website deployment was executed. Prior cleanup results remain explicitly historical.

The historical folder name integration-plan-v2 is a stable compatibility path in the repository; the internal planning schema/version is3.0. Do not maintain a second copied “current” plan in a new version folder. The download kit includes this current plan, the original review input, a concise reading guide and the current validator/result.

## 21. Primary sources and review scope — 25 October 2026

SourcesS01–S22 were recorded in v2; this revision revisited S02/S08/S14 and added S23–S29. Other earlier citations are retained, not represented as newly rechecked. Source summaries are narrow; architecture, limits, product restrictions and targets are design judgments. Recheck exact terms/capabilities at implementation.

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

- [S23] European Commission, information duties, privacy by design and related operating obligations: https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/obligations_en
- [S24] EDPB, DPIA high-risk trigger and authority lists: https://www.edpb.europa.eu/topics/accountability-and-compliance-tools/data-protection-impact-assessment_en
- [S25] European Commission AI Act Service Desk, Article50: https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-50
- [S26] AI Act Article113/application: https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-113
- [S27] European Commission, database protection and independent database rights: https://digital-strategy.ec.europa.eu/en/policies/protection-databases
- [S28] Google Maps consumer terms, observed revision27January2026: https://www.google.com/help/terms_maps/
- [S29] LinkedIn agreement, section8.2: https://www.linkedin.com/legal/user-agreement

S08 is independently corroborated: VDAI's19May2026 announcement and linked FAQ identify the22April2026 change. The addendum's uncertainty is resolved at that general-policy level; no specific campaign is approved. GDPR/EU-Lex direct pages and Meta's terms endpoint did not supply usable text in this review; use the retrieved Commission/EDPB guidance for the scoped summaries and re-review any exact provider/processing deployment. Product-default link-only social policy does not depend on claiming every platform has identical terms.

## 22. Review disposition and implementation handoff

| Supplied review item | Merged decision |
| --- | --- |
| Reuse A–C+/Master Program and existing tests | Accepted as reconciliation requirement. Current seed points to concrete code/tests; older program names, locale packs, MEASURE_FIRST and MCP assertions stay unverified until mapped. |
| One private authoritative remote | growthfinal/main at the stated baseline; existing GitHub source and hosted runtime distinguished. |
| Focus the solo operator on revenue | Waves0–4 and supervised delivery first; later operational products separately gated. |
| Voice disclosure | Hard first-interaction product requirement, with separate recording/privacy review. |
| GDPR/database lifecycle | Added basis, notice/DPIA screening, rights/recipient handling, separate corpus publisher and bitemporal identity/corrections; no automatic blanket legal conclusions. |
| S1–S9 | Targeted current observations plus red-first acceptance. Google/manual viewing alone is not permission; no mandatory Places or extension substitution. |
| Extra Markdown inventories | One linked execution-readiness.json avoids report proliferation after cleanup. Finish its incomplete inventories before declaring wave0 done. |
| Full gate green | Applicable actual runtime/acceptance gates and hosted CI must be evidenced. Artifact validation or fixture totals cannot substitute. |

Implementation handoff: read this plan, execution-readiness.json and current AGENTS.md. Execute W0-01, then W0-02. Map every proposed capability and collector first; preserve working code/tests and measure the baseline. Repair confirmed collector issues with meaningful controlled regressions, restrictive source defaults and shared fetch provenance. Prove the agreed standalone research-to-delivery path in order. Keep all new workflow drafts disabled until implemented and independently accepted. Record commit, command/exit, evidence level, actual outcomes and blockers. Never say “ready to serve” solely because this planning kit validates.

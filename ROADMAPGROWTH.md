# Growth OS, Alma Chaab and VoiceOps: audit and implementation roadmap

Prepared for Manvydas Buragas · 18 October 2026

## 1. Decision

Make Growth OS reliable enough to research Alma Chaab before expanding the platform. Use Alma Chaab as the first verified hospitality implementation, then extract a configurable client foundation. Keep VoiceOps as a separate interaction service until its real provider contracts and production authentication are repaired.

The three projects contain substantial reusable work. They do not yet constitute a verified, integrated business operating system. In particular, a successful build, a fixture score, and a processed simulated call prove different things.

Recommended order:

1. Repair Growth OS database/release blockers and business-location identity.
2. Certify all three scan journeys with real Chrome and controlled failure cases.
3. Run a source-grounded Alma Chaab research baseline.
4. Resolve the restaurant's business rules and launch-blocking defects.
5. Connect one customer journey to the restaurant's authoritative records.
6. Extract reusable configuration and hospitality modules from that verified journey.
7. Pilot missed-call/recording capture; build a live conversational receptionist as an additional capability.

This is an audit and proposed implementation plan. The uploaded archives have not been replaced, and no client website was published. Diagnostic requests and data changes were limited to isolated local test databases. No paid research/model request, live phone call, customer message, or production database migration was performed.

## 2. What was inspected and tested

All four supplied attachments were read or unpacked: the Growth OS unified archive, Alma Chaab v1.9.3, VoiceOps, and the $10,000 execution playbook. Review covered current architecture documents, application entry points, API routing, provider execution paths, identity/deduplication, persistence, authentication, restaurant operations, voice ingestion, test tooling and deployment configuration. The audit did not manually execute every screen or inspect every dependency's source.

| Project | Verified here | Important limit |
| --- | --- | --- |
| Growth OS | Dependency install; typecheck; lint; production build; 32/32 platform suites; final post-build Node runner: **910 passed, 34 failed, 944 reported tests** | The complete release gate is not green. Live Chrome Maps DOM capture, paid APIs, production D1 and deployed scheduled jobs remain unverified. |
| Growth OS scan services | Actual website-intake services saved a completed scan, evidence hash and **184 claims** using a fixture website and transactional D1 shim; unavailable source produced no substitute scan; local HTTP discovery/validation endpoints responded as expected | This is application-service integration evidence with controlled HTTP, not live Alma research or Cloudflare production certification. |
| Alma Chaab | Frozen-lock dependency install; Prisma generation; typecheck; lint with one warning; production build; **48/48 existing HTTP security checks** | Additional probes found invalid booking acceptance, concurrent order-number collisions and insufficient stock-quantity enforcement. Real payments, email, push and owner-device operation are not certified. |
| VoiceOps | Frozen-lock install; typecheck; lint; **32/32 tests**; **15/15 HTTP smoke checks**; 5/5 permanent evaluation regressions; zero parity verdict differences; PII log scan; production build | HTTP required explicit loopback hostname in this sandbox. Build required system TLS certificates for Google Fonts. No live ASR/telephony/delivery certification. |

VoiceOps' sampled evaluation reported 96.3% accuracy over 16 graded cases in heuristic extraction mode. That is not a measure of real callers, live Lithuanian speech recognition, autonomous booking accuracy or overall business success.

Growth OS' final failed-test inventory:

| File | Failed reported tests | Interpretation |
| --- | ---: | --- |
| `tests/d1-0056-0060-rewrite.test.mjs` | 10 | Real migration incompatibility blocks the chain. |
| `tests/d1-migration-chain.test.mjs` | 5 | Includes database configuration and migration-chain failures. |
| `tests/d1-runtime-bootstrap.test.mjs` | 3 | Includes missing external pre-refactor fixtures and harness assumptions; do not infer three production defects. |
| `tests/d1-upgrade-transition.test.mjs` | 2 | Upgrade certification is blocked. |
| `tests/manifest-least-privilege-sec001.test.mjs` | 3 | Current manifest contradicts the optional-host-permission contract. |
| `tests/mobile-sales-delivery-v049.test.mjs` | 1 | Compatibility-flag assertion disagrees with current runtime configuration; investigate the test contract rather than removing a working flag blindly. |
| `tests/release-archive-normal-command.test.mjs` | 7 | Stale/missing commands and packaged archive prerequisites. |
| `tests/release-manifest-git-coverage.test.mjs` | 3 | ZIP lacks Git history, and release freezing needs reconciliation. Distinguish repository-context prerequisites from runtime behavior. |

An earlier dependency-free attempt and a pre-build test run are retained only as diagnostics. The authoritative broad result above is the final installed, post-build run. Tests that discover a wrapper and its underlying suite can report both; 944 is the runner's count, not 944 independent business scenarios.

## 3. Growth OS: what the three scans actually do

The three entry points are **market/Maps discovery**, **one-business lookup and research**, and **website-only audit**. They are not three depths of the same crawler.

| Entry point | Current path | What it establishes | Current status |
| --- | --- | --- | --- |
| Market / Google Maps | `/api/discovery/maps` prepares a Maps handoff; Scout captures visible listings; candidates enter the approval queue; approved businesses are researched | Observed discovery candidates in a defined search context | Server deliberately returns an empty candidate list and `setup-required`; Chrome extension is essential. Identity and retry defects need repair. |
| One business | Advanced workspace → `/api/discovery/business` → Scout name/Maps/source lookup → identity review → first analysis, optionally local market | Which exact business/location is being researched | Lookup preparation is verified locally. Real browser selection, registry matching, pause/resume and full job completion still need certification. |
| Website only | `/api/scan/intake` with `mode: "website"` → create/reuse business → actual research services → atomic scan completion | Bounded public website evidence and available provider observations | Controlled service integration and private-address rejection verified. Live target, rendering coverage, redirects and source outages still need the workbook tests. |

The newer `/app` commercial workspace exposes two scan modes: market and website. The full `/app/advanced` workspace preserves the three-entry workflow. Make this explicit in navigation; an operator should not need to discover the third mode accidentally.

`runScanIntake` intentionally rejects `maps` and `business` modes when called as a server-only scan. A 200 response from Maps discovery is not evidence that Google listings were collected. The browser bridge must be installed, reachable and healthy.

The shipped extension ID derived from the manifest key matches the ID hard-coded in the web UI. However, `product.config.json` has an empty hosted origin and the manifest accepts external messages only from localhost. This is a configuration requirement for a hosted installation: configure the actual HTTPS app origin, regenerate/sync the extension artifact as appropriate, reload it, and verify the handshake.

### Scan evidence and scope

The built-in website collector reads up to five HTML pages and checks up to twelve additional links. That is a useful initial audit, not a complete crawl of an arbitrarily large website. Client-rendered widgets, actual form delivery, mobile usability, payment completion, accessibility interactions and kitchen notifications require browser or device tests.

Record three independent results for every scan: execution state, evidence coverage and business identity confidence. A complete bounded scan may have low coverage. An unavailable source is not proof that a business lacks the corresponding feature.

For website presence, use states such as `observed-working`, `observed-unreachable`, `not-listed-on-observed-profile`, `unknown` and `not-checked`. A missing Maps website button alone must not become a global claim that the business has no website.

## 4. Growth OS repair backlog

P0 means blocks the relevant deployment or foundational certification. P1 means repair before selling the affected capability. P2 means planned hardening/productization.

| ID | Priority | Finding and evidence | Required change and acceptance |
| --- | --- | --- | --- |
| G01 | P0 | Fresh SQLite migration diagnostic: **63 files executed, 2 failed, 65 total**. `0056_rc36_operational_intelligence.sql` contains `now()` and PL/pgSQL trigger code. `0060_rc40_workspaces_artifacts.sql` contains `CREATE OR REPLACE VIEW`, `jsonb_each` and lateral PostgreSQL syntax. | Establish one authoritative D1 chain, implement equivalent SQLite expressions/triggers/views, and wire `migrations_dir` in deployment configuration. Fresh install and upgrade must pass without skipping files. The 63-file diagnostic continued after failures to identify them; it is not an acceptable migration procedure. |
| G02 | P1 | `validate:release` targets an old RC30 archive; `validate:release:scout` is absent; release-pair tests need current artifacts. Bootstrap fixtures are referenced outside the extracted repository. | Derive all release names from current product configuration; generate the pair and shared fingerprint; package required fixtures or obtain them from the canonical repo. Preserve meaningful Git checks and run them in a real checkout. |
| G03 | P1 | Actual `createBusiness` probe merged two different cities/branches sharing one website. Commercial capture deduplicates by lowercase name. | Separate company and location identities. Prefer source-specific stable identifiers plus independently verified location context. Shared domain or brand name alone must not merge locations. Add same-name/same-city branch cases to the schema and tests. |
| G04 | P1 | Two identical candidates in one submitted batch triggered a unique-constraint error after one record had already been saved. The initial `existingRows` list is not updated after inserts. | Normalize/deduplicate the batch, implement deliberate upsert/transaction semantics and return per-item acknowledgements. Retrying the same batch must converge. |
| G05 | P1 | Commercial capture adds names to `pushedKeys` before the queue POST succeeds; polling can swallow failed queue writes. Mapping drops Maps URL/place ID/rating metadata from captured results. | Mark an item acknowledged only after persistence succeeds; retain source identifiers, observed fields, observation time and source URL; show failed/unacknowledged items and allow retry. |
| G06 | P1 | `manifest.json` still grants `http://*/*` and `https://*/*` at installation, while code/tests expect optional host grants. | Reconcile the manifest with the existing least-privilege design and just-in-time permission requests. Test denied, granted and revoked permissions without inventing scan success. |
| G07 | P1 | Three scans are split across two UI surfaces, and hosted extension messaging is not configured in the supplied archive. | Add one scan landing page with three clear choices and preflight status: app, extension, origin, persistence, sources and required access. A configuration failure must identify the missing component. |
| G08 | P2 | A controlled robots timeout is stored as unavailable but also contributes to a “missing robots.txt” penalty and lowers the score. | Distinguish fetch failure, explicit 404, blocking policy and observed valid response in findings and scoring. Unknown must remain unknown. |
| G09 | P1 for public service | URL/redirect checks exist, but current architecture docs acknowledge unresolved DNS-resolution/rebinding protection. | Complete resolved-address and redirect validation, bounded reads/timeouts and public-crawl abuse controls before exposing arbitrary URL scanning to untrusted customers. |
| G10 | P1 for paid/tenant service | DataForSEO execution exists in the server orchestration. Research credentials are resolved from server environment; Semrush's shipped adapter is a planning stub, not a live connector. | Certify one paid provider first with small budgets, task/result receipts and explicit coverage. Treat Semrush/Ahrefs/BrightLocal capabilities as unavailable until their actual execution/import contract is verified. Do not expose a server key as per-tenant BYOK. |
| G11 | P2 | New kernel persistence is partly snapshot-backed; canonical docs call production convergence partial. Large background, sidepanel and app files remain. | Prove deployed persistence/restart/recovery first. Extract small modules behind existing contracts. Keep root runtime canonical and `scout/extension` as a generated mirror; do not create another parallel platform or rewrite the whole product. |

For G01, inspect actual deployed migration history before choosing a repair. Do not silently rewrite already-applied production migration records. Empty local databases, existing D1 databases and legacy PostgreSQL/Supabase storage need explicit transition plans and backups.

## 5. A research system that adds value

Use public/first-party evidence for the baseline and paid datasets for questions the baseline cannot answer economically. Do not buy overlapping providers merely to fill a connections screen.

| Research question | Preferred initial evidence | Optional enrichment | Interpretation |
| --- | --- | --- | --- |
| What is the business and where does it operate? | Owner-confirmed profile, permitted public sources, exact listing/location identity | Licensed registry or business-data source | Brand, legal entity, location and contact ownership are different fields. |
| Does the business have a working website? | Observed URL plus fetch/render result and owner confirmation | Provider listing fields as additional observations | Missing source field is not global absence. |
| Who competes locally? | Bounded Maps and localized search observations, service/category matching, real websites | DataForSEO SERP datasets | Separate direct competitors, indirect alternatives, directories and unrelated same-name firms. |
| Which keywords deserve pages? | Offering, customer questions, current pages, existing Search Console queries | Keyword volume, difficulty, SERP and competitor portfolio data | Demand metrics are provider estimates with location/language/date scope. A keyword list is not a content strategy. |
| What links point to competing sites? | Actual observed link pages where found | One backlink index | Crawling the client's own site cannot reconstruct the web's full inbound-link graph. |
| Is the website generating business? | Its actual booking/order records, CRM/POS and agreed event definitions | GA4 and Search Console for acquisition context | A click, impression or sent message is not a booking or sale. |
| What should be built next? | Broken journey, lost demand, capacity, contribution margin and integration access | AI-assisted synthesis grounded in the evidence ledger | AI proposes the plan; business rules, source records and acceptance tests determine correctness. |

DataForSEO documents a separately maintained backlink index and datasets for historical/search-demand research. Semrush also exposes keyword and backlink datasets. These provide indexed/historical coverage and structured retrieval beyond a few visible Google or Bing searches. They can still have incomplete local coverage and estimates; the useful distinction is the dataset and collection method, not “paid means true.” See sources S3–S5.

Recommended initial stack for this codebase: existing Scout/public collector + owner facts; GSC/GA4/GBP when the client grants access; PageSpeed/CrUX where available; DataForSEO only for a specifically missing research question. Keep Semrush optional until a client already has useful access or a measured need justifies another connector.

Use a bounded research mission for Alma: one confirmed location; agreed service categories; a small manually checked set of direct competitors; an initial keyword cluster; current-page inventory; source-linked findings; a prioritized 30/60/90-day backlog. Record queries, geography, language, timestamps, result depth, missing sources and stop reasons. Never describe the observed sample as “all competitors in the area.”

### Acquisition and storage design

The current Google Maps end-user terms restrict bulk downloading, and Places API policies impose storage/attribution restrictions with specific exceptions such as place IDs. EEA-specific terms also matter for a Lithuanian billing address. Therefore, browser visibility or paying a reseller is not sufficient evidence that every field can be stored/exported indefinitely. Select an acquisition model with the needed permitted use and maintain source-specific retention/display/export rules. Verify provider rights for the actual proposed use. See S1–S2.

Store a provenance envelope alongside usable facts: source/provider, external ID, observed URL, query context, observed time, permitted purpose, retention/redistribution policy, confidence and evidence references. Keep owner-supplied facts independently sourced rather than labelling them as copied Maps data.

## 6. Alma Chaab: existing capability inventory

The delivered database contains 37 active menu items in eight categories, ten published articles and one location, with zero orders and zero users in that supplied snapshot. This establishes seeded content, not a business performance baseline.

| Capability | Existing source | Reuse decision |
| --- | --- | --- |
| Site content/theme/media CMS | `settings.ts`, admin content/theme/media tabs | Reuse after separating installation identity, brand and configuration. |
| Articles and SEO metadata | Article model, article pages, sitemap, robots, schema helpers | Reuse common publishing mechanics; configure business type, location and facts. |
| Pickup checkout and restaurant reservations | Orders API, `checkout.ts`, checkout UI | Repair rules/concurrency; retain as hospitality workflows. |
| Kitchen board and customer tracking | `/virtuve`, SSE feeds, `/sekti` | Retain hospitality vertical; reusable event-delivery mechanism underneath. |
| Stripe/PayPal and paid-order fulfillment | Gateway routes, `payments.ts`, `fulfill.ts` | Reuse through a payment module after sandbox tests, concurrent callback tests and operational procedures. |
| Customer accounts/social login | Customer session helpers, NextAuth/provider bridges | Reuse with installation/tenant boundaries and provider configuration. |
| Web push and email | Push subscriptions, mail templates, SMTP/vault | Reuse channels; certify real devices/mailbox and add durable delivery where needed. |
| Multi-location pricing/menu hooks | Location model and pricing resolver | Reuse as restaurant location concepts; do not mistake this for cross-business tenancy. |
| Loyalty and retention CRM | Loyalty ledger, rewards, win-back code | Reuse B2C module after consent, suppression, frequency and repeat-send controls. |
| Secret encryption and authentication controls | Vault, session rotation, cookie/access/rate-limit helpers | Preserve controls; verify installation-specific keys and secure account ownership. |

The source is much more than a marketing website. Rebuilding these components would discard useful work. The unresolved distinction is between “implemented backend” and “approved, configured, operational workflow.”

### Alma launch blockers and owner decisions

| ID | Finding | Required action |
| --- | --- | --- |
| A01 | Real local production HTTP request with `resDate: 2026-99-99` and `resTime: 99:99` returned 200 and created a reservation record. Public and paid-checkout validation largely checks string shape. | Validate actual dates/times, business timezone, future bounds, opening/closure rules, lead time and party/capacity rules on the server. Keep requested and confirmed reservations distinct. |
| A02 | Twelve concurrent calls to the actual order-number function returned only two unique numbers. | Use an atomic counter/identifier strategy and request idempotency. Race tests must prove unique accepted orders and controlled retries, not a uniqueness error surfaced as a customer failure. |
| A03 | With stock count set to one, the actual cart-pricing function accepted quantity two. No stock-decrement path was found in the reviewed source. | Either implement transactional reservation/decrement/release semantics or explicitly operate manual sold-out controls and disable the claim of quantity-managed inventory. |
| A04 | Win-back email eligibility uses account email without a visible email marketing consent/suppression model or per-recipient campaign deduplication. Push subscription presence is a separate signal. | Keep campaigns disabled until eligibility, opt-out, frequency, quiet hours, stop conditions and delivery/audit records are implemented and approved. SMTP enabled is not consent. |
| A05 | Shipped SMTP is disabled/unconfigured; Stripe/PayPal secrets are empty; no push subscriptions exist. | Configure client-owned accounts, test sandbox payments and real notifications, and verify the owner's actual kitchen/phone devices. |
| A06 | Payment fulfillment checks paid state before updating it; notification side effects are not all backed by a durable outbox. | Add meaningful concurrent webhook/return tests and one authoritative fulfillment transition. Verify amount/currency and postconditions, duplicate receipts, retries, refund/cancellation handling and recovery. This is a code-review risk, not a reproduced duplicate charge. |
| A07 | Manual rating 4.4 / 161 reviews, hours, articles and restaurant claims are shipped content, not newly verified business facts. Tax is configured as zero; current total calculation adds configured tax to item subtotal. | Owner confirms actual facts and pricing model. Agree gross/net display and fees; do not turn on a tax percentage without reconciling menu, checkout and receipts. Review all published seeded articles and claims. |
| A08 | Global settings and many hard-coded restaurant/domain/location/template values remain; the schema has no cross-business tenant boundary. Some packaging scripts hard-code an old development path. | Start with separate installations/databases per client while extracting configuration. Repair packaging portability. Do not host unrelated clients in this schema merely by changing a brand name. |

The security suite's 48 passing checks are useful evidence for the threats it tests. They do not override A01–A08. Production launch also needs backup/restore, persistent uploads, domain/HTTPS configuration, owner access, monitoring and a tested rollback.

## 7. VoiceOps: retain the pipeline, redefine the first milestone

Existing strengths: multi-tenant application context; interaction/artifact/transcript models; deterministic Lithuanian extraction and validation; approved business truth; human-review tasks; audit chain; regression/evaluation tooling; role-aware UI; notification posture controls; provider-routing interfaces; runbooks.

The implementation primarily ingests audio/SMS, extracts a request and sends it to review. The inbound `CALL_INITIATED` branch records a lifecycle marker. It does not implement the continuous answer/listen/speak/interrupt/transfer loop needed by a live receptionist.

| ID | Finding | Next action |
| --- | --- | --- |
| V01 | Demo authentication trusts client identity headers by default. Production session mode falls back to a built-in secret when none is configured; an actual module probe accepted a token using that default. No complete login/IdP flow is present. | Fail startup in production if demo mode or a missing/weak secret is selected; add supported login/session issuance and test roles/tenant boundaries through it. |
| V02 | Actual adapter probe ignored a recording event's `recording_urls`, produced no audio and recovered no destination. Nested inbound SMS sender/recipient shapes were not normalized. | Implement the current provider contract, correlate call/session IDs to the initiated call/location, fetch recording bytes through a bounded trusted adapter, and validate real signed payload fixtures. The provider's own SDK documents recording URL fields; see S6. |
| V03 | No complete real-time media/turn-taking/TTS/transfer path was found. | Decide whether phase one is asynchronous missed-call capture or a live answering service. Treat live conversation as a separately implemented/tested adapter, not a renamed upload pipeline. |
| V04 | Default ASR route starts with a transcript-replay simulator that does not consume real audio. Existing vendor bake-off numbers include synthetic audio and poor/unavailable runs. | Select real audio-capable routes using representative consented Lithuanian recordings. Measure names, phone numbers, dates, times, menu items, interruptions, noise, latency and cost. Never promote simulator accuracy to live capability. |
| V05 | Legacy `pipeline/outbox.ts` uses simulated providers and restaurant-specific text. `business/automation.ts` has actual SMTP/Telnyx sending paths plus simulated fallback receipts. | Converge delivery around one documented contract; label simulated, queued, provider-accepted and delivered states separately. A simulated receipt must never appear as confirmed customer delivery. |
| V06 | No verified bridge exists from an approved voice task to Alma's actual order/reservation source. Demo tenant/phone/truth configuration names another restaurant. | Build an authenticated, idempotent hospitality adapter and explicit ID mapping. Until the authoritative restaurant record exists, tell staff/customer that a request was captured, not that a table/order was confirmed. |
| V07 | SQLite/application-enforced isolation, process-local rate limiting and bundled demo data remain. | Keep a single-business pilot bounded. Before shared multi-tenant production, complete the documented storage/isolation transition, durable processing, retention, backups and secret management. Sanitize starter data. |

Recommended first VoiceOps milestone: **a missed call/recording becomes a correctly routed, reviewed callback or reservation request, with no lost interaction**. Certify that before autonomous confirmation. If the owner needs live answering immediately, implement and evaluate a real-time channel adapter explicitly; the current project should remain the task/validation/audit backbone.

## 8. Reusable “bones” architecture

Preserve domain ownership instead of merging all three databases and apps into one large code file.

| Layer | Owns | First implementation boundary |
| --- | --- | --- |
| Business registry/configuration | Business/location IDs, brand, timezone, approved facts, enabled modules and provider bindings | Map existing Growth workspace/business IDs to the client's installation and Voice tenant. Credentials remain server-side references. |
| Growth OS | Acquisition, source observations, evidence, opportunities, recommendations, plans, verification and outcome reporting | Existing canonical research/evidence/action framework. Avoid a second AI agent framework. |
| Business operations | Actual reservations, orders, prices, availability, fulfillment and payment state | Alma hospitality backend initially; external POS/booking source when the client already has one. |
| Interaction service | Voice/chat/SMS interactions, extracted requests, review and handoff | VoiceOps with approved business facts and explicit action permissions. |
| Integration/event boundary | Signed events, idempotency, retries, receipts, health and dead-letter handling | A small shared connector/event contract; retain existing outbox/workflow machinery where suitable. |
| Client dashboard | Work queue, integration condition and source-backed KPIs | Client-specific projections over real records; internal agency prospecting stays separate. |

Example event path: a customer submits a reservation request; the restaurant saves it and emits a stable event; staff review it; the restaurant confirms it; the notification adapter sends an approved message; Growth OS receives a source-linked outcome. VoiceOps may supply the initial request but cannot invent the restaurant's confirmation.

Every event should carry an event ID/version, business and location mapping, source system/record ID, event type, event/receive timestamps, correlation ID, idempotency key and appropriate payload reference. Authenticate sources and derive tenant scope server-side. Restrict each connector's read/write capabilities and verify postconditions.

### Extraction sequence

1. Freeze a verified restaurant reference and keep its regression journeys.
2. Replace hard-coded identity/content with a validated installation profile.
3. Extract infrastructure mechanisms: settings, secret references, uploads, authentication, event delivery, notification channels and operational health.
4. Keep menu, kitchen, food preparation, table capacity and loyalty as hospitality modules.
5. Add explicit interfaces for business records, knowledge snapshots, customer request creation, status reads and verified outcome events.
6. Instantiate a second **synthetic** business configuration. Prove no Alma/Sodytė branding, contacts, facts, identifiers or customer data leak into it.
7. Only then generalize for a second real vertical with its own entities and rules.

Initial deployments can use separate client installations/databases and a shared source/template. Central tenancy, shared auth and fleet upgrades are a later productization decision. Cloudflare is a reasonable existing home for Growth OS' Worker/D1 design; Alma/Voice currently target Node/Bun with SQLite and filesystem uploads. They need persistent Node/container hosting or a deliberate storage/runtime port. Node compatibility does not automatically make their current architecture Workers-native. See S7.

## 9. First Alma Chaab delivery slice

Assumption pending owner confirmation: optimize reservation/enquiry handling first; retain ordering as an existing feature that must not regress. If pickup revenue is the owner's actual bottleneck, switch the primary journey before implementation.

Suggested bounded scope:

- One restaurant location and an agreed set of website pages.
- One measurable outcome: completed, source-confirmed reservations; or qualified reservation requests if capacity confirmation is manual.
- Two source integrations: restaurant operational records and GA4. GSC/GBP research access can be separately scoped; name each system explicitly rather than disguising additional integrations as endpoints.
- One AI channel, initially the channel that passes acceptance. Website chat may be a smaller delivery task; missed-call capture can be the voice phase-one alternative. Do not include both automatically.
- Workflow one: request → authoritative record → assigned staff queue → permitted acknowledgement.
- Workflow two: unhandled request/missed call → owned callback task → staff response → stop on response/closure/opt-out. Start with staff follow-up where message permissions are not established.
- Three to five KPIs: captured valid requests, time to staff response, unresolved requests, confirmed reservations and any directly measured saved handling time.

Customer communication must distinguish request received, pending review, accepted/confirmed, cancelled and failed. The interface, emails, voice prompts and dashboard must use the same definitions.

## 10. Turn the $10,000 playbook into a sellable package

Keep the original playbook's core safeguards: audit first, client-owned accounts, defined source of truth, human handoff, two named workflows, explicit acceptance and limited support. Its scope discipline is stronger than adding more features.

Improve it in five ways:

1. Add a **platform readiness gate** before assigning a client delivery date. Repairing the general scanner or inventing a live voice transport is internal product development, not unlimited work hidden in one client package.
2. Name a primary business outcome, vertical, location, supported intents, exact integrations, channel and pages in the proposal.
3. Include capability states: verified locally, configured, verified live, or unavailable. Remove unverified modules from the committed launch scope.
4. Add a cost/usage allowance and operational ownership sheet: research requests, AI calls, call minutes, messages, hosting, monitoring, backups and maintenance.
5. Define the training/support hour cap and provider-outage response. A $500 line must not imply unlimited 24-hour support or new features.

The existing allocation remains a workable **proposal structure**, not a validated market price:

| Line | Allocation |
| --- | ---: |
| Discovery, process map and baseline | $1,000 |
| Website/conversion journey | $2,000 |
| Dashboard and up to two named integrations | $2,000 |
| One tested AI assistance channel | $2,000 |
| Two bounded business workflows | $1,500 |
| Measurement and acceptance | $1,000 |
| Training and capped first-month optimization | $500 |
| Total | **$10,000** |

Use larger quotes when the scope actually contains more value and delivery cost: multiple locations, custom POS/ERP integration, migration, additional language/channel, operational guarantees or a live real-time voice system. Price those as separate workstreams with evidence and acceptance, rather than increasing the feature count without limits.

Track unit economics from the first implementation. Illustrative arithmetic only: at an internal labor cost of $50/hour and $500 direct provider/setup costs, an 80-hour delivery leaves $5,500 before overhead/tax; 140 hours leaves $2,500; 200 hours loses $500. These are planning assumptions, not market rates. Reuse matters because it reduces repeated delivery work after the foundation is tested.

The value case should use owner-supplied inputs: incremental completed transactions × contribution margin, plus saved staff hours × loaded cost, minus ongoing costs. Separate observed change from causal claims. Small restaurants may need phased work if a full package cannot earn back its cost; the same platform can serve higher-value businesses without forcing every module into every sale.

## 11. Ordered execution board

| Task | Dependency | Reviewable output / exit gate |
| --- | --- | --- |
| T01: establish canonical source and repair D1/release checks | Audit complete | Fresh/upgrade chain, source fixtures, current release commands and documented remaining Git-context requirements. |
| T02: preflight app/extension/host permissions | T01 for persistence; can prepare configuration independently | All three scan choices lead to explicit readiness status; disconnect/denial tests pass. |
| T03: fix company/location identity and candidate persistence | T01 | Same brand/domain across branches remains separate; repeat batch and retry converge; source fields preserved. |
| T04: complete the three-scan workbook | T02–T03 | Real Chrome evidence for all three journeys, pause/resume/restart and failed sources; exported dossier survives reopen. |
| T05: research Alma Chaab | Confirmed identity/source URLs; T04 | Source-linked baseline, competitor set, keyword clusters, website/operations gaps and prioritized actions. No invented volumes or performance. |
| T06: resolve restaurant owner questions | Can run alongside T01–T05 | Approved hours, pricing, capacities, fulfillment policy, channels, devices, source ownership and scope. |
| T07: repair Alma booking/concurrency and selected stock/CRM behavior | T06 where rules matter | Invalid requests rejected; normal journey retained; concurrent requests and duplicate callbacks controlled. |
| T08: configure and stage the restaurant | T07; credentials and content approved | Sandbox payment/notification tests, persistent storage, restore/rollback, owner mobile/kitchen UAT. Publication remains an explicit later launch decision. |
| T09: connect the two workflows and measurement | T08 | Genuine trigger → source record → staff/action → verified outcome, with duplicate/outage/handoff tests. |
| T10: extract profile/shared contracts/hospitality pack | A working T09 slice | Second synthetic business passes branding, data-isolation and behavior checks without hand-editing business names across files. |
| T11: Voice auth and provider-contract repair | Independent until restaurant bridge | Real supported auth, correct provider payloads, no simulation presented as real delivery. |
| T12: missed-call pilot, then live receptionist decision | T11 + approved facts + restaurant adapter | Representative call evidence and reliable human recovery. Real-time answering is scoped separately if selected. |
| T13: commercial handover | Relevant launch gates | Accepted package, staff training, documented ownership/support and first-month outcome review. |

Your playbook's 4–6-week client schedule is suitable only once the committed modules are supported and access/owner decisions are available. It must not be treated as an estimate for repairing all three platforms and building a new live receptionist. Schedule each internal workstream after its acceptance scope is sized.

## 12. Release gates and next decisions

**Growth OS is ready for your internal Alma research when:** the authoritative database path works; all three scan journeys have real Chrome evidence; identity and retry defects are fixed; source failures preserve unknowns; paid calls are optional/bounded; and exports/reopen/resume preserve the exact business and evidence.

**Alma is ready for publication when:** owner facts/rules are approved; impossible/late/out-of-hours requests are handled correctly; concurrent order creation is reliable; selected payment/notification/device paths are verified; credentials/storage/restore/rollback work; and the owner completes the agreed journey.

**Voice is ready for a live pilot when:** production auth rejects unsafe defaults; real payload/audio ingestion works; actual audio-capable ASR is evaluated; routing/handoff/manual recovery work; delivery modes are honest; and only the authoritative restaurant source can confirm a transaction.

The highest-leverage owner inputs now are the exact Alma listing/URL identity, the single primary customer journey, and whether the first voice release should capture missed calls or answer conversationally. The separate questionnaire covers the remaining publication decisions. Credentials should be configured privately in the deployment, not pasted into an audit report or client chat.

## Sources and code evidence

External documentation was checked on 18 October 2026. These support provider/runtime design, not a claim that those providers were used live in this audit.

- S1: [Google Maps end-user additional terms](https://www.google.com/help/terms_maps/).
- S2: [Places API policies, attribution and storage exceptions](https://developers.google.com/maps/documentation/places/web-service/policies).
- S3: [DataForSEO Backlinks API overview](https://docs.dataforseo.com/v3/backlinks/overview/).
- S4: [DataForSEO Google Labs overview](https://docs.dataforseo.com/v3/dataforseo_labs/google/overview/).
- S5: [Semrush SEO API overview](https://developer.semrush.com/api/v4/seo/overview/).
- S6: [Telnyx official Go SDK webhook definitions](https://github.com/team-telnyx/telnyx-go/blob/main/webhook.go).
- S7: [Cloudflare Workers Node.js compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/).

Primary source-code anchors: Growth `docs/current/CANONICAL-STATE.md`, `lib/providers.ts`, `lib/product-data.ts`, `lib/provider-orchestration.ts`, `lib/research-provider-credentials.ts`, `lib/runtime.ts`, `app/commercial-workspace.tsx`, `app/growth-os-app.tsx`, `manifest.json`, `wrangler.example.jsonc`, migrations 0056/0060 and failed test files above; Alma `prisma/schema.prisma`, `src/app/api/orders/route.ts`, `src/lib/checkout.ts`, `orders.ts`, `fulfill.ts`, `crm.ts`, `settings.ts`, `schema.ts`, deployment/packaging scripts; Voice `src/lib/auth.ts`, `ctx.ts`, telephony adapters/gateway, `src/config/providers.json`, `src/lib/pipeline/outbox.ts`, `src/lib/business/automation.ts` and the provider/pilot documentation.

The companion audit bundle contains the scan workbook, owner questionnaire, proposed configuration example, input hashes, machine-readable results, diagnostic probes and selected verification logs. It excludes databases, audio uploads, environment files, generated app builds and client credentials.

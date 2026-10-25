# Growth OS — Website Intelligence Engine implementation roadmap

25 October 2026. Applies the uploaded Website Intelligence Engine blueprint to the existing rc40.5 source and rc40.6 client-plan changes. This is an execution roadmap, not a claim that every layer is complete or production-certified.

The next product milestone is a reliable chain from one confirmed business to one reviewed scope, a staging website, a verified launch and dated outcome reporting. Preserve the existing Worker/D1 platform and reusable Node/PHP client kits. Introducing PostgreSQL or another application framework before a demonstrated workload need would add migration risk without resolving the current flow gaps.

## Contracts between the seven modules

| Module | Existing foundation | Next implementation | Acceptance evidence |
| --- | --- | --- | --- |
| Discovery and business profile | Standalone collector, identity confirmation, research target, dated evidence, link classification; rc40.6 social presence | Owner intake, explicit conflict resolution, stale-fact reminders, a normalized profile of hours/services/areas/offerings; agency list filters for observed website/social presence | A new business in a second city cannot inherit the first client's facts or keywords. Unobserved values remain unknown. Every promoted fact has a source or owner confirmation. |
| Website generation | Versioned client selections, module dependencies, Node/PHP backbone, existing staging generation and pinned kits | A typed approved manifest linking design slots, pages, factual claims, selected modules, provider inputs, prices and release gates. Only then add more templates. | The same approved manifest regenerates reproducibly; unsupported PHP/Node capabilities block release. No placeholder identity, Alma content or secret appears in a new client's output. |
| SEO and GEO | City-scoped searches, keyword ideas, page plan, technical checks, optional provider connections | Locale-aware synonym/inflection review, intent clusters, explicit source/country/language/date for metrics, first-party query mapping, cannibalization checks | Ideas and measurements have distinct UI states. Changing city changes query scope. A missing provider cannot create fake volume, rank or zero demand. |
| Content | Evidence-backed planning, AI suggestions, saved drafts and action boundaries | Claim ledger, approved briefs, page ownership, editor review, content-difference checks, duplication/quality gates and spend limits | Every business-specific claim traces to approved facts; unsupported superlatives are rejected; no bulk publishing before review. |
| QA and security | Tenant boundaries, authenticated operations, source-policy checks, test suites, pinned kits, recovery work | Windows release runner; provider contract tests; accessibility, performance and content gates; secret scanning; dependency remediation; restore/rollback and sustained-load tests | A release has reproducible evidence for auth, isolation, consent, payment failures, restore and rollback. Fixture success cannot mark a live service verified. |
| Analytics and outcomes | Dated monitoring, opportunity/action boundaries, owner-authorized measurement integrations | A per-client event contract, conversion QA, baseline snapshots, experiment/holdout notes and simple owner reports | Report observed changes separately from attribution. Show measurement windows and missing coverage. Never present estimated revenue as earned revenue. |
| Workflow and automation | Durable research jobs, revisioned plans, agency orders/proposals, audit events; rc40.6 client requests | Explicit service-to-module bindings, attended agency queue, alert outbox, staffing/SLA settings, quote approval, billing and client status timeline | A confirmed request has one receipt and immutable scope. An alert failure is retryable without duplicating the order. A final approval binds to the exact release being deployed. |

## Next sequence

### 1. Finish the commercial scope contract

Add explicit `includedModules`, page allowances, deliverable acceptance rules and exclusions to each service. Preserve catalog revisions. A bundle can then update the technical plan and price together. Custom work stays quote-required. Never infer included functionality from a service name.

The current rc40.6 plan preserves technical preferences separately from the priced service deliverables and makes that distinction visible. It records a request in the agency inbox, with a one-hour response target. Next add staffed hours, an accountable owner, acknowledgement, due times and escalation. An email/SMS outbox must store delivery state, bounded retries and uncertain outcomes; a successful database insert is not proof of message delivery.

Done when changing a bundle updates both scope and estimate; price changes require review; an expired or revoked link cannot submit; simultaneous retries produce one request; staff can resolve an overdue request without losing its history.

### 2. Strengthen the evidence and research read model

Unify owner facts, observed public links and licensed measurements behind typed fields with source, timestamp, target business, location/language and confidence basis. Make source conflicts a review action, not a hidden precedence rule. Add presence filters to the agency's cross-business view using scoped, precomputed summaries rather than rebuilding every dossier for every table row.

Group keyword ideas by intent and destination; show why each exists and what evidence would measure it. Expand Lithuanian morphology through reviewed language resources, not guessed city suffixes. Include other locales through explicit locale packs. A public source can suggest a useful idea without supplying exact search volume.

Done when two businesses in two cities produce independent profiles and appropriate plans; source expiry visibly lowers readiness; reconnection reruns only affected stages; exports respect source licensing and remove private operational data.

### 3. Approve once, compile deterministically

Create one versioned `SiteManifest` from approved business facts, commercial scope and technical preferences. Compile this into pages, metadata, schema, navigation, content slots, selected backend adapters and an operator-readable deployment checklist. Retain separate runtime adapters for Node and PHP. Keep Alma Chaab as the single demonstration until this contract is proven with a second controlled business.

Require previews and acceptance of the exact manifest before any customer deployment. AI can propose and revise, but cannot silently broaden scope, authorize credentials, mark tests verified or launch a site. Imported ZIPs require bounded extraction, path checks and quarantine before any executable build step.

Done when unsupported selections fail clearly, rebuilding the same manifest is reproducible, a changed fact invalidates the relevant approval, and generated projects pass static/behavioral checks with no inherited Alma identity or credentials.

### 4. Qualify a real delivery and the operating environment

Run a regular Windows install from the release ZIP; verify the launcher, migrations, consent UI, business confirmation and research-to-client-plan journey. Then run one authorized staging client through the selected Node or PHP runtime, actual provider sandboxes, failed/retried payment callbacks, notification recovery and backup restoration. Preserve test receipts separately from production verification.

Resolve high-priority dependency and runtime findings before widening access. Confirm an explicit support matrix for Windows/Node, PHP host versions, Docker/Render and each provider. Optional-provider outages must produce partial results and useful next steps, not a false 100% scan.

Done when the full journey is reproducible from a clean machine and a failed launch can restore the last approved version and data. Load targets, queue limits and recovery times must be measured before commercial guarantees are advertised.

### 5. Add recurring value after reliable delivery

Make a short owner report that answers: what changed, what evidence supports it, what is blocked, what is the next useful action, and what would it cost? Build scheduled monitoring and retention around those answers. Use consented first-party outcomes to improve prioritization while preserving tenant isolation and the existing aggregate-anonymity boundaries.

Only then introduce additional design templates, self-service subscriptions/token billing, more autonomous execution and broader agency administration. Each requires budget limits, metering reconciliation, cancellation/refund handling, permissions and operational support. No stack or AI model can guarantee perpetual immunity from provider changes.

## SEO/GEO guardrails

Use crawlable pages, useful supported content, accurate structured data, mobile usability and owner-authorized measurement. Google describes no additional technical requirements or special optimization file for its AI search features; eligibility and indexing still do not guarantee inclusion. Generating many low-value pages is not a defensible growth strategy. These points support keeping the engine focused on evidence, useful deliverables and measured outcomes.

Primary references checked during this work:

- https://developers.google.com/search/docs/appearance/ai-features
- https://developers.google.com/search/docs/fundamentals/using-gen-ai-content

## What this release deliberately leaves open

rc40.6 implements the client-plan, selection, export and request connection. It does not certify all earlier audit tasks, automatic live client generation/deployment, a new template marketplace, external alert delivery, a one-hour guarantee, unrestricted public SaaS access, or paid-provider completeness. The existing rc40.5 client runtime recovery work is retained; its remaining live tests and known follow-up items still apply.

# Growth OS — unified module delivery plan

**Version 1.1 · 3 November 2026.** Supersedes the working "Final Module Implementation and Delivery Plan" (1.0, 2 November) and its 61-area [runbook](MODULE-IMPLEMENTATION-RUNBOOK.md) as the *execution order*; both remain the reference for per-area scope, critical proofs and safety rules. The [integration plan v3](integration-plan-v2/Growth-OS-Unified-Integration-Master-Plan.md) still owns research, discovery and connector direction. This is a plan: nothing in it is a live deployment, provider acceptance or client acceptance.

## 1. Goal

A new client goes through one journey: **intake → confirmed identity → authorized research → findings and proposal → client selects modules → server resolves a manifest → a staging package is generated for the chosen runtime → verified → accepted → owner activates**. Every module is selectable alone, works with only declared technical foundations, and adds optional behavior only when a compatible partner module or provider is also selected. Anything unsupported is refused or shown as a scoped limitation, never silently enabled.

## 2. Verified starting point (3 November 2026)

| Fact | Evidence |
| --- | --- |
| `main` is `f8ed4ee`; it already contains former draft PR #5 (`0610455`) plus Node merged-contact privacy and standalone Node intake | `git log` on a complete clone |
| PR #6 (`codex/standalone-catalog-evidence-20261103`, head `ba20d68`) adds standalone catalog and scoped project evidence; open, not merged | `git ls-remote`, branch diff |
| **The four "missing" archives are present.** A complete clone matches all **1,706 / 1,706** `SHA256SUMS.txt` rows, including all 13 client-kit/member-page archives | local hash check, LF checkout |
| Windows checkouts must use `core.autocrlf=false`; CRLF conversion breaks 1,621 recorded hashes | same check before/after |
| Local toolchain: Node 24.22, PHP 8.3.36 (WinGet; `pdo_sqlite` must be loaded explicitly), Python 3 required by kit assembly and PHP helpers | local probe |
| Implemented standalone slices: CRM directory + Node pipeline, Node intake, Node appointments (rebuilt 3 Nov), (PR #6) Node catalog. The lost inventory draft must be rebuilt | project context |
| Found once the archives were present: the PHP member-page export is stale against `f8ed4ee` engine changes, and the `alma-kit-capabilities` regression fails on changed CRM wording | regression run, 3 Nov |

Owner decisions D1 (engine stays in this repo), D2 (finished tests are kept and rerun), D4 (no newsletter before a real provider test), D8 (no hosted multi-business product now) and D9 (local verification instead of paid CI) stand. Engagement ADR-001…015 stand.

## 3. What changes in this plan, and why

The 1.0 plan is correct about *rules* but would deliver ~55 modules one hand-built vertical at a time. The intake slice shows the cost: one module = a store, HTTP helpers, a runtime holder, three routes, two pages, a generator script, a builder branch, a backbone row and a manifest field, then the same again for PHP. At that rate PHP parity and consistency drift are guaranteed. Four structural changes remove most of the repetition without a rewrite:

1. **Module packs.** Each module lives in `client-runtime-adapters/modules/<id>/` with a `module.json` contract (ID, version, standalone outcome, required technical services, optional partner capabilities, per-runtime support, data classes, privacy handlers, routes, pages, permissions, migrations). One generic generator emits all packs into one digest-checked generated source file; one builder loop installs selected packs. Intake and catalog migrate into packs once the pattern is proven by appointments — not before.
2. **A small shared kernel per runtime**, extracted from what intake already does: scoped store base (tenant, `BEGIN IMMEDIATE` transaction, nested-depth guard), command ledger (request key → payload hash → stored outcome; same key + different payload = conflict), optimistic revisions, bounded JSON reader, same-origin check, typed error → HTTP mapping, actor/time validation, privacy export/erase registry. Modules call the kernel; they do not copy it.
3. **Domain primitives shared across modules**, built once and reused:

| Primitive | Invariant it owns | Modules that use it |
| --- | --- | --- |
| Scheduling (resources, availability, holds, reservations, local time) | one resource × time window is held by at most one active booking | appointments, classes, table reservations, staff planning, field service, check-in |
| Ledger (append-only movements + checked balance) | balance = sum of movements; no negative unless policy allows | inventory, loyalty (existing engine), AI/messaging budgets, memberships entitlements |
| Documents (versioned draft → issued immutable snapshot, numbering) | issued snapshot and totals never change; corrections are new documents | quotes, invoices, credit notes, e-sign packets, content program |
| Work queue (items, states, assignment, notes, SLA visibility) | every item has one state and is visible until closed | intake inbox, human handoff, reputation responses, expenses approvals, citations, onboarding checklists |
| Money (integer minor units + currency exponent, exact rounding) | totals reproducible from lines | quotes, invoices, ecommerce, payments, POS, expenses |
| Channel adapter (purpose, eligibility at send time, provider state incl. *uncertain*) | no send without purpose check; uncertain ≠ failed ≠ sent | transactional email, email marketing, SMS, WhatsApp, reminders |

4. **Shared behavioral vectors for every pack.** Each pack ships JSON vectors (commands in, outcomes out, including conflicts and erasure). The Node and PHP stores both replay the same vectors, the way `engagement/vectors/` already works for loyalty. PHP parity becomes "make the vectors pass", and a runtime that does not pass is not advertised.

## 4. Delivery states

Unchanged from 1.0 and tracked per module × version × runtime × client × provider: `planned → source-present → fixture-verified → staging-verified → provider-verified (if applicable) → client-accepted → active`, plus `blocked/unknown` with the actual reason. A pass in one row is never copied to another.

## 5. Waves

Each wave ends in something demonstrable. A wave does not wait for unrelated provider onboarding.

### Wave 0 — reproducible baseline (now)

- Complete clone with LF checkout; full inventory hash check (**done 3 Nov: 1,706/1,706**).
- Pinned local toolchain: `npm ci`, PHP with `pdo_sqlite`/`sqlite3`/`mbstring`/`openssl`/`sodium` loaded via a repository-local ini, Python 3. Record the exact command sequence and results in [validation](VALIDATION.md).
- Run current-stage pairs, `test:regression`, `verify:docs`, `verify:client-kits`; record actual numbers.
- Run the never-executed native PHP merged-contact privacy contract.
- Exit: one repeatable local verification sequence with a receipt; every unrun check named.

### Wave 1 — kernel, resolver and the first new module (appointments)

- Build **standalone appointments on Node** with the scheduling primitive: services, resources, weekly availability in the business time zone, buffers, DST-safe slot generation, booking/cancel/reschedule under `BEGIN IMMEDIATE`, idempotent public booking token, staff view. Two-process race test proves at most one confirmed booking per resource/time. No CRM, payment, calendar or reminder required.
- Wire it into the builder and backbone the same way intake is wired; PHP is refused until its adapter passes the vectors.
- Extract the kernel from intake + appointments (two real users, not a guess) and introduce the pack contract and resolver tests: CRM-only, loyalty-only, intake-only, appointments-only, all, none; unsupported runtime blocks visibly.
- Merge or rebase PR #6 (catalog) into the pack layout once the owner approves it.
- Exit: four independently selectable Node modules (CRM, intake, catalog, appointments) generated from one resolver; acceptance scenario A (existing website + appointments embed) runs in a browser against a generated package.

### Wave 2 — PHP parity for everything in Wave 1

- PHP kernel and pack stores for intake, appointments, catalog and the CRM pipeline; all replay the same vectors on PHP 8.1 and 8.3.
- Native PHP merged-contact privacy passes.
- Exit: the four modules are advertised on both runtimes, or the failing runtime is refused at selection.

### Wave 3 — first client-host drill

- One representative non-production host per runtime: generate, install, migrate, browser journey, backup both SQLite files, restore on a second host, upgrade a copy, roll back.
- Exit: `staging-verified` rows for the Wave 1–2 modules on named hosts. This is the first point at which any module can be offered as more than a source slice.

### Wave 4 — commerce and documents

Inventory (ledger) → ecommerce with manual payment mode → quotes and invoices (documents + money) → payments gateway adapter (one named provider, test mode) → accounting export. Exit: scenario D (catalog + manual invoices) and an integrated quote → invoice → payment path that reconciles exact amounts under duplicate callbacks.

### Wave 5 — channels and queues

Transactional email (one provider, real test mailbox) → human handoff inbox → email marketing activation path per D4 → SMS/WhatsApp only for a named provider and country → retention segments → reputation queue. Exit: purpose-specific eligibility re-checked at send and retry; cost caps enforced; uncertain sends visible.

### Wave 6 — memberships, classes and workforce

Classes and check-in on the scheduling primitive; memberships on the ledger; staff planning, onboarding, field service. Exit: capacity and entitlement invariants hold under concurrent retries and cancellations.

### Wave 7 — research, website and measurement

Preserve the existing discovery/dossier flow; multilingual website, visual-editor acceptance, analytics with provenance, local SEO, citations, content program, keyword research. Exit: one real journey from confirmed identity → approved findings → selected modules → dated measurement, with unknowns shown as unknown.

### Wave 8 — specialist and AI surfaces

Web chat, back-office AI, campaign AI, AI budgets, workflow automation, data sync, voice receptionist, door access, member mobile app, POS device, payroll. Each only for a named provider/device/country, with its own acceptance and human owner. None is a prerequisite for the core product.

## 6. All 61 areas by primitive and wave

| Wave | Areas |
| --- | --- |
| 1 | appointments, online-intake (pack migration), product-catalog (PR #6), crm |
| 2 | PHP parity for the above; loyalty and consent privacy parity |
| 3 | hosting, backups, monitoring, access-security (first host drill) |
| 4 | inventory, ecommerce, pickup-delivery, quotes, invoicing, payments, payment-security, accounting, expenses, restaurant-menu and table-reservations acceptance |
| 5 | transactional-email, human-handoff, email-marketing, sms-marketing, whatsapp, customer-retention, reputation, consent |
| 6 | classes, check-in, memberships, staff-planning, staff-onboarding, field-service, customer-portal |
| 7 | public-research, local-seo, keyword-research, content-program, citations, website, visual-editor, multilingual, accessibility, analytics, migration |
| 8 | web-chat, voice-receptionist, back-office-ai, campaign-ai, ai-budgets, workflow-automation, data-sync, advertising, esign, point-of-sale, door-access, member-mobile, payroll |
| continuous | training, engineering-support |

Per-area standalone result, optional connections and critical proof remain exactly as written in the [runbook](MODULE-IMPLEMENTATION-RUNBOOK.md).

## 7. Immediate queue

| ID | Work | Proof of completion |
| --- | --- | --- |
| W0-a | Complete clone, LF checkout, inventory hash check | **Done 3 Nov** — 1,706/1,706 |
| W0-b | Toolchain + current pairs, regression, docs, kit checks | **Partly done 3 Nov** — `scripts/local-verify-env.sh`; counts and Windows-only failures in [validation](VALIDATION.md) |
| W0-c | Native PHP merged-contact privacy pair | **Done 3 Nov on PHP 8.3.36**; PHP 8.1 not run |
| W0-d | Rebuild the stale PHP member-page export; resolve the `alma-kit-capabilities` CRM wording regression | Both pairs green on `main` — **export rebuilt and kits regenerated 4 Nov (`php-member-pages` green)**; the CRM wording check no longer fails in the regression run |
| W0-e | Make path/newline handling in tests portable (`fileURLToPath`, CRLF-safe Python output, closed SQLite handles before cleanup) | The same suite result on Windows and Linux, POSIX-mode checks scoped to POSIX hosts — **done on Windows 4 Nov** (revisions recorded in the pair registry and stage ledgers); Linux rerun not done |
| W1-a | Standalone appointments store (Node) | **Done 3 Nov** — `standalone-appointments-store` (11 tests) |
| W1-b | Appointments routes, pages, builder and backbone wiring | **Done 3 Nov** — `standalone-appointments-node` (5 tests); PHP refused |
| W1-c | Kernel extraction + pack contract + resolver tests | Intake and appointments run on the kernel; resolver matrix pair — **done 4 Nov** (`standalone-on-kernel`, `resolver-matrix`; acceptance scenario A walked in a browser on a generated PHP client) |
| W1-d | Bring PR #6 catalog into the pack layout | Owner-approved merge; catalog pair green on `main` |
| W2-a | PHP kernel + intake/appointments/catalog/pipeline vectors | Same vectors pass natively on PHP — **PHP kernel and all 38 pack twins done 4 Nov on PHP 8.3.36 (request-by-request parity pairs); intake and appointments PHP twins done 4 Nov (pairs `intake-php`, `appointments-php`); catalog still open** |

## 8. Rules carried forward

All safety, privacy, idempotency, money, isolation, provider and evidence rules in the 1.0 plan sections 4, 11, 12 and 13 apply unchanged. In particular: tenant scope is server-derived; disabled modules reject server calls, not just hide buttons; no exactly-once claim for external effects; marketing permission is never inferred; retention is decided per client and data class; estimates are re-made from actual elapsed work after Wave 1, not taken from the earlier 255 person-week arithmetic. No merge, push, deployment, message, payment or provider activation happens without the specific authorization.

## Progress — 4 November 2026 (Node and PHP, local fixtures only)

**Node:** the module kernel, pack generator, generic console and **38 module packs** are implemented with paired behavior/boundary tests, all completed. Since 3 November: `call-handling-node` was fixed, and `automations-node` (typed rules, signed inbound/outbound webhooks, hop and hourly caps) and `data-import-node` (CSV staging, quarantine, field policy, rollback, versioned views) were added.

**PHP (Wave 2):** a PHP module kernel ships in `client-runtime-adapters/kernel/php/` and every one of the 38 packs has a PHP twin in `modules/<id>/php/Pack.php`. The kernel mirrors the Node kernel: command ledger, rate windows, append-only triggers, money, time and signatures, the queue engine, budgets, a cURL provider transport and a raw-body webhook route. Each pack's `contract.json` is generated from its Node API, so guards, field allow-lists and the UI schema are declared once. Parity is checked request by request: one script runs against the Node handlers and the PHP twin, and the normalized answers, stored rows and outbound provider requests must be identical. Each PHP pack has its own `<id>-php` pair, plus `queue-packs-php`, `php-kernel-helpers`, `php-module-kit` (a generated PHP client served by `php -S` through the real kit router) and `php-kit-webhooks`. The builder installs the PHP kernel, the selected packs, and the `/api/admin/<id>`, `/api/<id>` and `/api/<id>/webhook` routes. A PHP build is refused for any pack that lacks a twin.

Known PHP differences, recorded in [validation](VALIDATION.md): PHP decodes an empty JSON array where an object is expected as an empty object; without the `intl` extension, web-chat and e-sign skip NFKC folding; a date-time without an offset is read as UTC.

Still open:
- Intake and appointments now run on PHP: PHP twins on the PHP module kernel (`client-runtime-adapters/standalone/php/`) serve the same routes and pages as the Node kits, checked request by request against the Node routes and in a generated PHP client (pairs `intake-php`, `appointments-php`). On Node they now run on the module kernel too (4 November, pair `standalone-on-kernel`): both stores are kernel `ScopedStore`s whose errors are `ModuleError`s with unchanged codes, and Node kits that select them ship the kernel. They keep their own files, routes, tables and bespoke pages rather than the generic pack console, which kept tests pin.
- Product catalog (PR #6) waits on an owner merge decision. Review of 5 November (branch `pr-6` at `ba20d68`, base `f8ed4ee`):
  - It adds 60 files and about 1,660 lines: an independent Node catalog (`client-runtime-adapters/standalone/catalog-*`, a 100-line store with revisioned publishing and reserved SKUs, two pages, a builder and backbone wire-up) and, separately, module-evidence and project-evidence visibility changes (`app/admin/module-evidence-panel.tsx`, `lib/module-delivery-evidence.ts`, `lib/project-evidence-visibility.ts`).
  - It no longer merges cleanly: 6 files conflict with `main` (`VALIDATION.md`, `client-backbone.ts`, `client-project-builder.ts`, `solution-catalog.ts`, `build-verified.sh`, `registry.json`).
  - Its pairs are registered for a stage that has since been closed.
  - The catalog predates the module kernel, has no PHP version, and would be a second product list beside the online store's (audit P1-11).
  - Recommendation: do not merge as is. Port the catalog as a kernel module with a PHP twin, as the stock authority for the online store and till. Take the evidence-visibility changes as their own change.
- Door access, member mobile and payroll need a named provider, device or country.
- Claude generation needs `@anthropic-ai/sdk` in the kit lockfile.
- The PHP member-page export was rebuilt on 4 November and loads in a browser, but generated PHP clients do not ship it: the exported pages carry the template business's identity. PHP clients get a neutral staff sign-in instead (pair `php-staff-signin`) and, since 5 November, a neutral member page at `/mano` on the kit's customer API (pair `php-member-page`).
- PHP 8.1 and Linux runs, real generated-app builds, real hosts (Wave 3) and live provider tests have not been done.

**Audit fixes (4 November, after the external audit of `51de890`):** the five P0 findings, the red typecheck (P1-6), the webhook body bound (P1-12) and money precision (P2-13) are fixed in both runtimes and covered by the `audit-p0-fixes` pair:
- Messaging access requests export every record for the phone number, with no list cap.
- Caller erasure reaches every callback, not only the first 500.
- A members-only class is no longer booked on a typed member email. Until member sign-in exists, only staff book it, after checking the person.
- An ambiguous SMS provider answer (any non-2xx other than 429, or an interrupted send) becomes `uncertain` and is never retried automatically.
- SMS segments count GSM extension characters as two septets and UCS-2 in UTF-16 units.
- Money totals beyond 2^53−1 minor units are refused.
- Node webhooks stop reading a body as soon as it passes its limit.

Later on 4 November, P1-7 to P1-11 were also fixed in both runtimes (pairs `catalog-scope-honesty`, `optional-integrations-selection`, `commerce-authorities`):
- The resolver adds only technical and safety prerequisites; optional partners are suggested.
- Partial pack slices no longer read as whole services.
- Optional integrations follow the client's enabled modules and fail safely when a partner is not set up.
- The operations pack says it covers the module database only.
- Inventory can be the online store's stock authority through a shared hold ledger, and paid payment requests are applied to orders only on an exact match.

Still open from the audit:
- A whole-client restore proven on a clean host.
- A gateway checkout for the online store — built 4 November through payment requests (shared payment-ask ledger, Stripe Checkout, pair `store-checkout`). Scheduling followed the same day: kits with a scheduled pack get `scripts/growth-schedule.mts` or `almachaab-app/growth-schedule.php` for the host's cron, and enabled partners are set up on first need (pair `pack-schedule`). Since 5 November PayPal (Orders v2) is a second checkout provider, and the payments console has a Payment providers setup view (pair `payment-providers`). Open: live tests with a Stripe test account and a PayPal sandbox account, and adding the cron entry on a real host.
- Recommended partners in the selection UI — shown as optional buttons in the dossier solution library since 4 November (pair `solution-suggestions-ui`, server-rendered); not yet seen in a browser session with a real shared plan.
- P2-14/15: the remaining documentation drift, and PHP, host and provider acceptance.

Everything above was checked against fixtures and scripted provider responses only.

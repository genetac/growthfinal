# Unified platform plan: Growth OS × Connect × Survibe

Review and integration plan, 1 December 2026, updated 15 December 2026. **Status: mostly proposed.**
- **Implemented:** the Growth OS engine host (8 December update), committed as `62cebeb` and pushed on `feature/engine-atlas`, and its HTTP interface ([R1](#workshop-os-and-the-tool-router-proposed)), built, tested and committed as `ac49b6d` on the same branch later that day, then pushed with the re-frozen release manifests. The [approval screen](#approval-screen-9-december-2026) was built, tested and committed as `6ebb030` on 9 December, then pushed. None of these is merged or deployed; the branch's pull request, [#10](https://github.com/genetac/growthfinal/pull/10), was opened on 14 December.
- **Built locally on its own branch:** phase 1 of the [intelligence layer](#intelligence-layer-proposed-first-slice-built), on `feature/intelligence-layer` (15 December). It is not pushed or merged.
- **Everything else** in this document is proposed.
- **Owner decisions** in section 7 are open except where marked.

It records an independent review of three systems and the recommended way to merge them into one product.

Evidence base (read-only inspection, nothing executed from the external sources):

| System | Revision inspected | How |
|---|---|---|
| Growth OS (this repository) | `feature/engine-atlas` @ `28f493d`, plus the engine host work of 8 December (since committed as `62cebeb`) | Source, docs, schema, tests |
| Connect (`gottogreatgod-cmyk/Connect`, public) | PR #1 head `488eaa1` (`main` = `240e9cc`) | Raw files and the tree API; 527 tree entries |
| Survibe Intelligence Starter v0.1.0 | Uploaded ZIP; all 88 manifest hashes matched | Files read only; no Python run |
| Survibe Connect 0.3.0 (8 December) | Uploaded ZIP | Files read only; nothing run from it |
| VoiceOps pre-hardening snapshot (named for 12 October) | Uploaded ZIP; its SHA-256 matches the source that 0.3.0 names | Files read only; nothing run; its database read for row counts only |
| Connect Workshop OS plan | Branch `feat/workshop-terminal-foundation` (PR #3), read on 8 December | Raw files |

This plan responds to the external "Survibe × Connect × Growthfinal" review of 1 December. That review could not open this repository. Its main recommendation, that Survibe should own identity, tenancy, the workflow kernel and the event ledger, does not hold once this repository is read. Section 3 lists the corrections.

## Review update (8 December 2026)

Inputs:
- The Survibe Connect 0.3.0 package.
- An external launch-discovery audit of `main` @ `9c3fe8d`.
- This repository.

### What 0.3.0 changes

- **The engine now ships inside the Connect tree.** `Connect/packages/` holds `core`, `gateway`, `host-local`, `domain-web-growth`, `domain-communications`, `domain-engineering`, `provider-contracts`, `provider-host-node` and `indexer-node`. This departs from the 1 December decision to use a separate private Survibe repository; see U-3.
- **A Communications pack and a voice desk** (`Connect/voice-desk/`). It uses Faster-Whisper transcription, LiveKit rooms and simulated Azure speech, in Lithuanian and English. Staff corrections become lessons.
  - The release notes report 19 tables, 7 agent profiles, 478 catalogue entries, 987 agent–skill links, 14 handoffs, 14 governed commands and 170 tests with 1,123 assertions. None of these figures was rerun here.
  - The notes themselves list Lithuanian audio accuracy, real LiveKit, real Azure and telephony as unverified.
- **The Host Integration Port v1** (`packages/core/src/host-port.ts`) and its 13-case conformance suite (`Connect/tests/survibe/host/conformance.ts`) are the engine's contract with any host. The package's only host is `host-local`, which is for development. A production host has to come from Growth OS.
- **Connect app residue.** The engine routes (`/api/survibe/*`) are off in production and token-gated in local development. Problems remain, so U-7 stays open:
  - 16 of the 47 Connect API routes contain no authentication check by keyword scan, for example `conversations`, `leads`, `sites` and `track`.
  - `/api/mcp` and the skills routes still send `Access-Control-Allow-Origin: *`.
  - There is still no licence file.

### Built in this repository: the Growth OS engine host

Implemented and tested locally on 8 December, then committed as `62cebeb` and pushed on `feature/engine-atlas`. **Not merged or deployed.** It closes the three gaps named in the 1 December update below.

| Part | File | What it does |
|---|---|---|
| Port contract | `lib/engine-host-port.ts` | The engine's port types and canonical digest helpers, copied with their source hashes; kept identical to the engine |
| Host | `lib/engine-host.ts` | `GrowthfinalEngineHost` implements all 13 port methods on Growth OS records |
| Activity helper | `lib/activity-log.ts` | One append helper for `activity_events` that returns the sequence and hash. Engine receipts are sealed with every other event |
| Records | `drizzle/0082_engine_host.sql`, `db/schema.ts`, `db/runtime-schema.ts` | `engine_command_approvals`, `engine_budgets`, `engine_budget_reservations`, `engine_runs` and `engine_artifacts`, with three guard triggers |
| Tests | `tests/pairs/engine-host-port/` | The engine's 13 conformance cases, ported, and 23 Growth OS cases |
| HTTP interface (R1), committed as `ac49b6d` | `lib/engine-host-api.ts`, `app/api/v1/engine/`, `tests/pairs/engine-http/` | Twelve routes under `/api/v1/engine` over the public API wrappers; see [R1](#workshop-os-and-the-tool-router-proposed) |

Rules the host enforces:
- **Identity:** only a live public API credential (`Bearer gos_…`), checked with the same peppered hash and constant-time comparison as `/api/v1`.
  - Identity fields supplied by the caller are ignored, and two `Authorization` headers are refused.
  - The principal is the credential; its workspace is the tenant.
- **Scope:** workspace, business and delivery project are re-derived from the database on every call. This includes the credential's business scope and the autonomy level from the business's growth policy (clamped to 0–5). The scope object the engine passes back is only a reference.
- **Approvals:** bound to the scope, the requesting credential, the command id and version, and the exact input digest.
  - An approval expires after at most seven days.
  - It is decided once, by the workspace owner or an admin covering the business, never by the requester.
  - A trigger keeps a decided approval and its binding unchanged.
- **Budget:** per-run and monthly limits set by the owner, in micro-USD.
  - Reservations are idempotent by key, and the monthly total is checked atomically.
  - Free commands are recorded but not limited.
- **Runs:** idempotent per workspace and key.
  - At enqueue the host recomputes every input digest and requires a live approval for every node that is not read-only. It checks the approval again before running each such node.
  - Nodes run once, in dependency order. A failed node blocks the nodes that depend on it, and node output over 64 KB fails the node.
  - Cancellation stops the run before its next node.
  - Plans and finished runs are immutable (trigger).
- **Artifacts:** JSON up to 256 KB, with SHA-256 checked on read; immutable (trigger).
- **Secrets:** only `ai:<provider>`, from the workspace's own provider connection in the credential vault, never from the process environment. Each use is logged without the value.

Not built yet:
- The read-only MCP (I1). The HTTP interface is built ([R1](#workshop-os-and-the-tool-router-proposed)), but it serves no approval decisions, no secrets and no running of queued plans.
- Human workspace sessions as principals. Today only API credentials act; people decide approvals on the [approval screen](#approval-screen-9-december-2026).
- Settling reservations against measured provider cost. The monthly total counts reservations.
- Moving `engine_runs` into `execution_workflows` (U-2), and a queue consumer that calls `executeRun`.
- Moving the roughly 20 direct `activity_events` inserts onto the helper.

### Approval screen (9 December 2026)

**Status: built and tested locally on 9 December, committed on `feature/engine-atlas` as `6ebb030` and pushed. Not merged or deployed.** People decide the engine's approval requests in the admin workspace, under Configuration & tools → Engine approvals (`/admin?view=approvals`).
- **Code.** `lib/engine-approvals.ts`; `app/api/engine-approvals/route.ts` (GET lists, POST decides); the view in `app/admin/engine-approvals-panel.tsx` and `app/admin/engine-approvals-workspace.tsx`. The route is a workspace route: the Worker requires a person's identity, so an API credential cannot reach it.
- **Who sees what.** Every role sees the open requests (soonest expiry first) and recent decisions of the businesses it may access. A person limited to some businesses sees neither other businesses' requests nor workspace-wide ones. A request shows the command and version, the risk and permissions the engine declared, the business, the delivery project, the requesting credential, the expiry and the input digest.
- **Who decides.** The workspace owner, or an admin whose business scope covers the request, after a confirmation step, with an optional note of up to 500 characters.
- **What a decision is bound to.** The person's current workspace and the input digest shown on the screen. The decider recorded is the person's verified email, never a field of the request. The host's `decideApproval` checks the decider again, lets a request be decided once and records `engine.approval.approved` or `engine.approval.rejected` in the activity log.
- **What a decision does.** It runs nothing. After an approval the engine can queue the command through its own credential, only on that input, in that scope and before the expiry. A rejection stays in place when the engine asks again for the same input.
- **Errors.** 400 for invalid input; 403 for a role or business scope that may not decide; 404 for another workspace's or an unknown request; 409 for a changed digest, a decided or expired request, or the losing side of two simultaneous decisions; 403, 413 and 415 from the request boundary for cross-site, oversized and non-JSON requests; 500 without detail for anything unexpected; 503 with a migration hint when the database lacks `0082_engine_host`.
- **Tests.** Pair `engine-approvals`, 11 tests ([validation](VALIDATION.md#engine-approval-screen--9-december-2026)).
- **Not built.** Notifying owners of new requests (the screen shows them only when opened), standing approvals for live channels (U-9), and a security review by a second person.

### Chat-first studio (10 December 2026)

**Status: built and tested locally on `feature/engine-atlas`. Not pushed, merged or deployed.** `/studio` is a first Studio view on Growth OS data and permissions, as I2 proposes. Nothing was copied from Connect's shell.
- **What it is.** A chat with a deterministic planner on the left; the Atlas map, the solution with prices, the lead finder and engine approvals on the right.
- **AI.** An optional AI-router hint is checked against the catalog and cannot change the selection.
- **Not wired.** Connect's builder and generation commands, and Survibe's gateway.
- **Details.** See the [project context](PROJECT-CONTEXT.md#studio-10-december-2026).

### Audit findings checked on 8 December

| Finding | Status | Evidence |
|---|---|---|
| Branches have diverged | Confirmed | `feature/engine-atlas` (Atlas M1–M3, security phase 2, this host) had no upstream; it was pushed on 8 December (`62cebeb`), and its pull request, [#10](https://github.com/genetac/growthfinal/pull/10), was opened on 14 December. It builds on PR #8 (`3bc6207`), which is not merged into `main`. PR #9 (`c3a1cc0`, Code Atlas and a connection registry) conflicts with it in 6 files and duplicates the Atlas idea |
| Release checksum gate fails | Confirmed; re-frozen on this branch on 8, 9 and 14 December | `SHA256SUMS.txt` mismatched 60 paths on `main` and 101 on this branch. CI checks it read-only in Gate 2 and stops there. The branch's manifests were re-frozen after a full local run of gates 3–8 ([validation](VALIDATION.md#full-local-validation-and-release-manifests--8-december-2026)), again after R1 ([validation](VALIDATION.md#full-local-validation-after-r1-and-release-manifests--8-december-2026)), after the approval screen ([validation](VALIDATION.md#full-local-validation-after-the-approval-screen-and-release-manifests--9-december-2026)) and after the design system ([validation](VALIDATION.md#full-local-validation-after-the-design-system-and-release-manifests--14-december-2026)); `main` stays stale until this branch merges |
| Google Places returns at most one page of 10 results | Confirmed | One request per search, no paging |
| The Scrapling sidecar treats a robots.txt fetch error as allow | Confirmed | Ticket W0-02 |
| CSV import patch (`8e136fb`, up to 100 businesses) | Not in any branch here; the patch file is not on this machine | Git refs; the Downloads folder |
| Google's terms limit bulk export of Places data in the EEA | Reported by the external audit; not checked against the current terms | Needs a terms review before any bulk use |

### Direction: independent layers with one host

Each system stays independent and talks to the others through one contract:

| Layer | Role | Contract | Status |
|---|---|---|---|
| Growth OS | Host and control plane: identity, tenancy, evidence, Business Case, approvals, budgets, runs, ledger, artifacts | Host Integration Port v1; `/api/v1`, with `/api/v1/engine` for the engine | Host and its HTTP interface (R1) implemented locally; not deployed |
| Engine: Survibe core with the Web & Growth, Communications and Engineering packs | Routing, command contracts, planning, verification definitions | Calls the host through the port | Outside this repository |
| Discovery and crawling | Evidence intake | Read-only engine commands over `collector/` and `scrapling-service/` | Collectors exist; the frontier is missing (below) |
| Client kits (Node, PHP) | Each business's own site and modules | Module packs; UE bridge | Existing |
| Operator service | Fleet care, alerts, health | UE bridge v1 | Existing |
| Connectors: telephony, calendars, reviews, payments, point of sale | Each business's own systems | Engine commands with risk, approval and budget | Payments exist in the kits; the others are proposed |

A business type is then a configuration: the packs and connectors it uses and its approval bounds. No layer reaches into another layer's database.

### Crawler plan (proposed; first slice built)

**Built locally on 10 December 2026: the [lead finder](PROJECT-CONTEXT.md#lead-finder-10-december-2026).** It covers sources 1 and 2: owner CSV lists, and OpenStreetMap through the Overpass API rather than a Geofabrik extract. For source 4 it adds a home page check on request. Its own requests follow the frontier rules: robots.txt first, a fetch error read as disallow, one request at a time per host, crawl-delay, and a daily budget per workspace. Everything else in this section is still proposed.

Sources, in order of licence safety:
1. Lists the owner supplies (CSV import). Re-create the missing patch as a pair.
2. OpenStreetMap extracts, for example the Geofabrik Lithuania extract, under ODbL. ODbL requires attribution, and share-alike if a derived database is made public. Each row keeps its source and licence.
3. Official registers whose terms allow reuse.
4. The business's own website, through the existing collector, with robots.txt respected.
5. Google Places only to confirm one identified business, within its terms; never as the bulk source.

Mechanics, reusing what exists (pinned DNS, bounded decoding, evidence claims):
- **Frontier:** one per host, with politeness rules.
  - It follows robots.txt and reads a robots.txt fetch error as disallow (W0-02).
  - One request at a time per host, crawl-delay, and a budget per workspace.
- **Discovery:** seeding from sitemaps, and canonical URL normalisation.
- **Change detection:** conditional requests (ETag, Last-Modified) and content hashes. Snapshots go to R2 with their SHA-256.
- **Extraction:** into `evidence_claims` as observed facts, never as owner confirmations.
- **Entity resolution:** into `businesses.identity_key`, from name, normalised address, phone and domain.
- **Monitoring:** re-crawl cadence follows the observed change rate. Changes such as a site going down or new opening hours become care findings in the operator service.
- **Placement:** browsers run only in the sidecars; Workers orchestrate. Crawl commands are read-only engine commands with budgets, and paid sources carry the `external-cost` risk.

### AI receptionist path (proposed)

The engine's Communications pack and voice desk handle the conversation. Growth OS supplies the rest through the host:
- the business's knowledge (Business Case, evidence, services, hours, prices);
- leads and CRM, and appointments in the client kits;
- consent records and the activity log.

Before any live call:
- A telephony connector, and Lithuanian accuracy measured on consented recordings.
- Callers told that they are speaking to an AI, recording consent, and retention rules. Confirm the EU AI Act and GDPR duties with counsel.
- A human handoff, and a monitoring view of missed calls, handoffs, bookings and corrections.
- **Bounded standing approvals (U-9).** Per-input approvals do not fit a live call. The owner would instead approve a command with input bounds and caps, for example booking requests within opening hours, at most N a day. Each call would still be recorded and budgeted.

None of this authorizes a live call, message or deployment.

### VoiceOps and the 0.3.0 voice desk (compared 8 December)

Two receptionist codebases exist. The uploaded VoiceOps snapshot (package version 0.2.1, SHA-256 `9dda1788341b748bc054a4ff9328b0a40974ece11b54295bd3502245e517425b`) is the archive that 0.3.0's desk guide names as its source. 0.3.0 copied three parts of it:
- the Lithuanian normaliser (`lt-nlp.ts`, 632 lines; only the `OpeningHour` type is now declared in the file);
- the five business profiles (`verticals.ts`, 200 lines, unchanged): restaurant, beauty and salon, trades, automotive, and professional services;
- the 67-case Lithuanian restaurant set (`lt-restaurant-v1`, byte-identical).

0.3.0 is therefore not a superset of VoiceOps. It is the safer base, while VoiceOps still holds most of the operations layer.

| Area | VoiceOps snapshot | 0.3.0 voice desk |
|---|---|---|
| Identity | Demo only. The `x-actor-id` and `x-tenant-id` headers choose the actor and tenant, and a request without them acts as the tenant's owner | A generated staff key and a separate reviewer key for paid previews; cross-origin requests refused |
| Records | 29 Prisma models: interactions, transcripts, field decisions, tasks, outbox, notifications, business truth, lexicon, policy rules, feature flags, privacy requests, evaluations, drills and a hash-chained audit | 7 Connect tables (agents, skills, links, handoffs, outcomes, `VoiceLesson`, `VoiceTurn`) and a private desk SQLite file (cases, calendar, lessons, ratings, changes) |
| Understanding | Model extraction (GLM through `z-ai-web-dev-sdk`), then 7 deterministic rules against approved business truth | Deterministic rules over the copied normaliser and profiles; the intake calls no model |
| Learning | Lexicon and unknown-word candidates | Phrase lessons approved by staff, with 15 checks and undo; voice ratings; agent run ratings |
| Channels | Simulated voicemail, SMS and email. A Telnyx webhook adapter verifies Ed25519 signatures; without `TELNYX_PUBLIC_KEY` it uses a self-generated demo key | Typed requests, recorded clips with consent and a LiveKit worker. Callback links only; no telephony |
| Speech recognition | The only real recogniser measured (`zai-asr-lt`) reached 25% critical-field accuracy, with a 66.7% failure rate, on synthetic non-native audio. The recommended "primary" is a simulator | Optional offline faster-whisper. Three synthetic Lithuanian clips gave unreliable results |
| Bookings | Requests become staff tasks with an escalation ladder (L1 to L3) | A simulator that checks hours, notice, capacity and overlap; readbacks expire after 15 minutes |
| Paid providers | Called directly through the platform SDK | Only through engine commands, behind a reviewer key and a budget that defaults to zero |
| Tests | No automated suite: the `tests/` scripts build the platform. An evaluation harness with 5 regression fixtures, a 150-case degraded set, 8 pilot gates and failure drills | 170 tests with 1,123 assertions reported, and a replay of the 67 cases that measures routing, not recognition |
| Operations | 12 short runbooks; privacy deletion and objection flows | Setup, upgrade and rollback guides, retention timers and clip erasure; no incident runbooks |

Neither has shown Lithuanian speech recognition on real callers, live telephony or a production host. None of the figures above was rerun here.

Recommendation (proposed, U-14):
- Continue from 0.3.0's Communications pack and desk. Run them through engine commands, with this repository's engine host in place of `host-local` and of the desk's in-process budget.
- Carry over from VoiceOps, as packs, connectors or host records:
  - the business-truth check, fed from the Business Case and confirmed evidence instead of sample profiles;
  - field decisions that cite the transcript;
  - the outbox with delivery receipts, and the escalation ladder;
  - privacy requests (the hash-chained audit already exists here as the activity log);
  - the evaluation harness, its regressions, the degraded set and the pilot gates;
  - the failure drills and runbooks;
  - the Telnyx adapter, as the telephony connector.
- Leave behind the header identity and its owner fallback, the direct `z-ai-web-dev-sdk` provider paths, the `db:push --accept-data-loss` script, and the snapshot's database and uploads. Keep the archive unchanged as the source record.
- A new business type becomes configuration (profile data, packs, connectors and approval bounds), not new code.

### Voice desk in shadow mode (built 10 December)

The owner asked to start testing the voice layer, so a Growth OS slice was built before U-14 is decided ([project context](PROJECT-CONTEXT.md#voice-desk-shadow-mode-10-december-2026)). It is a review desk, not a receptionist. Calls that are typed, recorded or uploaded become cases whose fields cite the transcript, checked against an owner-entered business profile. Staff review each field, and accuracy is measured against VoiceOps' 95% critical-field gate, judged after 50 reviewed calls. From the recommendation above it takes:
- field decisions that cite the transcript;
- the business-truth check, from an owner-entered profile for now rather than the Business Case;
- the critical-field gate.

What it does not do:
- It does not use 0.3.0's desk, its Communications pack or the engine host. It has no telephony and no speech synthesis.
- It calls providers directly through the AI Router routes the owner connects, as the Studio's optional AI does: speech to text with the new `transcription` task, and the optional second reading with `extraction`. Each request is in the router's run log, but there is no transcription budget. It is not yet an engine command with a cost and an approval rule (the R1 path below).
- It does not decide U-14. If 0.3.0's desk is chosen, these cases and reviews are the measured record to carry over.

### Intelligence layer (proposed; first slice built)

The owner asked that every skill and agent in the system give its results in one shape, so that together they work as one intelligence layer that the AI receptionist and other integrations can use. Until now each skill answered in its own shape: the voice desk's reading, the Studio planner's plan, and the output of each AI job recipe.

**Phase 1 is built and tested locally on `feature/intelligence-layer`,** branched from `feature/engine-atlas` at `0887c84`. It is not pushed, merged or deployed. Details are in the [project context](PROJECT-CONTEXT.md#intelligence-layer-phase-1-15-december-2026).
- **One result format,** `growthfinal-result/1`. A result names its skill, its scope and the SHA-256 of its input. It lists the AI routes that answered, its claims and its proposed actions, and it is sealed with a SHA-256, so a later change shows.
- **Claims use the design system's five certainties:** observed, confirmed, suggested, example and missing. Each cites exact quotes or stored records.
- **Rules:**
  - an AI route can only suggest;
  - only a named person confirms;
  - a number without evidence becomes missing;
  - a skill only proposes actions, in the engine host's risk classes.
- **Three producers,** returned beside their current output: the voice desk's call reading, the Studio planner, and the Technical QA AI job. Nothing is stored, and no page shows the results yet.

Proposed next phases, each needing the owner's go-ahead:

2. **One route for skills.** Skills are registered in the Atlas and run as engine commands through the host, with one router for engine work (U-13). The other nine AI job recipes get their mappings.
3. **Business knowledge.** One view per business, built from confirmed and observed claims with their evidence. Skills read it instead of keeping their own copies.
4. **Receptionist in shadow mode.** The [receptionist path](#ai-receptionist-path-proposed) reads that knowledge and the voice desk's results, with one telephony provider, once U-14 is decided. It still answers no caller.
5. **Live pilot.** It needs the owner's explicit go-ahead, U-9's bounded approvals and every gate of the receptionist path, including the voice desk's 95% key-field accuracy over 50 reviewed calls.

U-9, U-13 and U-14 remain open. Nothing here authorizes a live call, message or deployment.

### Survibe 0.4.0 milestone (proposed after 0.3.0)

The next engine milestone, proposed after 0.3.0 and not part of that package, is 0.4.0, "production communication intelligence": real telephone connectivity, Lithuanian speech accuracy, calendar integration, employee notifications and persistent execution governance. Against what exists:

| 0.4.0 theme | Exists | Still needed |
|---|---|---|
| Persistent execution governance | This repository's engine host: approvals bound to the exact input, budgets, idempotent runs, and receipts in the hash-sealed activity log | Human sessions as principals, U-9 standing approvals for live calls, and settlement against measured provider cost. R1, the HTTP interface, and the approval screen are built locally. Build these once, here, rather than a second ledger inside the engine |
| Employee notifications | The Node kit's client outbox (email through Resend; progress is saved around every send, so a restart neither resends nor guesses); VoiceOps' notifications and escalation ladder | A staff notification command through the host, receipts linked to the case, and SMS or push later |
| Calendar integration | The appointments module in the standalone runtime adapters (Node and PHP): time zones, resources, buffers, notice, and bookings serialised with an overlap trigger. The module audit lists it as planned, still needing a calendar adapter and reminder rules | Both runtimes require a customer email, which phone callers rarely give, so add a phone-only booking. External calendars (Google, Microsoft 365) come later as connectors, each with the business's own grant |
| Telephone connectivity | VoiceOps' Telnyx webhook adapter with Ed25519 verification; 0.3.0's LiveKit worker | A provider account and number (the owner's purchase), AI disclosure and recording consent, and streaming recognition and synthesis for live talk. 0.3.0 transcribes per clip, and interruptions in a real room are unverified |
| Lithuanian speech accuracy | VoiceOps' bake-off harness, the 67-case set, the 150-case degraded set and its 95% critical-field pilot gate | Consented native recordings with real menu and service names and background noise. Every candidate is measured on the same set before any autonomy |

Not named in the milestone but needed for production: staff accounts and tenant isolation (U-11), business facts from the Business Case rather than sample profiles, privacy requests and retention, a monitoring view (missed calls, handoffs, bookings, corrections), the Connect route fixes (U-7), and a shadow-mode pilot with VoiceOps' gates.

Suggested order (proposed):
1. Governance link: R1 here (built locally on 8 December, not deployed). 0.3.0 then uses this host instead of `host-local`, which needs an engine-side adapter that speaks the HTTP interface.
2. Alongside it, the accuracy measurement. It gates every later step. *Started 10 December:* the voice desk measures key-field accuracy from staff reviews. Consented recordings of native speakers are still needed.
3. Capture and notify, in shadow mode: missed and after-hours calls become transcribed cases, and staff are notified and call back. No automated reply or booking. *Started 10 December:* typed, recorded and uploaded calls become cases with a call-back status. Missed-call capture from a phone line and staff notifications are not built.
4. Bookings through the appointments module within U-9 bounds, read back to the caller.
5. Live conversation last, once the accuracy and latency gates pass.

### Workshop OS and the tool router (proposed)

Connect's Workshop OS plan (`docs/WORKSHOP-OS-MASTER-PLAN.md` on `feat/workshop-terminal-foundation`, PR #3) adds cabinet-making to Connect: quote, engineering, nesting, DXF and CAM, and production. Read against this plan:
- **Records.** The Workshop plan has Connect keep the production records, with the deterministic engines only calculating (U-12). *Updated 9 December:* the owner directed the Workshop intelligence into this repository, and its first slice keeps its records in the `workshop` pack ([Workshop OS in growthfinal](#workshop-os-in-growthfinal-9-december-2026)).
- **Ownership wording.** The Workshop plan gives Survibe the approval policy and budgets. Under Host Integration Port v1 the engine asks, and the host decides and keeps the records. Read "Survibe" there as the engine together with its production host.
- **The eight repositories** stay behind adapters, as the Workshop plan sets out: WoodworkingShop and Cut List Optimizer for parts and nesting (one default after a benchmark), ezdxf as a Python service, OneManLabs CAM as an isolated worker with operator release, and Three.js in the browser. Better Auth, Hono and libSQL wait for the reassessment that the Workshop plan itself requires.
- **The uploaded configurator** (`Baldu-projektuokle-shop-ready-v1.0.html`) is a Lithuanian cabinet configurator on Three.js r128, loaded from a CDN, with its data in `localStorage` and no network calls. It matches the prototype that the Workshop plan's Stage 2 migrates. Keep it as the parity reference, and serve Three.js locally rather than from a CDN.

**R1, the router.** Every tool takes one path. A surface (Connect, the voice desk, a client kit) calls the Survibe gateway, which accepts only allow-listed commands. The engine's command registry plans the work. This host authorizes it, holds approvals and budgets, runs it and keeps the receipts. A tool joins as a command with a risk level, an approval rule and a cost, never as a direct call. The host's piece is its HTTP interface (I1). The design, as proposed:
- `/api/v1/engine/*` as thin wrappers over `GrowthfinalEngineHost`: manifest, scope, authorize, approval request and status, budget check, workflow enqueue, read and cancel, events and artifacts.
- Approval decisions stay with people, on an approval screen. The engine's credential can never decide its own approval.
- Reads go through `withPublicApiRead` and changes through `withPublicApiMutation`, keeping the credential, HMAC signature, nonce, idempotency and quota rules of `/api/v1`.
- No secrets endpoint. Exposing `getSecret` over HTTP needs its own decision; until then, commands that need a provider key run inside the host.
- A test pair: the 13 conformance cases over HTTP, plus refusals (an unsigned change, a replayed nonce, two `Authorization` headers, a reference to another workspace).

**Status: built and tested locally on 8 December, committed on `feature/engine-atlas` as `ac49b6d` and pushed with the re-frozen release manifests. Not merged or deployed.**
- **Code.** `lib/engine-host-api.ts` and twelve route files under `app/api/v1/engine/`. `GET /api/v1/engine` returns a manifest: the interface version, the host, the principal behind the credential, scopes, limits, the routes and what is not served. `lib/request-auth-policy.ts` lets exactly those twelve method and path pairs through to credential authentication; any other engine path needs a workspace session.
- **Access.** Reads need `actions:read` and writes `actions:execute`. The host resolves the principal again from the same `Authorization` header and refuses one that differs from the wrapper's credential. A request names only the workspace, business and delivery project.
- **Errors.** Host refusals keep their meaning: 401 unauthenticated, 403 scope denied, 409 conflict. Invalid input is a 400 (`EngineHostInputError`, new in `lib/engine-host.ts`), stored as the result of its operation key. Any other failure after a write starts stays `operation_review_required`, so its outcome is never invented.
- **Host additions.** `getApproval` lets a credential read the approvals it requested; other credentials get 404. `publicApiPepper` is exported so the host checks credentials with the public API's pepper.
- **Tests.** Pair `engine-http`, 24 tests ([validation](VALIDATION.md#engine-http-interface-r1--8-december-2026)). 11 of the 13 conformance cases run over HTTP, through `RemoteHost`, a test client that implements the port over the routes. The two cases about secrets stay with `engine-host-port`, because no route serves secrets; the run and artifact isolation they also check is a boundary test here.
- **Not built.** The read-only MCP; running queued plans over HTTP (leases and node results) and a queue consumer; human sessions as principals (people decide approvals on the [approval screen](#approval-screen-9-december-2026), a workspace view that no engine route serves); entries for these routes in `/api/v1/openapi.json` (the manifest describes them); the engine-side adapter in Survibe; a security review by a second person.

### Workshop OS in growthfinal (9 December 2026)

**Owner direction.** With the configurator attached and the Workshop plan pasted, the owner asked to make the system "completed and fully supported in all modules list integrations" and to "make this now all growthfinal engine as complete survibe/connect and also this intelligence". After a look at the configurator's 3D view, the owner asked to "customize width more easily in 3d menu" or for "some better integration model for easier workflows creation". The owner then asked to check the full [master plan](https://github.com/gottogreatgod-cmyk/Connect/blob/feat/workshop-terminal-foundation/docs/WORKSHOP-OS-MASTER-PLAN.md) again so that all of it connects. Applied here: the Workshop intelligence is a client module pack of this repository, so a workshop's records live in its own kit database, tenant-scoped like every pack. Connect becomes a surface, not the keeper of Workshop records (U-12).

**W1, built and tested locally on 9 December; not committed, merged or deployed.**
- **Pack `workshop`** (`client-runtime-adapters/modules/workshop/`): Node `store.ts` and `api.ts`, PHP twin `php/Pack.php`. Solution `furniture-workshop` ("Orders, stock & bookings", recommends quotes and inventory), industry starter `furniture` (matched before retail and trades), build wave W3, runbook card, Atlas graph and connection audit (62 capabilities, 143 relationships, none missing).
- **Import.** A configurator file (Baldų projektuoklė, schema 3) is validated and converted exactly to integers: tenths of a millimetre, minor currency units, basis points and hundredths of an hour. A value finer than 0.1 mm is refused rather than rounded. Customer details and display colours are reported as not stored.
- **Revisions.** `workshop_revisions` is append-only. Each revision records the engine version `growth-workshop/1.0.0`, the actor and time, and the input and result JSON with their SHA-256. A re-import or a size change saves the next revision. A stale revision is refused, and a retried request is saved once.
- **Calculation.** It is a port of the configurator's rules and produces:
  - parts with stable IDs (`m3.side`);
  - hardware counts;
  - the cut list;
  - deterministic guillotine sheet plans with kerf, trim and grain. There are 36 strategies, or 72 when rotation is allowed, ranked by sheets, then scrap, largest offcut and cuts. Pieces that cannot fit a sheet are listed as unplaced;
  - an estimate with markup and VAT.

  A board piece is turned only when the grain rule allows it. Large projects were sped up without changing any result. Free areas too small for every remaining piece are set aside, and a strategy stops once it cannot beat the best plan so far. Result hashes were compared on five stress projects.
- **Size change** (`resize-module`). Sets one module's width, height or depth, optionally moving the modules to its right in the same row, and saves the recalculated result as the next revision with a change record. This is the one command a 3D workspace, the console and later workflows share.
- **Views** in the growth console: projects, modules (with a Change size action), cut list, sheets, hardware, estimate, revisions (with what changed), export (it recalculates and compares both hashes) and calibration.
- **Tests:** pairs `workshop-node` and `workshop-php` ([validation](VALIDATION.md#furniture-workshop-pack-w1--9-december-2026)). The configurator's calibration chest reproduces all eight of its parts. 122 projects (two fixtures and 120 seeded random ones, 10,435 pieces) pass a sheet plan validator. It checks that each piece is placed once or listed, stays inside the sheet, keeps a kerf apart and is turned only where allowed. PHP gives the same responses and stored hashes as Node.

**The master plan, checked stage by stage.** "Exists" means in this repository and tested locally. Nothing here is deployed.

| Plan stage | What exists | What is missing |
|---|---|---|
| 0 Definition and baseline | Configurator kept outside as the parity reference; its calibration chest reproduced exactly; 2 fixtures and 120 seeded random projects | Eight real workshop calibration examples; the first customer type, machine and standard sheet materials |
| 1 Platform, identity and tenancy | Workspaces, roles, the engine host and approvals; tenant-scoped, idempotent pack commands; revisions with actor and time | Workshop roles (designer, planner, machine operator; the pack uses the `orders` permission); customer and supplier links; correlation IDs; durable jobs for long runs |
| 2 Configurator and 3D model | Import into revisions with stable part IDs; module list; size change as a new revision with a change record | A 2D/3D workspace here; part selection and highlighting; a full revision diff |
| 3 Materials, hardware, edge banding and costing | Hardware counts; estimate with sheets, hardware, labour, other, markup and VAT in integer money | Material and hardware catalogs with provenance; supplier import; per-edge banding; waste and overhead lines; a quote from the estimate |
| 4 Cut lists, nesting and offcuts | One deterministic engine with kerf, trim and grain; per-sheet placements and offcuts; unplaced pieces listed; the validator | A benchmark against WoodworkingShop and Cut List Optimizer; stock defects; labels; offcuts as stock through the inventory ledger after operator approval; kept alternatives |
| 5 DXF and drawings | — | Everything; ezdxf as a separate service |
| 6 CAM and CNC preparation | — | Everything; a named machine, a postprocessor and operator release first |
| 7 Orders, planning and operations | Packs exist for quotes, order operations, field jobs, delivery quality, staff planning and signatures | Their link to workshop revisions |
| 8 Terminal UI and commands | The growth console (one module per view) and the Atlas map | A workshop project workspace with tabs and a dashboard |
| 9 AI copilot and MCP | Engine host with approvals and the approval screen | The read-only MCP; workshop tools |
| 10 Hardening, licensing and release | Validation gates and release manifests; no upstream code copied, so no third-party notices are needed yet | SBOM and licence scan for future upstream code; a pilot |

Data rules: millimetres become integer tenths, and money is integer minor units with a currency on every revision. Revisions are immutable and an export recalculates them. Every result carries the engine version, warnings and a validation. A correlation ID and elapsed time are not recorded yet. Of the engine adapter contract's ten points, the one not yet met is point 5, elapsed time and a correlation ID. Point 2's licence notice applies once upstream code is used. The plan's first end-to-end acceptance test is covered up to the sheet plan. Customer, quote, offcut stock, a cutting-plan file, the CNC job, production and reconciliation remain.

**Next, proposed in the plan's order:**
1. **W2, the 3D design workspace, which the owner asked for.**
   - Three.js served locally, not from a CDN.
   - A panel for the selected module's width, height and depth, and drag handles that snap to 10 mm. Every change goes through `resize-module`.
   - A 2D front view, and parts highlighted by their stable IDs.
   - Checked against the configurator's views for the fixtures.
2. **W3.**
   - A quote draft from an estimate, bound to its revision as the price snapshot. Other packs would read revisions through a published view (proposed `growth_workshop_revisions_v1`), as the online store reads inventory.
   - Edge banding as owner-configured rules per part type.
   - Material and hardware catalogs with provenance.
3. **W4.** Offcuts as stock in the inventory ledger, committed only after operator approval; labels and cutting sheets.
4. **W5.** DXF through ezdxf, then a CNC beta for one named machine with operator release; read-only workshop tools through the host.

**Limits.**
- PHP is slower than Node. The 100-module stress projects (932–950 board pieces) take 1.0–2.0 s in PHP CLI without OPcache and 0.14–0.33 s in Node on this machine.
- The release manifests were stale until the deliberate re-freeze on 14 December ([validation](VALIDATION.md#full-local-validation-after-the-design-system-and-release-manifests--14-december-2026)).
- The generated catalogue documents (`ALL-IN-ONE-CATALOG`, `MODULE-BUILD-PLAN`, `MODULE-AUDIT.md`) were already older than catalogue version 2026-11-03.1 and were not regenerated. `MODULE-AUDIT.json` was updated by the connection audit.

### Recommended order

1. **C0, converge** (owner):
   - merge PR #8 into `main` (M0);
   - push `feature/engine-atlas` (done 8 December) and open its pull request (done 14 December: [#10](https://github.com/genetac/growthfinal/pull/10));
   - reconcile PR #9's Code Atlas with the Atlas graph;
   - re-freeze the release manifests (`SHA256SUMS.txt` and `SHA256SUMS-COMMERCIAL.txt`) with the explicit release operation in [Release inventory](VALIDATION.md#release-inventory), once the current regression and artifact checks pass (done for this branch on 8 December, again after R1 and the approval screen, and on 14 December after the design system). CI deliberately only verifies them, in Gate 2, and stops there while they are stale, so no later gate runs. *Corrected 8 December: this plan first proposed generating them inside the release build, which would remove that deliberate manual step.*
2. W0-02 (a robots.txt fetch error means disallow) in the Scrapling sidecar. The CSV import pair and the same rule for the lead finder's own checks are built (10 December).
3. I1 on the host: the HTTP interface ([R1](#workshop-os-and-the-tool-router-proposed), built locally on 8 December), then the read-only MCP through the same authorization path.
4. I2 BuildSpec, so the Build stage closes from a receipt.
5. The crawler frontier, then a receptionist pilot on the 0.3.0 desk with the VoiceOps carry-over (U-14), behind U-9 and its gates, in the [0.4.0 order](#survibe-040-milestone-proposed-after-030).
6. The [intelligence layer](#intelligence-layer-proposed-first-slice-built): phase 1 is built on its own branch. Phase 2 goes with I1, because skills become engine commands there (U-13). Phase 4 waits for U-14, and phase 5 for U-9 and the receptionist gates.

Commercial wedge (recommendation): one city and one vertical, for example dental clinics in Vilnius.
- **Offer:** a website rebuild or enrichment and review and CRM follow-up, on a monthly price. The receptionist joins once its gates pass.
- **Measure before widening:** paid pilots with delivery receipts, retention, and margin per client.

## Decision update (1 December 2026)

The owner chose to build Survibe as a **separate private repository**. It is one host-neutral engine, with Connect as its first domain pack (Web & Growth), behind a Host Integration Port. This refines U-1 to U-3 without reversing them:

- Growth OS stays the host and the authority for its tenants, approvals, workflows, ledger and artifacts.
- The engine and Connect's harvested assets live in the Survibe repository.
- Growth OS will consume them as Workers-safe packages through a `GrowthfinalHostAdapter`. No second workflow authority is added.

**Survibe foundation, implemented and tested locally.** The repository is not pushed; commits `d3b0ca9` and `afa5adc` there.
- Connect `488eaa1` imported into `apps/studio`. All 359 files are byte-identical; the 74 excluded files are recorded with reasons.
- Engine core, Web & Growth pack and an in-memory development host.
- 65 parity tests against vectors recorded from Connect's own code, 12 host-port conformance cases and 12 end-to-end tests.
- Nothing is deployed, and the Studio UI is not yet wired to the engine.

**Adapter mapping.** The mapping to this repository's services is in Survibe's `docs/HOST-PORT.md`. It names three gaps on this side:
- `policy_action_approvals` has no expiry column.
- A per-run provider-cost check needs confirming.
- There is no single shared append helper for `activity_events`.

All three are closed locally by the engine host of 8 December (review update above): engine approvals carry an expiry and input digest, budgets are checked per run and per month, and `lib/activity-log.ts` is the shared append helper.

**Effect on the phases below.** Engine and pack work (most of I1 and I2) now happens in Survibe. The Growth OS work is:
- the adapter and its conformance run;
- the three gaps above;
- the read-only MCP (M6) over the engine;
- BuildSpec (M7) as the Business Case input to the Web & Growth pack.

## 1. Verdict

1. **Growth OS is the host and the control plane of record.** It already has identity, workspace tenancy with roles and business scope, a scoped public API, a policy engine with approvals, an AI task router, a credential vault, sealed activity events, R2 artifacts, the Business Case, the Atlas graph, website generation for Node/PHP client kits, CRM/sales/delivery operations and billing. Neither Connect nor Survibe has authentication or tenancy.
2. **Do not merge repositories, and do not add a fourth workflow kernel.** Growth OS already runs three kernels: the app `execution_workflows` table with Cloudflare Workflows, the operator service's `ue_jobs` and the client kit `workflow.ts`. Connect's orchestrator and Survibe's graph conductor are not imported.
3. **Connect is a source of assets, not a service to run.** Its useful parts are the website module catalog, templates, builder and studio UX, the 344-entry playbook, the composition audit and a typed adapter contract. They land in two places already on the Growth OS roadmap: M6 (engine command registry and read-only MCP) and M7 (BuildSpec for the website builder).
4. **The Survibe runtime is quarantined.** Its architecture vocabulary is useful and is adopted (section 5). The Cairn-derived Python runtime is not imported. The reasons are a demonstrated sandbox bypass using the starter's own example configuration, no tenancy, approvals or budget enforcement in its default mode, and unresolved provenance signals (section 4.2).
5. **The integration serves the revenue path.** The first paid product is still supervised research → audit → priced scope → verified delivery (master plan v3). Connect's builder strengthens the Build stage that the Business Case does not yet complete. Agent execution, Academy and marketplace come later, behind their own gates.
6. **Contain Connect now.** Its public repository holds a committed SQLite database, uploads and transcripts. Its MCP and AI endpoints are unauthenticated and spend provider credits. A Caddy rule proxies to any local port. These need the owner's action whether or not the integration proceeds (section 4.1).

## 2. What each system is today

| | Growth OS (growthfinal) | Connect | Survibe starter |
|---|---|---|---|
| Purpose | Research → evidence → proposal → delivery → care engine, plus agency operations | Website builder and AI studio ("GrowthOS" shell) with a prototype Universal Engine | Proposed control plane and Python execution runtime |
| Stack | Next.js via vinext on Cloudflare Workers; D1/SQLite, R2, Queues, Durable Object, Workflows; Node/PHP client kits; separate operator service (`universal-engine/`, Postgres/SQLite) | Next.js 16, Prisma on SQLite, a single AI SDK (`z-ai-web-dev-sdk`), optional local Ollama | Python ≥3.11 standard library only; TypeScript client spawning one worker per Node process |
| Size | 151 API routes, 264 `lib/` entries, 144 runtime tables, 80 SQL migrations (latest `0081`), 60 module packs. The 8 December engine host adds 3 `lib/` files, 5 runtime tables and migration `0082`; its HTTP interface (R1) adds 1 `lib/` file and 12 API routes | 433 files; 29 catalog modules (58 variants), 67 kit modules, 23 templates, 344 playbook entries | 47 Python files; 10 worker and 73 upstream tests recorded as passing |
| Identity and tenancy | Cloudflare Access/session, workspaces, roles (read/operate/approve/manage-team/billing), business scope, HMAC API credentials with scopes and quotas | None. No middleware, `next-auth` unused | None. `workspaceId` comes from the caller |
| Execution | `execution_workflows`, policy autonomy 0–5, approvals, outbox, leases | Fixed keyword-to-pipeline mapping, run sequentially | Single-process graph conductor; serial NDJSON worker |
| Ledger | Hash-chained sealed activity log plus per-domain append-only tables | Telemetry in a generic `Memory` table, no tenant fields | Unkeyed SHA-256 JSONL chain inside the workspace |
| Tests and CI | Stage 4, 44 completed pairs on 1 December (45 with `engine-host-port`, 8 December), CI gates 1–8 (hosted CI startup still unproven) | 17 Universal Engine tests; CI lints changed files only; `ignoreBuildErrors: true` | Local run on 30 November 2026; no sandbox, timeout or concurrency test |
| Licence | Commercial release policy and third-party notices | No LICENSE file | Survibe parts unassigned; Cairn MIT, author chain unproven |

## 3. Corrections to the external review

| External review said | Finding | Evidence |
|---|---|---|
| Growthfinal unknown; Survibe should own identity, tenancy, project registry, kernel and ledger | Growth OS has all of these; Survibe has none | `lib/access.ts:19-44,179-208`; `db/runtime-schema.ts:1327-1376`; `lib/policy-engine.ts:7`; Survibe grep: zero tenant/user hits |
| One canonical execution authority, Survibe's | One authority, yes, but Growth OS's existing records ([canonical state](CANONICAL-STATE.md)); there are already three kernels here | `db/runtime-schema.ts:472`; `universal-engine/src/store.mjs:14-72`; `client-runtime-adapters/kernel/node/workflow.ts` |
| Survibe enforces workspace confinement, exact shell allowlists, secret/git deny rules and a sandbox | Partly. Allowlist matching includes the command's basename; `diagnose`, `git` and MCP tools run outside the sandbox; the whole host environment is inherited | `cairn/guard.py:90`; `cairn/tools/diagnostics.py:51`; `survibe-runtime-client.ts:69` |
| Provenance: reconstruct history before commercial claims | Stronger signals than stated: a release denylist naming a leaked-source string, permission-mode names matching another vendor's agent product, a `microcompact` step | `cairn/release.py:34-39`; `cairn/guard.py:3-5`; `cairn/loom.py:53` |
| Connect: unauthenticated read paths and feedback | Also: unauthenticated `orchestrate` executes read-only adapters by default; every chat, agent and copilot request triggers discovery that can crawl nine GitHub repositories; a GET with `telemetry=1` writes to the database | `src/app/api/universal/route.ts:130-150`; `src/app/api/ai/chat/route.ts:41`; `telemetry.ts:226` |
| Connect has 29 modules and a 344-entry playbook | Also 67 client kit modules and 23 templates | `src/modules/registry.tsx:290,902`; `src/engine/registry.ts:64` |
| (not mentioned) | Two different systems are called "Universal Engine"; Survibe's brand system uses "Atlas", which is already the Growth OS graph | `universal-engine/README.md:3`; Survibe `docs/SURVIBE_BRAND_SYSTEM.md` |
| (not mentioned) | Connect's Caddy rule reverse-proxies `?XTransformPort=` to any localhost port | Connect `Caddyfile:2-13` |
| Python worker per Node process | Cannot run inside Growth OS: workerd cannot spawn processes. A worker fits only as an HTTP or queue sidecar, like `scrapling-service/` | `scrapling-service/README.md`; `scripts/start-scrapling.mjs:6` |

Points of agreement, retained in this plan: separate task, capability, model and runtime routing; hard eligibility before scoring; distinct registry object types (knowledge, capability, adapter, asset, provider); verification levels (schema-valid → released); tenant-scoped telemetry; signed and provenance-checked marketplace packages; no wholesale repository merge; one commercial wedge first; the delivery → knowledge → Academy → marketplace feedback loop.

## 4. Security and provenance findings

### 4.1 Connect (public repository)

| Severity | Finding | Location |
|---|---|---|
| Critical | Unauthenticated `/api/mcp` with `Access-Control-Allow-Origin: *` and JSON-RPC batches; its 17 tools include paid image, video, speech and chat generation | `src/app/api/mcp/route.ts:58,757-827` |
| Critical | Open AI routes (`/api/ai/*` and older duplicates) with no authentication or rate limit | `src/app/api/ai/*`, `src/app/api/{chat,image,video,tts,asr,vlm}` |
| Critical | Caddy forwards any request with `XTransformPort` to that localhost port | `Caddyfile:2-13` |
| High | Unauthenticated `orchestrate` runs read-only adapters; discovery can crawl the filesystem and nine repositories when its cache is cold, including from every chat request | `src/app/api/universal/route.ts:130-150`; `src/engine/universal.ts:602-605` |
| High | Unauthenticated feedback re-weights adapter selection (bounded ±50%); a GET writes telemetry | `telemetry.ts:206-207,226` |
| High | Committed `db/custom.db` (158 events), `upload/` (about 15 MB, including archives), `tool-results/` (53 transcripts and screenshots), `.env`, `.zscripts/dev.pid`, in a public repository | Repository root |
| Medium | Token comparison is not constant-time; `ignoreBuildErrors: true`; two divergent source-repository lists; no LICENSE | `universal/route.ts:29-33`; `next.config.ts:7`; `src/lib/gos/repos.ts:15-103` |

### 4.2 Survibe starter

| Severity | Finding | Location |
|---|---|---|
| Critical | Sandbox bypass with the README's own example: the model writes a test file, then runs the allowlisted test command through `diagnose`, which is not sandboxed | `runtime/README.md:36-43`; `cairn/tools/diagnostics.py:51` |
| Critical | Shell allowlist matches the basename, so `anything; x/pytest` passes an entry `pytest` | `cairn/guard.py:90` |
| High | Host environment, including secrets, passed to the worker and on to commands and MCP servers | `survibe-runtime-client.ts:69`; `cairn/mcp_bridge.py:36` |
| High | `git` and MCP tools skip the sandbox and the permission policy; sandboxed code can plant `.git/hooks` that an unsandboxed commit runs | `cairn/tools/vcs.py:71`; `cairn/mcp_bridge.py:38` |
| High | Cost ceiling not enforced in the default graph mode; approvals exist only as an adapter flag | `cairn/graph_conductor.py:130-132`; `adapter.ts:40` |
| High | Provenance signals, not proof: denylist strings including a leaked-source name, another product's permission-mode vocabulary, `microcompact`; contributor rights unassigned; build provenance unsigned | `cairn/release.py:34-39`; `cairn/guard.py:3-5`; `docs/SURVIBE_IP_AND_PROVENANCE.md:34-36` |
| Medium | Killing the worker does not stop child process groups; queued requests can time out and kill the running one; inner timeouts (180–300 s) exceed the 125 s client timeout | `cairn/tools/runner.py:192-195`; `survibe-runtime-client.ts:38,172,180` |
| Medium | Ledger is unkeyed, writable from the sandbox and skips malformed lines; `status` reads `state.json`, not the ledger | `cairn/ledger.py:107-146`; `worker.py:141` |

## 5. Target architecture

One product, one control plane. Connect and Survibe contribute contracts, assets and an optional isolated worker.

```mermaid
flowchart TB
  subgraph Surfaces["Growth OS surfaces"]
    USER["User /app"]
    ADMIN["Admin /admin: research, CRM, delivery, Studio, later Academy"]
    CUST["Customer proposal and project status links"]
    API["/api/v1 and read-only /api/mcp (M6)"]
  end
  subgraph Control["Control plane (existing)"]
    AUTH["Access, workspaces, roles, business scope"]
    CASE["Business Case, research request, evidence claims"]
    ATLAS["Atlas graph: capabilities, packs, studio assets, knowledge"]
    REG["Engine command registry (M6)"]
    POL["Policy engine, approvals, budgets"]
    AIR["AI task router and credential vault"]
  end
  subgraph Exec["Execution and records (existing)"]
    WF["execution_workflows, Cloudflare Workflows and Queues"]
    LED["Sealed activity log and domain event tables"]
    ART["R2 artifacts and versioned analysis artifacts"]
  end
  subgraph Workers["Isolated workers"]
    COL["collector"]
    SCR["scrapling sidecar"]
    AGW["agent worker (I4, optional, gated)"]
  end
  subgraph Targets["Delivery targets"]
    KITS["Node/PHP client kits and 60 packs"]
    SITES["Managed sites and governed releases"]
  end
  OPS["Operator service (universal-engine/): installations, care alerts, health"]
  Surfaces --> AUTH --> REG
  CASE --> REG
  ATLAS --> REG
  REG --> POL --> WF
  AIR --> WF
  WF --> LED
  WF --> ART
  WF --> COL
  WF --> SCR
  WF --> AGW
  WF --> KITS
  WF --> SITES
  KITS -. care events .-> OPS
```

How the proposed Survibe components map onto existing code:

| Survibe component | Owner in the unified product | Existing code | Gap |
|---|---|---|---|
| Gateway and tenant context | Growth OS | `worker/index.ts`, `lib/request-auth-policy.ts`, `lib/access.ts` | Hosted proof; no row-level security (application scope only) |
| Project/workspace registry | Growth OS | `workspaces`, `business_cases`, `delivery_projects` | — |
| Task router | Growth OS | Business Case stages; `lib/workflow-orchestrator.ts` | General task intake beyond defined workflows |
| Capability router and registry | Growth OS | Atlas (`lib/atlas.ts`), `lib/solution-catalog.ts` | Executable command registry: M6 |
| Model router | Growth OS | `lib/ai-task-router.ts`, `lib/ai-provider-connections.ts` (10 providers) | Per-task benchmarks (master plan §11) |
| Runtime router | Growth OS | `lib/client-runtime-packages.ts`, `lib/execution-adapters.ts` | Agent-worker target (I4) |
| Workflow kernel | Growth OS | `execution_workflows` plus Cloudflare Workflows | Declare it authoritative for hosted actions (U-2) |
| Event ledger | Growth OS | `lib/activity-seal.ts` plus domain event tables | External anchor for the seal hash |
| Artifact store | Growth OS | R2, `lib/versioned-analysis-artifacts.ts` | — |
| Policy, approvals, budgets | Growth OS | `lib/policy-engine.ts`, `policy_action_approvals`, `usage_events`, kit `BudgetLedger`; for engine commands `lib/engine-host.ts` (8 December, local) | Engine approvals bound to the exact input digest with expiry, and engine budgets, are built. Open: standing approvals for live channels (U-9) and reservation settlement |
| Verification engine | Growth OS | `evidence_claims`, `verification_receipts`, `lib/verification-engine.ts` | Evidence-cited proposals: M5 |
| Domain-pack manager | Growth OS | Pack `module.json`/`contract.json`, Atlas pack nodes | Signing and entitlements (I6) |
| Fleet care for client installations | Operator service | `universal-engine/` and the [bridge](UE-BRIDGE.md) | As recorded in the bridge |

## 6. Naming

Three names collide today. Resolve them before any import, so later readers can tell the systems apart.

| Name in use | Meaning today | Proposal |
|---|---|---|
| "Universal Engine" (this repository) | Operator service in `universal-engine/`: installations, care alerts, health, tokens, commands, jobs | Describe it as the **Operator service** in new documents. Renaming the folder is a separate change with its own pair |
| "Universal Engine" (Connect) | Adapter registry, catalogue and orchestrator in `src/engine/universal/` | Not imported under that name. Its adapter contract becomes the **engine command contract** (M6) |
| "Atlas" (Survibe brand modules) | Proposed product module | Not used. Atlas remains the Growth OS graph |
| "GrowthOS" / "Growth OS Studio" | Connect's shell; the Growth OS default brand string | Connect's builder becomes the **Studio** view in Admin |
| "Survibe" | Working name, not trademark-cleared | Owner decision U-6 |

## 7. Decisions (proposed, awaiting the owner)

| ID | Decision | Recommendation |
|---|---|---|
| U-1 | Host product and control plane | Growth OS (this repository). **Decided 1 December:** Growth OS hosts; the engine is the separate Survibe repository behind the Host Integration Port |
| U-2 | Execution authority for hosted actions | `execution_workflows` with the policy engine. The operator service stays authoritative for fleet care. No new kernel. Until this is decided, engine runs stay in their own `engine_runs` table (8 December) and are projected into `execution_workflows` afterwards |
| U-3 | Connect | Harvest assets and contracts (section 9). Do not merge PR #1, deploy Connect or keep it as a second product. **Decided 1 December:** the harvest goes into the Survibe repository as its Web & Growth pack, not into this repository. **Open again 8 December:** 0.3.0 ships the engine packages inside the Connect tree. The owner confirms whether the engine moves to its own private repository, as decided, or Connect becomes the engine repository |
| U-4 | Survibe runtime | Quarantine the Cairn-derived code. Use it neither as a dependency nor as copied source until counsel resolves provenance and the security findings are fixed or a clean-licensed runtime is chosen |
| U-5 | Survibe architecture vocabulary | Adopt it as the vocabulary for Growth OS engine layers (section 5) |
| U-6 | Public umbrella brand | Choose after a trademark search: Growth OS for the product, optionally Survibe for the intelligence layer. Not blocking engineering |
| U-7 | Connect public repository | The owner makes it private or removes committed data, rotates any exposed provider credentials and adds a licence decision |
| U-8 | Order relative to the existing backlog | M0 (merge `codex/connected-module-workspace`) and tickets W0-01/W0-02 stay first. I0 can run alongside them. 8 December: C0 (converge the branches, section "Recommended order") comes first |
| U-9 | Standing approvals for live channels (receptionist, messages) | Allow an owner-approved command with input bounds, hours and daily caps instead of one approval per input. Off by default; every use recorded and budgeted; never for publishing, payments or destructive commands |
| U-10 | Discovery data sources | Owner lists and OpenStreetMap (ODbL, with attribution and share-alike) as bulk sources. Google Places only to confirm one business. A terms review before any other source |
| U-11 | Identity authority across surfaces | Growth OS credentials, and later Growth OS sessions, are the only principals the host accepts (U-1). Connect, the voice desk and Workshop OS map their users to a Growth OS principal. A Connect-only session never acts on the host, so NextAuth or Better Auth in Connect is only a sign-in front end |
| U-12 | Connect's role, given Workshop OS | Connect may keep Workshop production records as an independent layer, as a client of this host, with no approval, budget or receipt ledger of its own. This changes U-3, which said Connect should not be a second product. *9 December:* the owner directed the Workshop intelligence into this repository; the `workshop` pack keeps its records ([Workshop OS in growthfinal](#workshop-os-in-growthfinal-9-december-2026)) |
| U-13 | One router | Survibe's command registry routes engine work. `lib/ai-task-router.ts` (per-workspace provider routes for Growth OS's own AI text tasks) stays until those tasks move behind engine commands. Never two routes for one command |
| U-14 | Receptionist base | 0.3.0's Communications pack and voice desk, with the VoiceOps carry-over listed in [VoiceOps and the 0.3.0 voice desk](#voiceops-and-the-030-voice-desk-compared-8-december). The VoiceOps archive stays unchanged as the source record |

## 8. Integration phases

Each phase registers test pairs under the current stage and updates this document, the [project context](PROJECT-CONTEXT.md) and [validation](VALIDATION.md). Phases change nothing on a live host; deployment, provider activation and client acceptance stay separate gates.

### I0 — Decide and contain (no Growth OS code)

- The owner records U-1 to U-8.
- Connect containment, in the Connect repository: take down or authenticate any deployment of `/api/mcp`, `/api/ai/*`, `/api/universal` and the other AI routes; remove the `XTransformPort` handler; rotate provider credentials if a deployment was reachable; remove committed data and decide whether history needs rewriting; choose a licence.
- Survibe quarantine: the ZIP stays outside this repository. Prepare the counsel questions in section 10.
- Licence inventory: the nine Connect source repositories (their licences are fetched at crawl time and default to `NOASSERTION`), copied skill text, template assets and the `z-ai-web-dev-sdk` terms.

**Exit:** decisions recorded here; containment confirmed by the owner; the licence inventory lists each asset as permitted, blocked or unknown.

### I1 — Engine command registry and read-only MCP (M6)

- One typed command contract in `lib/`, taking Connect's adapter fields (`inputSchema`, `outputSchema`, `version`, `risk`, `permissions`, `requiresApproval`, `idempotent`, `retryable`, `timeoutMs`, estimated cost) from `src/engine/universal/adapter-registry.ts:27-45,126-144`. Growth OS adds:
  - workspace and business resolved on the server (`lib/access.ts`), never from input;
  - the autonomy level from `lib/policy-engine.ts`;
  - approval bound to an exact input digest and expiry (master plan §11);
  - cost units and quotas from `lib/public-api-runtime.ts`;
  - receipt states: requested, accepted, confirmed, uncertain, failed, cancelled.
- Register only wrappers of existing services first: Atlas lookup and search, Business Case read, dossier and assessment reads. No new behavior.
- Execution goes through `execution_workflows` and `lib/workflow-orchestrator.ts`.
- `/api/mcp` is read-only (`atlas:read`, `cases:read`) and authenticated with the existing public API credentials, quotas and audit events. It has no wildcard CORS, no batches and no write tools. Connect's route structure (`src/app/api/mcp/route.ts`) is a reference only.
- Pairs: `engine-command-registry` (contract validation, scope, idempotency; boundary: unregistered command, write without approval, cross-workspace call) and `engine-mcp-read` (already named in [ENGINE-ATLAS](ENGINE-ATLAS.md)).

**Exit:** the same command is callable from the UI, `/api/v1` and MCP through one authorization path.

### I2 — Studio domain pack and BuildSpec (M7)

- **BuildSpec** contract derived from the Business Case: selection, confirmed identity reference, evidence hash, chosen design, runtime (Node or PHP).
- Import Connect's server-safe catalog (`src/data/module-catalog.ts`: 29 modules, 58 variants), templates (`src/engine/registry.ts`) and the composition audit (`auditModuleComposition`, `src/engine/universal.ts:699-785`) as Studio assets. They are rendered by `lib/site-studio.ts`, `lib/site-renderer.ts` and `lib/client-project-builder.ts`.
- New Atlas node kinds `site-module` and `template`, with status `asset` (not executable).
- Choose one component system per runtime. The Node kit uses Puck (`lib/client-backbone.ts:144`), so Connect's 67 kit modules are ported as Puck components where licence and quality allow. A PHP build keeps refusing modules without a PHP rendering.
- Verification reuses `lib/website-page-checks.ts`, release readiness and the governed managed-site release flow (`app/api/site/releases/route.ts`).
- Connect's media generation (image, video, speech, vision) is re-implemented as AI router tasks with budgets and approval for paid generation. `z-ai-web-dev-sdk` becomes at most one provider, after its terms review.
- The Studio UX in `src/shell/views/*` is a design reference for an Admin Studio view built on Growth OS data and permissions. It is not copied wholesale.
- Pairs: `build-spec` and `studio-catalog`.

**Exit:** for a synthetic confirmed business, brief → BuildSpec → staged site revision → page checks → approved release, with Node and PHP verified separately. The Business Case Build stage can then be marked done only from that receipt.

### I3 — Knowledge registry and Academy seed

- Import `data/playbook.json` (344 entries) and the motion/design skill documents as knowledge-only records. Each record carries source, revision, checksum and SPDX licence. `NOASSERTION` is blocked from customer views and redistribution.
- Crawling and compatibility mapping (`skill-crawler.ts`, `source-extractor.ts`, `compatibility.ts`) run as build-time scripts, never on a request.
- New Atlas node kind `knowledge`, linked to capabilities and packs. Lessons later reference exact Atlas node versions.
- Pair: `knowledge-registry`. Boundary: no knowledge record is executable; unknown licences stay hidden from customers.

**Exit:** knowledge is browsable in Atlas with provenance and has no execution path. I3 can run in parallel with I2.

### I4 — Isolated agent worker (optional, gated by U-4)

Only for bounded coding and analysis on client kit repositories, for example applying a BuildSpec change in staging.

- **Runtime source:** a clean-licensed runtime, or the Survibe runtime only after counsel clears it and the section 4.2 findings are fixed.
- **Placement:** a separate container like `collector/`, called over a queue or HTTP from `execution_workflows`. Never spawned from the app.
- **Isolation:** no host environment; per-job workspace; every tool runs inside the sandbox (including diagnostics, git and MCP); exact argument-vector allowlists; network off by default; CPU, memory and time limits; cancellation kills the process group.
- **Protocol v2 adds:**
  - server-derived workspace and business;
  - `runId` and a command key for idempotency;
  - a deadline and a budget ceiling;
  - an approval reference with the input digest;
  - a trace ID and a `cancel` method.
- **Records:** the worker's events are projected into Growth OS execution events; artifacts go to R2 with hashes.
- **Pair:** `agent-worker-isolation`, with an escape suite: executing a written test file, a planted git hook, symlinks, environment leakage, child processes surviving a timeout, cross-workspace access.

**Exit:** the escape suite passes and one approved staging change carries a receipt.

### I5 — Business operations gaps

These come from the owner's B2B vision and follow the master plan's waves 4–5.

- **One lead record** unifying hosted prospects, research candidates, welcome intake and form leads into the agency sales lifecycle (`lib/agency-sales-contract.ts:13-23`).
- **Contract step:** an agreement artifact plus an acceptance receipt, replacing the bare `contractReference`.
- **Partner and specialist roster** on `delivery_project_grants`.
- **Campaign attribution** on leads.

### I6 — Academy, community and marketplace

These open only after paid-pilot evidence (master plan wave 8).

- **Academy:** paths over Atlas knowledge and capabilities, sandbox projects and assessed portfolio work.
- **Marketplace:** signed packs (existing `module.json`/`contract.json`) with provenance, entitlements (`lib/entitlements.ts`) and billing (`lib/billing.ts`). A third-party submission is never executable until it is reviewed and registered as a command.

### Sequence

```
C0 (M0, push, PR #9, checksums) ──► W0-01/W0-02 + CSV import ──► I1 ──► I2 ──► I5 ──► I6
I0 (owner, parallel)                         engine host (done locally) ─┘   └─► I3 (parallel with I2)
                                             crawler frontier after W0-02; receptionist pilot after U-9
                                             I4 only after U-4 is cleared
```

## 9. Connect harvest map

| Connect source (`488eaa1`) | What it is | Target | Condition |
|---|---|---|---|
| `src/engine/universal/adapter-registry.ts` | Typed adapter contract and validator | Engine command contract (I1) | Rewritten with server-side scope and approval binding |
| `src/app/api/mcp/route.ts` | Stateless MCP pattern | `/api/mcp` read-only (I1) | Authentication, no wildcard CORS, no batches |
| `src/data/module-catalog.ts`, `src/engine/registry.ts` | 29 modules / 58 variants; 23 templates | Studio assets (I2) | Licence of embedded assets; Node and PHP rendering |
| `src/modules/registry.tsx` | 67 client kit modules | Puck components in the Node kit (I2) | Per-module quality and licence review |
| `src/engine/universal.ts:699-785` | Composition audit | Studio checks (I2) | — |
| `src/shell/views/*` | Builder, AI studio, motion lab UX | Admin Studio view (I2) | Reference only |
| `data/playbook.json`, `src/data/playbook-catalog.ts` | 344-entry playbook | Knowledge registry and Academy seed (I3) | Knowledge-only |
| `src/engine/sources.ts` | Nine external skill repositories | Knowledge provenance (I3) | Licence per repository; fix the divergent list in `src/lib/gos/repos.ts` |
| `skill-crawler.ts`, `source-extractor.ts`, `compatibility.ts` | Provenance crawler and reuse decisions | Build-time scripts (I3) | Never request-time |
| `telemetry.ts` | Bounded selection re-weighting | Later, after I1 has data | Workspace/business fields; feedback only by the event owner |
| `/api/ai/*` | Media generation | AI router tasks (I2) | Budgets; approval for paid generation |
| `orchestrator.ts`, Prisma schema, `/api/leads`, `provider.ts` | Keyword pipelines; minimal models; local Ollama | Not imported | Growth OS already has richer equivalents |

## 10. Survibe disposition and counsel questions

| Survibe element | Disposition |
|---|---|
| Router separation, registry object types, verification levels, domain packs | Adopted as vocabulary (U-5), mapped in section 5 |
| "Workflow Kernel owns run state; Event Ledger is authoritative" | Adopted as a principle; the authority is the Growth OS records in [canonical state](CANONICAL-STATE.md) |
| `survibe.runtime.v1` NDJSON protocol | Superseded by the v2 field list in I4 before any use |
| TypeScript client and Connect adapter example | Not used: they target Connect and spawn processes |
| Cairn runtime | Quarantined (U-4) |
| Domain-pack manifest | Merged with pack `module.json`/`contract.json` and Atlas pack nodes |
| Brand system | Owner decision (U-6); "Atlas" is not available |

Questions for qualified counsel before any Cairn-derived code is used or redistributed:

1. Who are the Cairn authors, and is the MIT notice ("Cairn contributors") a valid grant for every file?
2. What do the original `CLEAN_ROOM.md` and `REPO_COMPARISON.md` show, and why does the release denylist name a leaked-source package?
3. Do the permission-mode names and other matching vocabulary indicate copying of protected expression, or only shared terminology?
4. Have the contributors to the Survibe-specific parts assigned their rights?
5. Is "Survibe" clear for software and services in the intended markets?

## 11. Go / no-go gates

Before I1:
- [ ] U-1 to U-5 recorded; M0 merged; W0-01 started.
- [ ] Connect containment confirmed (U-7).

Before the engine host serves any request:
- [ ] An HTTP interface with the public API's signature, nonce and quota rules (R1, built and tested locally on 8 December), and a security review by a second person (open).
- [ ] Reservation settlement (open), and an approval screen for owners and admins (built, tested and committed as `6ebb030` on 9 December, not deployed).
- [ ] A deployment receipt for migration `0082`.

Before a receptionist pilot:
- [ ] U-9 decided; caller disclosure, recording consent and retention confirmed with counsel.
- [ ] Lithuanian accuracy measured on consented recordings; a human handoff tested end to end.

Before I2 ships to a client:
- [ ] Licence inventory complete for every imported asset.
- [ ] Node and PHP build paths pass separately; the release stays governed by approval.
- [ ] Paid media generation runs under a budget and an approval.

Before I4:
- [ ] U-4 cleared by counsel, or a clean-licensed runtime chosen.
- [ ] Escape suite passes; no host environment reaches the worker.

Before a public SaaS, MCP write tools or a marketplace:
- [ ] Master plan wave 8 gates: isolation, abuse, load and cost controls, restore drill, customer lifecycle.
- [ ] MCP write tools only under a separate plan with policy approvals ([ENGINE-ATLAS](ENGINE-ATLAS.md) rule).

## 12. Review packet for other agents

Give each reviewer this document, the external review, the Survibe ZIP, Connect PR #1 and read access to this repository. Ask them to cite exact paths and revisions, to label each point as observed, inferred, recommended or unknown, and to keep blockers apart from later improvements.

| Agent | Question |
|---|---|
| A — Architecture | Is Growth OS as host (U-1) and `execution_workflows` as hosted authority (U-2) right? Should the operator service's command store eventually become the hosted ledger instead? Find any layer this plan maps to the wrong file |
| B — Security | Re-test section 4 independently. Threat-model I1's MCP and command registry and I4's worker. Check the Growth OS public API, approvals and business scope for the same flaw classes |
| C — Website delivery | Is I2's BuildSpec sufficient for the Node (Puck) and PHP kits? Which Connect modules and templates are worth porting, and at what effort? |
| D — Commercial | Does the I-sequence keep the master plan's revenue path (waves 0–4) first? Which I5 gaps block the first paid pilot? |
| E — IP and licensing | Answer section 10's questions as far as the evidence allows; build the section 8 I0 licence inventory |
| F — Academy and marketplace | Design the knowledge-node schema (I3) and a first learning path over real Atlas capabilities; define pack signing and entitlements for I6 |

Required output: up to ten summary points; an evidence table; blockers; improvements before paid release; later opportunities; three next actions with their proving tests; explicit disagreements with this plan, with evidence.

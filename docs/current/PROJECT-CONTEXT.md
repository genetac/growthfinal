# Growth OS — project context

Updated: 15 December 2026. Repository: **genetac/growthfinal**, private. Connected-workspace changes are on review branch `codex/connected-module-workspace` ([draft PR #8](https://github.com/genetac/growthfinal/pull/8)); not deployed or merged by this review.

## Baseline and priorities

The completion-plan work uses the merged Universal Engine expansion at `79b69d4` as its starting revision. The first batch addresses Linux portability and client outbound request handling. `npm run verify:all` runs the local gate and writes a dated receipt. See [validation](VALIDATION.md) for the actual checks and [the bridge record](UE-BRIDGE.md) for runtime behavior and open acceptance gates.

Current application: **1.0.0-rc.40.7-solutions**, imported from private Site version 20/source `f34d442760315a215bcbe840cff7f4fd62b39e55`. The verified GitHub import is `d83fde619a86aeea50abe1ae218c46b9c797462c`; context follow-up `89b4e320f6074c55f8762f4aa99d2897df34c29b` is the pre-cleanup recovery point. Its 1,472 source files matched the prepared snapshot. The older GROWTHOSS repository and hosted runtime are separate.

Focus on standalone Growth OS; derive/polish Scout later. Alma Chaab is the first pilot, not a template whose facts can be copied to other businesses. Discovery must show candidates, persist exact identity confirmation, then run authorized research. Keep ordering/social links separate from owned sites, and unknown evidence separate from measured zero.

The user wants a compact readable dossier, useful free findings, selected client-specific delivery plans, real priced services and dependable website/integration delivery. The longer-term engine connects permitted lead intelligence, own audits, Node/PHP backbones, CRM, messaging, the owner's inbound voice agent, ads and eventual SaaS/API access.

## Reading order

1. This context and [the documentation index](../README.md).
2. The [unified plan v3](integration-plan-v2/Growth-OS-Unified-Integration-Master-Plan.md) for implementation direction.
3. Only the relevant current implementation/review/test guide from the index.

Do not load every verification report or every versioned contract into context. Superseded Markdown is recoverable in Git history. The current [validation guide](VALIDATION.md) owns commands and new verification results.

## Implemented versus proposed

rc40.7 documents 61 solution areas, nine categories, 12 starter sets, selected scope/provider choices, client-safe exports, service-request handoff and imported runtime foundations. Source availability and a catalog entry are not live client verification. Sender currently has a bounded encrypted workspace-admin account-read check; campaign sending, contact sync and SMS are separate implementation work.

The v3 blueprint contains eight disabled workflows, seven unbound connection drafts and ten source-policy descriptors. Its 112 application stress scenarios remain not-run. The [readiness ledger](integration-plan-v2/execution-readiness.json) is a partial source reconciliation and 12-ticket execution graph: 16 capability rows, eight collector groups and 89 static network-surface candidate files. Inventory completeness and release certification remain false. Its first work is W0-01 capability/collector reconciliation, then W0-02 collector repairs. Current Python stealth/error rendering fallback and robots-error allow were observed, not fixed by the planning update. Artifact consistency checks are not application or provider certification. Preserve current [backend/visual review](BACKEND-VISUAL-ALIGNMENT.md), client acceptance and privacy/authorization gates.

## Connect and Survibe integration review (1 December 2026, proposed only)

[The unified platform plan](UNIFIED-PLATFORM-PLAN.md) reviews Connect (`gottogreatgod-cmyk/Connect`, PR #1 head `488eaa1`) and the Survibe Intelligence Starter v0.1.0 ZIP against this repository. It corrects an external review that could not read this repository. No code, dependency, migration or test changed.

- **Recommendation.** Growth OS is the host and control plane of record. Connect is harvested for assets and contracts into M6 (engine command registry, read-only MCP) and M7 (BuildSpec and Studio), not merged or deployed. The Cairn-derived Survibe runtime is quarantined; its architecture vocabulary is adopted.
- **Findings recorded there, all outside this repository:**
  - Connect: unauthenticated MCP and AI endpoints, an open local-port proxy, committed data in a public repository.
  - Survibe: a sandbox bypass with its own example configuration, basename-matched shell allowlists, host-secret inheritance and provenance signals.
- **Naming.** Two systems are called "Universal Engine". New documents call this repository's `universal-engine/` the Operator service.
- **Decision (same day).** Survibe is a separate private repository: one host-neutral engine with Connect as its Web & Growth pack, behind a Host Integration Port. Growth OS remains the host. Its foundation is implemented and tested locally there; nothing is in this repository. The plan's decision update lists the Growth OS side:
  - a host adapter;
  - approval expiry;
  - a per-run cost check;
  - one activity-event append helper.
- **Open.** U-2 and U-4 to U-8 are not decided. Phases I0–I6 are not started here, and M0 plus W0-01/W0-02 stay first. The Growth OS side of the decision is built locally since 8 December (next section).

## Intelligence layer, phase 1 (15 December 2026)

The owner asked that every skill and agent give its results in one shape, to become one intelligence layer that the AI receptionist and other integrations can use. Phase 1 of the [plan](UNIFIED-PLATFORM-PLAN.md#intelligence-layer-proposed-first-slice-built) is built and tested locally on `feature/intelligence-layer`, branched from `feature/engine-atlas` at `0887c84`, the head of pull request #10. It is not pushed, merged or deployed.

- **Format:** `lib/intelligence-result.ts`, `growthfinal-result/1`. A result has:
  - the skill and its version, a scope (workspace, business, subject) and the SHA-256 of the input it read;
  - the AI routes that answered (task, route, provider, model), and the cost as far as it is known: none, unavailable or measured. The AI router records which route answered, not what the call cost, so a result with routes says unavailable;
  - a summary and notes;
  - claims. Each has a label, a value with its display and an optional unit, a certainty, who it is by (rules, ai or person) and its evidence: an exact quote with its position, or a stored record. A person's claim says who confirmed it and when. A missing claim says what would settle it;
  - proposed actions. Each has a namespaced command, its input, one of the engine host's risk classes, and who decides: a person, or the engine host for actions that cost money, publish or destroy;
  - a seal: the SHA-256 of the canonical JSON of everything else, made with the engine host's `digestOf`.
- **Certainties** are the design system's five lines: observed, confirmed, suggested, example and missing. `certaintyLine()` gives the token for each.
- **Rules.** `checkIntelligenceResult` lists every problem. `buildIntelligenceResult` settles a draft before sealing it, and refuses one it cannot settle:
  - an AI route can only suggest. An AI claim marked observed or confirmed becomes a suggestion, with a note saying why;
  - only a named person confirms. A rules claim marked confirmed becomes observed if it has evidence, otherwise suggested;
  - observed needs evidence, and a suggestion needs evidence or a note;
  - a number without evidence becomes missing, and its value is dropped. A person's confirmed number and example data may stand without evidence;
  - a skill only proposes. An action reported as run, approved or done is refused, as are an unknown risk class, a command without a namespace and extra fields such as a receipt;
  - unknown fields, duplicate ids, quotes whose positions do not match their text, and a broken seal are refused.
- **Producers.** Each result is returned beside the existing output, which is unchanged. Nothing is stored, and a result that cannot be built is `null`.
  - **Voice desk** (`lib/voice-desk-result.ts`, skill `voice-desk.reading`). A field is observed when the transcript really has its quoted words. Values the reader assumed or inferred, an unclear menu item, and everything heard by speech to text are suggestions. Other checks, such as a time outside opening hours, are notes on what the caller said. Gaps the checks name are missing, with what settles them. Staff reviews become a person's confirmed or corrected claims. The second AI reading adds suggestions only where it reads something else. A new call proposes the call-back status change, for a person to decide. `GET /api/voice-desk` and every case action return `result` with each case.
  - **Studio planner** (`lib/studio-result.ts`, skill `studio.planner`). It covers what the planner understood and its suggestions, which quote the owner's words or name the catalog's usual set for the business. Catalog prices are observed, citing the catalog record. Totals are suggested sums that list what they add up. The buttons become proposed actions; the lead search is `lead-finder.find`, which writes data, so a person decides. With the AI hint, the understanding is by the AI and stays suggested. `POST /api/studio` returns `result` beside the plan.
  - **Technical QA AI job** (`lib/internal-ai-job-result.ts`, skill `ai-job.technical_qa`). Issues stay suggestions even when the recipe calls them confirmed, and their evidence is limited to the references the job was given. The severity score becomes missing, as a number without evidence. Recommended checks are proposed read-only actions. A failed run is a missing answer. `GET` and `POST /api/internal-ai-jobs` add `result` to Technical QA receipts; receipts of the other nine recipes are unchanged.
- **Small changes to existing code.** The voice desk now saves the second reading's route (id, provider, model) in the case's existing AI column, so no migration was needed. Older cases list that route with empty names. The Studio's AI reason text is a shared constant.
- **PHP:** no change. The PHP runtime has no Studio, voice desk or AI job endpoints.
- **Tests:** pair `intelligence-result`, 23 of 23 ([validation](VALIDATION.md#intelligence-layer-phase-1--15-december-2026)).
- **Not built:**
  - phases 2 to 5 of the plan;
  - a page that shows results with the certainty lines: today they are only in the API responses;
  - storing results, or listing them in one place;
  - results from the other nine AI job recipes, the lead finder, research and the dossier;
  - a PHP equivalent.

  U-9, U-13 and U-14 remain open, and nothing authorizes a live call.

## Survey design system (11 December 2026)

The owner asked for one design for the whole system once Studio, Leads and the Voice desk were connected. It is built and checked locally on `feature/engine-atlas`; it is not pushed or deployed.

- **Idea.** The interface reads like a surveyor's plan, because the product's core promise is telling observed facts, owner confirmations, suggestions, example data and missing evidence apart. One line grammar carries that everywhere: observed is a solid ink line, confirmed a solid green line, suggested a dashed green line, example data a dotted line, missing evidence is hatched, and the evidence itself is marked in yellow.
- **Where it lives.** `app/design-tokens.css` loads before every stylesheet (palette, type scale, radii, focus, line grammar). `app/design-system.css` loads after all of them (element defaults, one focus ring, reduced motion, the certainty classes `.gx-is-observed|confirmed|suggested|example|missing`, the evidence badges `.truth.*`, the shared header, the map grid). Palette: paper `#F2F4F0`, sheet `#FFFFFF`, ink `#16261F`, green `#0B6B4F`, marker `#F5CF4A`, red `#B42318`. Type: Bahnschrift (DIN) for structure, Segoe UI for reading text, Consolas for code. These are local faces: Geist (`next/font/google`) is gone, and no font is downloaded. Other systems fall back to DIN Next or D-DIN if installed, then Helvetica Neue or Arial.
- **Sweep of the existing stylesheets** (all 23 under `app/`): every colour was mapped to a token by its role (text, background or line), hue and lightness. Georgia and the serif stacks became the plan face. The decorative shadows were removed; only floating layers keep one. Radii follow role (4, 8, 12 and pill). Every `text-transform: uppercase` became sentence case. 1,003 font sizes under 12px were raised to 12px, and 68 wide letter-spacing values made for capitals were reset. In 49 components, 136 all-caps labels became sentence case, keeping acronyms and names. 139 arrow glyphs appended to link and button text were removed (110 `↗`, 29 `→`); flow arrows such as "Scan → Review" stay.
- **Shared header.** `app/ui/app-bar.tsx` gives Studio, Leads and the Voice desk one header with the same work-area links (Studio, Leads, Voice desk, Module workspace, Admin); the current area carries the green line. Leads had no navigation before. The header is not shown inside the Studio's embedded Leads and Calls panels, nor on the public client workspace `/app`.
- **Fixes found while checking.**
  - Inside `/app?view=plan`, the welcome page no longer repeats its own brand and Admin link under the frame.
  - Headline phrases are no longer picked out in green italics.
  - On phones, `/app` and `/admin` were 677px wide because the map explorer grid had no column limit. That was already the case before this work; `.at-explorer` now has `minmax(0,1fr)`.
  - The Studio header no longer widens the page on phones.
  - The admin sidebar's three-way area switch has its own row on phones.
- **Test pair** `survey-design-system` (stage 4) guards all of the above.
- **Open.**
  - The `.gx-is-*` classes exist, but so far only the evidence badges and the module map use the grammar. Applying it to research findings, dossiers and lead sources is the next design step.
  - The 16 stand-alone `↗` icons and most middle-dot meta strings are unchanged.
  - Full `npm run lint` fails while Claude worktrees sit under `.claude/worktrees/`, which ESLint does not ignore. The repository itself lints with 0 errors.

## Studio (10 December 2026)

The owner asked for one package that behaves first as an AI agent chat, with every module, the module map and the integrations on the right, so the system helps people choose and connect business solutions. The first slice is built and tested locally on `feature/engine-atlas`. It is not pushed, merged or deployed.

- **Page:** `/studio`, a signed-in workspace path (unlike the public `/app`). Admins reach it from the area switch: User · Admin · Studio. The chat is on the left. The right panel has five tabs:
  - **Map:** the Atlas map, with the focused module's outcome, starting price and Add or Remove.
  - **Solution:** the chosen areas and the foundations added automatically. It shows starting prices for each area, totals by cadence, and the packages that cover two or more chosen areas. It links to the module workspace and the quote request.
  - **Leads:** the lead finder, embedded.
  - **Calls:** the voice desk, embedded (next section).
  - **Work:** open engine approvals, recent lead searches with today's budget, and links to research, the AI router and settings.
  - On narrow screens one side shows at a time, with a Chat/Panel switch.
- **Planner:** `lib/studio-intelligence.ts` is deterministic and reads English and Lithuanian. Accents are folded by `lib/text-fold.ts`, now shared with the lead finder. It reads one message with the current selection and answers with one of these:
  - Suggested modules for a described business. Each is inferred, with its reason and starting price. Nothing is chosen until the person presses Add.
  - A prepared lead search (type, place, country). It only fills the Leads form; the search runs when the person presses Search.
  - How a module connects: what it adds automatically, what needs it and what is often chosen with it.
  - Prices for the selection, as above. Areas sold after a consultation are named. Prices are proposals for a scope review; nothing is charged.
  - Only "add …" and "remove …" messages change the selection. The reply says when a module stays because another choice needs it.
  - A business type remembered from earlier drives suggestions only when the message asks for them.
  - A request to try or test the voice side ("I want to test the voice AI", "Noriu išbandyti skambučių atsiliepimą") opens the Calls panel. Asking its price, adding it or explaining it works as before.
- **Shared selection:** the studio and the module workspace (`/app`) use the same session-storage key, so a selection made in one shows in the other in the same browser session. The conversation is kept in session storage only; the server stores nothing.
- **Optional AI:** with "Use my AI router for unclear requests" ticked, a message the planner did not understand goes to `POST /api/studio`.
  - Only owners and admins may use it; a read-only member gets 403.
  - The endpoint calls the AI router with task class `classification`: JSON, temperature 0, one attempt.
  - The answer is only a hint. Ids the catalog does not know are dropped. It cannot change the selection or override what the planner understood.
  - With no route connected, the planner answers and says so.
- **Tests:** pair `studio-intelligence`, 17 of 17 ([validation](VALIDATION.md#studio--10-december-2026)).
- **Not built:** answers written by a language model (the AI only classifies), server-side conversation history, a confirmed business's dossier in the chat, design generation, the CAD-style workshop editor in the panel, Connect or Survibe commands, and speaking to the chat itself (calls are read in the Calls panel).

## Voice desk, shadow mode (10 December 2026)

The owner asked whether the voice AI layer could be tested. It could not: the receptionist work existed only in the engine's 0.3.0 desk and the VoiceOps snapshot ([compared in the plan](UNIFIED-PLATFORM-PLAN.md#voiceops-and-the-030-voice-desk-compared-8-december)), with no Growth OS page. A first testable slice is now built and tested locally on `feature/engine-atlas`. It is not pushed, merged or deployed. It answers no caller, places no call, sends nothing and books nothing.

- **Pages:** `/voice-desk`, and the **Calls** tab of the Studio. Owners, admins and members who see every business can use it; viewers can read it; members limited to some businesses are refused. It runs in the Node/Workers app only: the PHP client kits have no voice desk.
- **Business profile:** name, kind (restaurant, beauty, trades, automotive, professional or other), time zone, opening hours per day, the largest party taken by phone, and the menu items or services to listen for. At most 20 per workspace. These are owner-entered settings, not facts confirmed from the Business Case.
- **A call comes in** typed by staff, recorded in the browser (up to three minutes), or uploaded (WebM, Ogg, WAV, MP3, M4A, FLAC or AAC, up to 7 MB). The audio type is read from the file's bytes, not from its declared type. A recording goes once to the workspace's speech-to-text route and is not stored: the case keeps the transcript and the recording's SHA-256, size and type. When no route is connected, the route fails or nothing is heard, no case is stored. Until a speech route is connected, Record and Upload are disabled and say where to connect one; typed calls need no route.
- **Speech to text through the AI Router:** a new task class, `transcription`. OpenAI, Groq, Mistral and a custom OpenAI-compatible gateway use `/audio/transcriptions`; Gemini reads the audio inline. A speech-endpoint route takes only that task, and a route saved without tasks gets the text tasks only. A speech route is tested with half a second of silence, and that test is logged as a transcription run. The business name and its menu items or services go with the audio as words to listen for. In the AI Router form a new route starts with the seven text tasks, as before; `transcription` is ticked on purpose, and the form says which providers need a route with only that task. No route is connected in this repository: the owner connects one in AI Router.
- **Reading:** `lib/voice-desk-extract.ts` (`growthfinal-voice-extractor/1`) is deterministic and reads Lithuanian and English. It was written here; it follows the five business kinds of the VoiceOps and 0.3.0 profiles but copies no code from them. It reads:
  - the request: reservation, order, appointment, change, cancellation, question, complaint or call-back;
  - the name, and the phone number, with Lithuanian forms written as +370 and digits said as words;
  - the date: relative days, weekdays (with "kitą"/"next"), and month and day. A day already passed this year moves to next year, with a note;
  - the time: 19.30, 7 pm, "pusė aštuonių", half past and quarter to. A bare hour is settled by the opening hours, with a note;
  - the party size, the menu items with quantities (or the service), and allergy or special-request notes.

  Each value keeps the exact words it came from, highlighted in the transcript. Checks for staff: a missing phone, date, time, party size or items, an unclear item, a date already past, a time outside opening hours, and a party over the limit.
- **Optional second reading by AI:** "Also let my AI router read it" sends the transcript to the `extraction` route. A value is kept only with a quote that is really in the transcript and in the expected format, and the case shows where the two readings differ. The built-in reading stays; staff decide.
- **Review and accuracy:** staff mark each field right, wrong (with the right value) or missed. Reviews are append-only: a database trigger refuses edits. The latest review of each field counts; reviews saved in the same instant count in save order. Accuracy is measured over the key fields (all except notes). The gate is 95%, VoiceOps' critical-field pilot gate, and it is judged only after 50 reviewed calls, a minimum chosen here. Meeting it enables nothing: answering callers would still need U-9 standing approvals, caller disclosure, recording consent and a legal review.
- **Call-back status:** new, called back (with the time) or closed, with a note. Deleting a call erases its transcript, reading and reviews.
- **Records:** migration `0084_voice_desk.sql` adds the profiles, cases and reviews tables and the append-only trigger. The runtime schema creates the three tables without the trigger. The worker gives recording uploads the 30-second read deadline that project archives already had.
- **Tests:** pair `voice-desk`, 16 of 16 ([validation](VALIDATION.md#voice-desk--10-december-2026)). In tests, speech to text is a fetch stub on a loopback route; no provider was called.
- **Not built or not verified:**
  - speech recognition of real callers: no route is connected, and no consented Lithuanian recordings have been measured;
  - recording with a real microphone;
  - telephony, live conversation and speech synthesis;
  - profiles fed from the Business Case;
  - privacy requests and retention timers, staff notifications, and booking into the appointments module;
  - a transcription budget, and transcription as an engine command with a cost and an approval rule: the desk calls the AI Router directly, as the Studio does, and every request is in the router's run log.

  The engine's 0.3.0 desk is not used, and U-14 remains open.

## Lead finder (10 December 2026)

The owner asked for a bulk business finder: choose a business type and an area, get every match with its contact details, see which modules could help each one, and send the right ones to research. It is built and tested locally on `feature/engine-atlas`. It is not pushed, merged or deployed, and it has never run against the live map service or a real website.

- **Page and API:** `/leads` (owners and admins; a member limited to some businesses is refused) and `/api/lead-finder` (`find`, `import`, `decide`, `check`, `promote`; CSV at `/api/lead-finder/export`). Code in `lib/lead-finder*.ts`. Migration `0083_lead_finder.sql`: runs, leads and website checks, with three guard triggers.
- **Sources (U-10):** OpenStreetMap through the public Overpass API (ODbL). Every lead keeps its source URL, licence, attribution and map data time. Owner CSV lists: comma, semicolon or tab, with English and Lithuanian headers. 44 business types in 8 groups, or one custom `key=value` tag. Google Places and Scout are not used.
- **Website check:** only when asked, at most 8 per call and 300 per workspace a day.
  - robots.txt first (RFC 9309). A fetch error reads as disallow: the W0-02 rule, applied to this check only.
  - At least 1 s between requests, or the site's crawl-delay; a delay over 10 s skips the site.
  - The home page only, public addresses only, and no redirects to another site.
  - What the page shows is recorded with its SHA-256 in an append-only receipt.
- **Facts and suggestions stay apart.** Map and list fields are observed facts. The "Could use" module chips are inferred suggestions with their reason. A possible duplicate of a confirmed business is only a flag.
- **Hand-off:** "Send to research" puts the business in the existing discovery approval queue (`pending-approval`, identity key `osm:<type>/<id>`). An owner or admin still confirms it.
- **Tests:** pair `lead-finder`, 19 of 19 ([validation](VALIDATION.md#lead-finder--10-december-2026)).
- **Not built:** sitemap seeding, re-crawl monitoring, conditional requests, R2 snapshots, extraction into `evidence_claims`, official registers and Overpass mirrors. The Scrapling sidecar repair (W0-02 itself) stays open.

## Furniture workshop pack, W1 (9 December 2026, committed locally as `d1df21a`)

The owner directed the Workshop OS intelligence (Connect's [master plan](https://github.com/gottogreatgod-cmyk/Connect/blob/feat/workshop-terminal-foundation/docs/WORKSHOP-OS-MASTER-PLAN.md) and the Lithuanian cabinet configurator `Baldu-projektuokle-shop-ready-v1.0.html`) into this repository, and asked for easier size changes from the 3D view. W1 is built, tested and committed locally on `feature/engine-atlas`; it is not pushed, merged or deployed. The [platform plan](UNIFIED-PLATFORM-PLAN.md#workshop-os-in-growthfinal-9-december-2026) has the design, the stage-by-stage check against the master plan and the next steps.

- **Code:** client module pack `workshop` (Node and PHP twin) with solution `furniture-workshop`, industry starter `furniture`, wave W3 and a runbook card. Commands `import-project` and `resize-module`; nine read views; append-only revisions with input and result hashes.
- **Tests:** pairs `workshop-node` (7) and `workshop-php` (2 parity runs). Three completed pairs and two kept tests were revised for the 62nd catalog area, with new receipts and ledger revisions ([validation](VALIDATION.md#furniture-workshop-pack-w1--9-december-2026)). The current stage passes apart from the two Growth Rules tests (`ast-grep` is not installed), and the regression suite passes.
- **Type fix (10 December):** `npm run typecheck` failed on `store.ts`, because `largestOffcut` was typed as `never`. A type annotation fixed it during the studio change; the stripped JavaScript is the same. The generated kits embed the source, so they were regenerated: only the pack's SHA-256 changed, and its version stays 1.0.0 because W1 was never released ([validation](VALIDATION.md#studio--10-december-2026)).
- **Not built:** the 3D workspace (W2, proposed next), quotes, edge banding, catalogs, offcut stock, DXF, CNC, production links and workshop MCP tools. The release manifests were re-frozen on 14 December, after a full local validation run on `169c31e` ([validation](VALIDATION.md#full-local-validation-after-the-design-system-and-release-manifests--14-december-2026)).

## Engine host (8 December 2026, `feature/engine-atlas` @ `62cebeb`)

Growth OS now implements the production side of the engine's Host Integration Port v1, as shipped in Survibe Connect 0.3.0. It is committed as `62cebeb` and pushed on `feature/engine-atlas`; the branch's pull request, [#10](https://github.com/genetac/growthfinal/pull/10), was opened on 14 December. It is not merged or deployed. Its HTTP interface (R1, `/api/v1/engine`) was built, tested and committed as `ac49b6d` on the same branch later that day, then pushed with the re-frozen release manifests. On 9 December the approval screen, where people decide the engine's approval requests, was built, tested and committed as `6ebb030`, then pushed. The [unified platform plan](UNIFIED-PLATFORM-PLAN.md#review-update-8-december-2026) has the details, the limits and the audit of the same day, [R1](UNIFIED-PLATFORM-PLAN.md#workshop-os-and-the-tool-router-proposed) the interface and the [approval screen](UNIFIED-PLATFORM-PLAN.md#approval-screen-9-december-2026) its own section.

- **Code:**
  - `lib/engine-host-port.ts`: the port contract, copied with its source hashes.
  - `lib/engine-host.ts`: `GrowthfinalEngineHost` and `setEngineBudget`.
  - `lib/activity-log.ts`: the shared append helper for activity events.
  - `lib/engine-host-api.ts` and `app/api/v1/engine/` (R1): twelve routes over the public API wrappers, reads with `actions:read` and signed, idempotent writes with `actions:execute`. No route decides approvals, opens secrets or runs plans, and `lib/request-auth-policy.ts` lets only these twelve method and path pairs through on a credential.
  - The approval screen (9 December, `6ebb030`): `lib/engine-approvals.ts`, `app/api/engine-approvals/route.ts` and the admin view `/admin?view=approvals` (`app/admin/engine-approvals-panel.tsx`, `app/admin/engine-approvals-workspace.tsx`), listed under Configuration & tools. Every role sees the requests of the businesses it may access. The owner, or an admin covering the business, approves or rejects after a confirmation step, with an optional note. Each decision is bound to the person's current workspace and the input digest shown, is recorded under the person's verified email and goes through the host's `decideApproval`.
- **Records:** migration `0082_engine_host` adds five tables (approvals, budgets, budget reservations, runs, artifacts) and three guard triggers. The tables are also in `db/schema.ts` and the runtime schema. Request handling applies the runtime schema only in local legacy-bootstrap mode, so a local database needs `npm run local:migrate`; until then the approval screen answers 503 with that hint.
- **Rules:**
  - Identity comes only from a live API credential, and the scope is re-derived from the database on every call.
  - Approvals are bound to the scope, the requesting credential, the command version and the exact input digest. They expire and are decided once, by the owner or an admin covering the business.
  - Per-run and monthly budgets, with idempotent reservations.
  - Runs are idempotent, checked against their approvals again before each write node, and executed once in dependency order.
  - Artifacts are JSON with a SHA-256. Secrets are only `ai:<provider>` from the workspace vault.
- **Tests:** pair `engine-host-port` holds the engine's 13 conformance cases and 23 Growth OS cases. The kept tests `d1-migration-chain` and `d1-upgrade-transition` were revised for `0082`. Results are in [validation](VALIDATION.md#engine-host--8-december-2026). Pair `engine-http` runs 11 of the conformance cases over HTTP (not the two about secrets, which no route serves) and 13 interface cases ([validation](VALIDATION.md#engine-http-interface-r1--8-december-2026)). Pair `engine-approvals` holds the approval screen's 11 tests ([validation](VALIDATION.md#engine-approval-screen--9-december-2026)).
- **Not built:**
  - the read-only MCP (I1), and running queued plans over HTTP;
  - the engine-side adapter in Survibe that would call `/api/v1/engine`;
  - human sessions as principals (people decide approvals on the screen, but only API credentials act);
  - reservation settlement;
  - notifying owners of new approval requests: the screen shows them only when opened;
  - projection into `execution_workflows` (U-2);
  - moving the roughly 20 direct `activity_events` inserts onto the helper.
- **Owner decisions:**
  - U-3 is open again, because 0.3.0 ships the engine inside the Connect tree.
  - New: U-9 (standing approvals for live channels such as a receptionist) and U-10 (discovery data sources).
  - New, from the VoiceOps and Workshop OS reviews: U-11 (identity authority), U-12 (Connect's role), U-13 (one router) and U-14 (receptionist base), in the [unified plan](UNIFIED-PLATFORM-PLAN.md#7-decisions-proposed-awaiting-the-owner).
  - C0 comes before further feature work: merge PR #8, open this branch's pull request and reconcile PR #9. This branch was pushed on 8 December, and its release manifests were re-frozen the same day after a full local run of validation gates 3 to 8 ([validation](VALIDATION.md#full-local-validation-and-release-manifests--8-december-2026)). Re-freezing stays a deliberate release step; CI only verifies the manifests. After the R1 commit (`ac49b6d`) they were re-frozen again, following another full local run of gates 2 to 8 ([validation](VALIDATION.md#full-local-validation-after-r1-and-release-manifests--8-december-2026)). After the approval screen commit (`6ebb030`, 9 December) they were re-frozen once more, following a full local run of gates 2 to 8 on that commit ([validation](VALIDATION.md#full-local-validation-after-the-approval-screen-and-release-manifests--9-december-2026)). On 14 December the branch's pull request was opened as [#10](https://github.com/genetac/growthfinal/pull/10), and after the design system commit (`169c31e`) the manifests were re-frozen again, following a full local run of gates 2 to 8 on that commit ([validation](VALIDATION.md#full-local-validation-after-the-design-system-and-release-manifests--14-december-2026)). The pull request's first hosted run did not start: GitHub reported the account locked over a billing issue.

## Security hardening, phase 2 (1 December 2026, branch `feature/engine-atlas`)

This phase follows the full system audit. It is implemented and verified locally, not on a hosted deployment. Operating details are in the [engine operations and security reference](ENGINE-INTEGRITY-RELEASE.md#security-controls-phase-2-hardening-1-december-2026).

- **Security headers and CSP** (`lib/security-headers.ts`, `worker/index.ts`, `public/_headers`). Every response gets the base headers. Rendered pages get a per-request nonce CSP without inline scripts. HSTS is sent on hosted HTTPS only. Pair: `security-headers`.
- **Public-form protection** (`lib/public-write-guard.ts`, migration `0081_security_hardening`):
  - Unauthenticated writes are rate limited per client without storing addresses.
  - Intake, website check, orders and plan requests show Cloudflare Turnstile once its keys are configured. The worker verifies the token and fails closed.
  - Pair: `public-write-guard`.
- **Vault key rotation** (`lib/credential-vault.ts`, `lib/credential-rotation.ts`). Values carry a key id. Previous keys still decrypt. An owner-run rotation re-encrypts every stored encrypted column. Pair: `vault-rotation`.
- **Tamper-evident activity log** (`lib/activity-seal.ts`, migration 0081). Events are append-only and sealed in hash-chained batches by the scheduled task. Verification names the first broken seal. Pair: `activity-seal`.
- **Owner route** `/api/security`: status, rotation and sealing, for the unrestricted owner only.

**Still open from the audit:**

- MFA and passkeys: a Cloudflare Access policy setting, not code; nothing here can confirm it.
- Turnstile keys: not configured anywhere yet.
- An external copy of the latest seal hash.
- A security screen in Admin.
- AI isolation of untrusted text.
- The Growth Shield scanner.
- Hosted proof: CI startup, a live receipt and a restore drill.

The client demo frame's own meta CSP blocks one demo image (`seed/proto-7.webp`). This was already the case before this phase and was left unchanged.

## Engine, Atlas and Business Case (30 November 2026, branch `feature/engine-atlas`)

The direction is one connected engine: Discover → Confirm → Research → Assess → Propose → Build. It runs on a persisted Business Case, one generated Atlas graph and one Engine command layer, shared by the UI, `/api/v1` and a read-only MCP endpoint. The full roadmap (M0–M7) and the graph schema are in [ENGINE-ATLAS.md](ENGINE-ATLAS.md).

**Implemented: M1 (Atlas graph).** `scripts/build-atlas.mjs` generates `lib/atlas.generated.ts` from the catalog, scopes, contracts, kit coverage, pack metadata, backbone, bindings, merged relations, proposed prices, journeys, AI drafting recipes and designs. Only labels and the AI-skill mapping in `lib/atlas-labels.ts` are hand-maintained. The graph has:

- **184 nodes:** 61 capabilities, 60 packs, 23 kit modules, 13 connections, 8 providers, 6 journeys, 10 drafting aids and 3 designs.
- **404 edges.** Its 141 capability relations equal `lib/module-connections.ts`.

`lib/atlas.ts` provides lookup, search, prerequisite closure (equal to `compileSolutionScope` for all 61 capabilities), a dry-run build preview on `compileClientBackbone`, full-kit recommendations and a customer view without internal paths. `npm run verify:atlas` refuses a stale graph and runs in `verify:all` and CI Gate 5. Pair: `atlas-graph`.

**Implemented: M2 (shared Atlas workspace).** One set of Atlas components (`app/atlas/`) on one view model (`lib/atlas-workspace.ts`) replaces `ModuleNodeMap`, which is deleted. Every module surface uses it:

- **User `/app` and Admin `?view=modules`:** step 01 shows Map, Connect, Building blocks (Admin: Packs) and, for Admin only, Plan. The existing inspector stays the shared drawer.
- **Admin project maps and the example map** (`ArchitectureMap`): the same map, limited to the project's areas and marked kit foundation / proposed / requested, with relationship labels, built-from blocks, connections and the full kit.
- **The customer scope map** in My plan.

One selection drives all of them. The map, Connect, the inspector, step 03 build review and the priced-intake handoff read the same explicit list from the existing session draft. Areas added automatically cannot be unticked. "Already in place" marks are kept per draft; they are not priced again and stay unverified.

The full kit (`AtlasKit`) appears in Connect, the build review and project maps. It shows:

- automatic prerequisites with their reason;
- needs, unless already in place;
- included scope and suggested partners;
- connections and providers;
- inputs to prepare and journeys;
- the proposed EUR total;
- the twelve-line intake fit and build blockers.

**Map additions:** status badges (kit/pack/partial/service/none), labelled edge kinds, a journey overlay, zoom, industry starters and the scan-evidence dots.

**Admin only:** the compiled package (kit modules, admin menu, connections, inputs before generation). The Plan view comes from `docs/current/ENGINE-ROADMAP.json` through `scripts/build-engine-roadmap.mjs`; a milestone is ticked only by a passing receipt, and `verify:atlas` fails when a new receipt leaves the roadmap stale.

**Customer view:** no internal notes, source paths, admin endpoints or drafting aids. Pair: `atlas-workspace`.

**Implemented: M3 (Business Case).** Migration `0080_business_cases` adds two tables:

- `business_cases`: one per business per workspace. It holds the selection (chosen and "already in place"), runtime, direction, and references to the recorded assessment and proposal artifacts, each with the evidence hash and confirmed-identity reference it was made from.
- `business_case_events`: append-only receipts.

The tables are also in `db/schema.ts` and `db/runtime-schema.ts`.

**Store and API.** `lib/business-case.ts` runs four commands: `open`, `save-selection`, `record-assessment` and `record-proposal`.

- Each command bumps the revision and writes its receipt in one atomic batch.
- A stale revision is refused with 409.
- Assessments and proposals are stored as versioned `website-assessment` and `module-proposal` analysis artifacts.
- Recording either needs a confirmed identity; a proposal also needs a selection.

`/api/business-cases` (GET one or list, POST a command) checks the workspace role and member business scope first.

**Stages.** `lib/business-case-model.ts` derives the six stage states (Discover → Confirm → Research → Assess → Propose → Build) only from saved records: the business row, the confirmed research request, evidence claims, a running or failed research job, and the recorded artifacts.

- A recorded result turns **stale** when evidence, identity or (for proposals) the selection changes.
- **Details only** completes Assess without claiming a scan.
- Build is never marked done yet.

**UI.** The **Case bar** (`app/ui/case-bar.tsx`) sits under the growth stages in Admin (business library, research, dossier, module map) for the business in focus. Its steps and **Next step** open the existing screens.

In Admin the module workspace with a business:

- opens the case;
- adopts its saved selection (the session draft is only a cache);
- autosaves changes through a serialized queue;
- records an assessment when a website plan is ready (not when collection was unavailable);
- has **Save as proposal**.

Both surfaces stay in step through one browser event. Pair: `business-case`.

**Still open.** M0's GitHub merge of `codex/connected-module-workspace` is not done. M4–M7 are proposed: the category sweep, evidence-cited proposals, the read-only MCP and the BuildSpec.

M3 limits:

- User `/app` (no saved business) still keeps its selection in session storage.
- The Admin navigation was not regrouped into "Case steps" and "Workspace".
- An assessment summary is reported by the workspace UI and marked as not verified server-side.
- An artifact written just before a refused revision stays unreferenced.

The client bundle includes the generated graph (about 370 KB before compression), including pack notes that the earlier pack metadata already shipped. The customer view hides them, but they are not removed from the bundle. Recommendations are proposals and do not change prices, quotes or approvals.

## Connected User/Admin workspace and website review (8–9 November 2026)

There are two primary areas: **User `/app`** and **Admin `/admin`**. The root opens User; `/welcome` redirects into User → My plan & delivery while preserving existing offer parameters. Older operator `/app?view=…` links redirect to protected Admin. Only exact GET/HEAD `/app` is public, serving catalog and customer presentation; operational APIs and Admin remain workspace-authorized. The exact POST `/api/website-assessment/public` is capability-authorized by an active existing client invitation; the private assessment route still checks workspace/project permission.

Both areas use a shared **62-capability module map**, grouped into nine families. The 61 generated backend packs are a different inventory: one capability can use several packs or a service workflow. Search, family/selected filters and a readable List view complement the scrollable map. Selecting a node opens Purpose, Connections, Example and Verify. Required and optional relationships come from the catalog and delivery scopes; lines describe the proposed design, not live connectivity. The inspector states what is required and what depends on the selected module. Isolated Alma Chaab kit screens demonstrate existing UI; packs without a screen use clearly labelled illustrative workflow steps from their source metadata. Neither proves client acceptance.

The three steps are **Explore & connect → Assess your website → Review the build**. Requested module IDs survive navigation within the same browser tab; required catalog prerequisites are added automatically. The build review shows Node/PHP choices, adapter blockers, setup inputs, implementation order and acceptance criteria. Its JSON export is a proposed configuration, not an installation. “Review client scope” transfers the requested IDs into the existing priced client selection; that flow still enforces its 12-selection limit and explains larger selections. No price, quote, order, identity or approval is silently changed.

The graph now includes all explicit catalog recommendations as well as required and scoped relationships: **141 directional relationships** across 61 capabilities. Four previously omitted recommendations (esign/intake, voice/AI budgets, classes/appointments, memberships/portal) are visible. The source inventory indexes **11 literal read-model bindings** in 60 backend packs: five appear between capabilities and six within a grouped capability. These are source references, not 11 live integrations or a complete inventory of every event/provider path. The Connections inspector exposes internal bindings; Verify shows separate Node/PHP support notes. `npm run verify:module-connections` checks source paths, known backend IDs, declared graph coverage and generated binding freshness; the per-capability inventory is in [MODULE-AUDIT.json](MODULE-AUDIT.json).

Website plans include goal- and evidence-based **proposed business journeys**, such as enquiry → CRM → follow-up, booking → confirmation, and eligible customer → approved marketing → return visit. Restaurant booking proposals use table reservations; field-job proposals require a relevant business type. Client-reported existing capabilities remain distinct from scan evidence and should be retained after compatibility review. Each journey exposes inspectable module steps, scope status, trigger, intended result, an unmeasured success metric, activation checks and a proposed 90-day sequence. No invented revenue/traffic target or active workflow is asserted.

**Connection guide**, **Guided configuration**, and **Implementation & care** are selectable delivery preferences in assessment/build review. Guidance explains authority, mappings, permissions, consent, duplicate handling, retries, uncertain outcomes, costs, testing and recovery. They are separately agreed scope options, not newly activated prices or provider services; included work must not be charged twice. Full HTML proposals include these explanations; module JSON drafts include the growth context/support preference without internal source paths. The existing priced intake receives selected capability IDs only: attach the exported assessment and agree connection work with the professional; the new preference does not silently become a contract line item.

Admin groups projects, saved businesses, research and CRM under the main navigation, with configuration and diagnostics in a secondary disclosure. A dossier has **Assess website & plan modules**, prefilled from its recorded public identity; this does not auto-confirm ownership or start collection. A project's map shows all selected modules and their declared relationships without the old six-module page limit. Save proposed project selections through the existing authorized project workflow; the standalone map's selection and scan are not automatically persisted to a client record.

The website assessment accepts a public URL or a source ZIP. URL assessment requires either workspace/project work permission or an active client invitation, plus the configured collector. Invitation scans derive workspace and portal from the validated capability, accept only URL/token, and reserve a persistent atomic allowance before egress (6 per portal/hour, 30 per workspace/hour). Reservations store portal ID and timestamp, not the URL, page text or token. Migration `0079_public_website_review_budget.sql` adds a partial index to the existing activity ledger. Invitation navigation preserves its offer token; expired invitations fail closed. The public endpoint never grants workspace access or persists a business/plan. It inspects the homepage and up to three same-origin pages, with bounded HTML, request counts and a deadline; failed secondary pages retain a partial result. It does not execute site JavaScript. Each URL assessment produces two switchable drafts from the same observations: **Improve website visibility**, preserving the existing site, and **Rebuild the website with Growthfinal**, planning staging, URL preservation, workflow tests and cutover. The Google Maps missing-link checkbox is an operator report, not a verified listing finding. Liuksas is an example from the requirements, never a seeded client or default proposal.

ZIP assessment stays in the browser. It inspects first-party paths, allowlisted module declarations and up to 12 static HTML pages (512 KiB per page, 3 MiB total markup). The archive is bounded to 25 MiB, 5,000 entries and 150 MiB declared expanded size; source is never run. Samples, tests, vendor code and documentation are excluded from feature inference. The separate private project archive store is still available. Source-only applications can reveal declarations/routes but cannot supply rendered page checks.

All 61 areas receive an assessment: observed gaps, declared build modules, detected evidence, checked page elements or not checked. A declaration is not proof of installation, and absence of a public signal is not proof that a private workflow is missing. Proposed work retains existing source/workflows for review and associates actual page gaps with concrete remediation and rechecks. Unselected capabilities form an evidence inventory instead of another complete sales proposal. The client HTML redacts internal archive paths.

The provisional website score is **passed static checks ÷ completed static checks × 100**, with pages, individual results, sources and the formula shown. It does not estimate traffic, ranking, revenue, performance or full accessibility. A source-only ZIP or failed collection has **Not measured**, while explicitly requested preliminary plans can still use supplied business details/goals. Dossier dimensions also retain unknown/null instead of inventing `0/100`; a measured zero stays zero.

The collector repairs Node's DNS lookup callback shape for family auto-selection, retaining the validated address pin and rejection of any private DNS answer. Identity/gzip/deflate/Brotli responses have separate encoded and decoded byte bounds. Safe diagnostic codes distinguish setup, authentication, DNS, TLS, timeout and size failures. Use the local launcher; starting Vite alone does not start the collector. The client-only SHA-256 version fingerprint also works on plain HTTP preview hosts; request signing/authentication still use the original Web Crypto implementation.

This remains a reviewable implementation. Windows, real website collection, authenticated Admin journeys, actual Node/PHP client installations, provider ownership and client acceptance need their separate verification. See [validation](VALIDATION.md) and [Windows manual checks](../../WINDOWS_START_HERE.md).

## Research-to-proposal continuation (9–12 November 2026)

Admin now presents three connected stages: **Find businesses → Analyze evidence → Plan the connected business**. Area results support selecting up to ten observed businesses and explicitly confirming that subset. Each confirmation uses the existing server identity/permission/revision gates and creates its own durable research job; the client stops at the first failed or uncertain acknowledgement. Surface listing counts remain bounded and do not imply exhaustive category coverage.

The dossier's **Use this research to plan modules** link retains the exact business ID. The planner can read a filtered, read-only projection from the existing authorized dossier API. It reuses current, same-site public page observations and, when the compiler and source terms permit, the existing SEO/GEO technical/local/article plans and keyword ideas. It starts no crawl merely by loading a plan. Expired/restricted source records and unbound derived claims are withheld. Free URL/ZIP assessments use the same local keyword opportunity compiler and page-intent grouping, together with bounded text-only titles, headings, navigation and word counts. Opportunity scores remain heuristics; no search-volume, ranking or revenue facts are invented.

Clients, creators or authorized workers can supply services, audiences, priorities and constraints alongside explicit goals. Attribution does not change permissions. The proposal shows source structure, page groups, supporting article briefs, internal links, related capabilities and the existing individual growth journeys. An explicit feature-enrichment choice adds selected capabilities to the existing-site visibility plan without turning it into a rebuild; visibility-only remains the default. HTML exports include those inputs/findings with ZIP paths redacted. Linked business module selections use separate session keys; the explicit client-scope handoff preserves the existing selection workflow. Full briefs/assessment exports are still separate from accepted contract line items. Both proposal-direction controls keep the displayed version aligned with the map. The chosen Node/PHP build-review target survives map navigation and is recorded in the schema-3 module draft, alongside the assessment direction/version and the distinction between assessment suggestions and the final chosen scope.

The proposal includes an isolated interactive customer/staff example for selected booking, ordering and enquiry workflows: submission, duplicate handling, pending queue, accept/decline, customer status, role differences and owner content editing when Visual editor is selected. It uses observed text, never executes uploaded HTML and never invokes a live operational/provider endpoint. This is a presentation model, not proof of the actual client installation's transactions, payment, delivery or capacity handling.

Native PHP is now available for the Linux validation environment via verified official Ubuntu packages in a separate workspace prefix. The prior 176 failures were prerequisites, not 176 demonstrated module defects. `npm run verify:php` checks the CLI version/extensions, and the test runner performs this admission before PHP-dependent selections. The two missing historical F-03 captures remain explicit gaps, never fabricated from current code. See the current [validation record](VALIDATION.md) for final results and browser/host limits.

## Module packs on Node and PHP (4 November 2026)

38 module packs live in `client-runtime-adapters/modules/<id>/`. Each pack has `module.json`, a Node `store.ts`/`api.ts`, and a PHP twin in `php/Pack.php`. They share kernels in `client-runtime-adapters/kernel/node/` and `kernel/php/`. `scripts/generate-client-module-packs.mjs` produces the generated sources and each pack's `contract.json` (permission, command field lists, owner gating, public routes, UI schema and queue configuration) from the Node API, so PHP enforces the same declaration. The client builder installs Node packs into Node kits, and the PHP kernel, pack folders and routes into PHP kits. It refuses a PHP build for any pack without a twin.

PHP parity is a tested claim, not an assumption: `tests/helpers/php-parity.mjs` and `php-pack-harness.php` run one script of requests, direct store calls, signed webhooks and scripted provider responses against both runtimes and compare normalized answers, stored rows and outbound requests. This is controlled local verification. The original 4 November parity record did not exercise a real host, provider account, PHP 8.1 or Linux. Later Linux PHP 8.3.6 runs are recorded separately in [validation](VALIDATION.md); they do not close intended-host/provider acceptance. Intake and appointments keep their standalone Node sources and bespoke pages, now built on the kernel's `ScopedStore` and `ModuleError`; since 4 November their PHP twins in `client-runtime-adapters/standalone/php/` run on the PHP module kernel with the same routes, tables and pages, checked by `tests/helpers/standalone-parity.mjs` against the Node routes (pairs `intake-php`, `appointments-php`).

Audit fixes of 4 November (pair `audit-p0-fixes`, both runtimes): complete messaging exports, uncapped caller erasure, staff-only booking of members-only classes until member sign-in exists, no automatic retry of ambiguous SMS outcomes, exact SMS segments, safe-integer money totals and streaming-bounded webhook bodies. `npm run typecheck` is green: `tsconfig.json` maps the kit `@/lib` aliases to the type-only `client-runtime-adapters/standalone/kit-host-contract.ts`. The P1 audit items were fixed the same day:
- `lib/solution-catalog.ts` separates `requires` (added automatically) from `recommends` (suggested only).
- Packs declare `partialSolutions`, so a slice keeps the service's own delivery type.
- `ScopedStore.integration(module, view)` makes an optional read follow the client's enabled modules. Kits register their module guard with it.
- The kernel-owned `growth_stock_holds` ledger connects the online store with inventory when inventory is the stock authority.
- `growth_payment_status_v1` lets the store reconcile paid payment requests.

What remains is listed in the [delivery plan](GROWTH-OS-DELIVERY-PLAN.md).

## Expansion capabilities and the Universal Engine (5 November 2026, branch `feature/universal-engine-expansion`)

- The Universal Engine review package is imported as the isolated operator-side component `universal-engine/` (own package, excluded from the root typecheck, never in client kits; pair `universal-engine-component`). Its Windows defects are repaired.
- The kernel now has an **evidence-workflow service** (`kernel/node/workflow.ts`, `kernel/php/Workflow.php`). It runs a pack's language-neutral workflow contract and handles evidence verified by another person, validity windows, revocation, the independent-actor rule, append-only history, and care findings that only a passing check closes. `contract.json` carries the workflow contract to PHP.
- **cash-flow** is the first of the 22 capabilities rebuilt as a native pack (39 packs now), end to end on Node and PHP (pair `cash-flow`). It is provisional and mapped as a partial slice of the accounting solution.
- Batch 1 adds **tax-workspace, fx-exposure, risk-register and policy-register** (43 packs) on the kernel's record-workflow layer, which handles typed records, edits before the workflow starts, export, erasure and the console (pair `expansion-batch-1`).
- Batch 2 adds **security-events, compliance-workspace, contract-lifecycle, dispute-casework and continuity** (48 packs; pair `expansion-batch-2`).
- Batch 3 adds **recruiting, staff-feedback, goals-feedback, sustainability-records and trade-watch** (53 packs; pair `expansion-batch-3`).
- Batch 4 adds the linked capabilities **spend-control, order-operations, delivery-quality, process-insights, supplier-management, logistics and demand-planning** (60 packs; pair `expansion-batch-4`). They read expenses, online store, field service and inventory through versioned views and never write to them.
- **UE Bridge v0.1** ([bridge record](UE-BRIDGE.md), pair `ue-bridge`). LOCAL, CONNECTED and refused UE_MANAGED modes; a kernel outbox written with each care finding (Node and PHP); cron delivery with leases and backoff; engine-side alerts with separate acknowledgement and resolution; token-derived business scope; outage, duplicate and two-business isolation checks.
- **Alerts screen and email** (pair `ue-alert-email`). The engine console lists alerts and lets a person acknowledge and resolve them; managers choose email recipients; the worker sends alert emails over TLS SMTP. Checked in a browser locally; no real mail provider yet.
- **Escalation and webhook** (pair `ue-alert-escalation`). Businesses pick an operator-defined, signed webhook target and an escalation window; an alert nobody acknowledges in time escalates once by email and webhook. Checked locally only; no real receiver yet.
- **Installation health** (pair `ue-health`). Kits send a counts-and-times health snapshot after each cron run; the engine shows five separate health dimensions (UE service, provider API, resources, application, data integrity) without a single overall status. Provider API and data integrity are honestly reported as not configured / unknown. Checked locally only.
- **Health alerts** (pair `ue-health-alerts`). Health problems and missing reports open one routed alert per incident (email, webhook, escalation), marked healthy again when the installation recovers; people still acknowledge and resolve. Checked locally only.
- **Installation setup** (pair `ue-installations`). Administrators register each site in the engine console, get its token and settings once, rotate with an overlap and revoke; a registered token can only speak for its own installation. Checked locally only.
- **Expiry reminders** (pair `ue-expiry-reminders`). Credential alerts 14 days before and at token expiry, routed like other alerts and settled by rotation or revocation. The engine worker's own token still needs operator renewal. Checked locally only.
- **Worker heartbeat** (pair `ue-worker-heartbeat`). The engine worker records liveness and its token expiry; the health view and public `/health` show a stopped worker or an expiring worker token. An external uptime monitor is still needed to alert when the worker stops. Checked locally only.
- **All 22 capabilities now exist as native packs.** They are verified locally only and remain provisional: no independent review, browser walk-through, real host, PHP 8.1/Linux run or client acceptance yet. Open gaps: inventory posting of supplier receipts, and a local-till link. Status, ownership and evidence per capability: [expansion record](EXPANSION-CAPABILITY-RECORD.md).

## Layer-by-layer module review (3 November 2026)

The user's [61-area runbook](MODULE-IMPLEMENTATION-RUNBOOK.md) is preserved as a historical snapshot; its "current queue" describes the time it was written. The module implementation library now separates each card into scope, data, behavior, security, Node, PHP, optional connections, design binding, tests and operations. The original standalone result, three build steps and critical proof remain visible. The ten categories are an inspection framework, not evidence that 610 checks passed or that every backend exists.

In a project, authorized operators can append an observation for a specific layer, runtime, exact build/configuration and environment with a receipt, actual result, owner and exceptions. Plans, catalog and business identity are versioned/scoped; changed versions or identity show as stale and due rechecks remain visible. Node and PHP are independent. A result is an operator record: it neither matches the running build automatically nor replaces module qualification and client acceptance. Real intended-runtime and provider results require confirmed business identity. The event history view is limited to the latest 1,000 records and warns when truncated.

Only the Node CRM and intake slices are marked as controlled slices in this restored checkpoint. Earlier intake work was copied from the separate dirty checkout, and its generated source was refreshed; the original checkout remains untouched. Later local appointment and catalogue drafts were lost when the scratch checkout reverted and could not be recovered. At the recovery checkpoint GitHub draft PR #5 was at `06104557c6a88512765a6f231889808cd80b0d74`; automatic review blocked an earlier attempted inventory upload despite user approval. Check current GitHub state separately. See [validation](VALIDATION.md) for fixture and host limits.

## Customer value engine (28 October 2026)

Loyalty, member tiers, refer-a-friend, customer contacts, consent, approvals, retention, reward wording, newsletter e-mails (KIT-CRM-2) and hand-configured mail services use the engine in [`engagement/`](../../engagement/README.md) (v0.8.0, a normal folder of this repository) in both client runtimes (adapter 4 kits). Growth OS drafts, approves and signs per-business program files from the Module map. Tiers and referrals have kit implementations; the hosted product and legal review remain open. Newsletters are off until a client's owner switches them on and have not been tried against a real mail provider. Read [the engine guide](ENGAGEMENT-ENGINE.md) for the detailed boundaries.

On 2 November the generated-client builder gained a standalone CRM contact directory, a basic Node-only sales pipeline and separate CRM/loyalty selection. The engine and shared infrastructure still ship inside the kit; module guards control access rather than physically removing other source. Generic loyalty stays off until an approved signed program is imported. Node/SQLite fixture checks and source-kit assembly passed; PHP execution, real provider, actual-host and end-to-end client acceptance remain open. PHP pipeline parity, full real-host execution and other module implementations remain open. Other modules are not thereby certified as independently buildable. See the [current module backlog](MODULE-IMPLEMENTATION-BACKLOG.md) and [validation](VALIDATION.md).

The next draft increment repairs Node access export and erasure across tenant-scoped chains of merged contacts, including funded/closed accounts, historical consent and retained alias identifiers. The engagement export runs in a transaction so a concurrent merge or erasure cannot split its reads across states. The equivalent PHP source and native contract are written but have not run in the current environment, so PHP parity is not yet established. Generated CRM/loyalty source receives the repaired engine through a digest-checked overlay; a missing or unexpected engine source stops generation. The original reference archives and existing installations are not updated by this overlay. Direct identifiers in the engagement contact family are removed on erasure, but legacy links, free-text records, provider data, other databases and backups need their own privacy/retention work. Generated packages record the exact input archive hash and their file changes; new stored artifacts also include their own byte hash in the key and receipt. A staging health/manifest match does not prove the running archive's bytes.

Standalone intake can be selected for a generated Node client without CRM, loyalty, payments or email. Its source includes versioned forms and notices, bounded submission routes, a staff inbox, optimistic changes, answer erasure and a business-wide rate cap. Controlled route and SQLite fixtures do not prove a locked client build, actual staff authentication, real browser, deployment or restore. PHP is refused until its adapter exists. Retention and trusted edge abuse controls remain open; the SQLite backup fixture is not an intended-host recovery drill.

Standalone appointments (3 November) can be selected for a generated Node client without CRM, intake, payments, calendar or email. Its source covers services, resources with weekly hours and closed dates in the business time zone, daylight-saving-safe slots, buffers, booking under `BEGIN IMMEDIATE` plus a database overlap trigger, customer view/cancel by a private browser-held key, staff reschedule and owner export/erasure. A four-connection race confirms one booking. PHP is refused until its adapter exists. Reminders, deposits, external calendars, embedding frame policy, retention and actual-host recovery remain open. The [unified delivery plan](GROWTH-OS-DELIVERY-PLAN.md) now owns execution order: module packs, a shared kernel and domain primitives, with shared Node/PHP vectors per module.

A complete Windows clone (with `core.autocrlf=false`) matched all 1,706 inventory hashes, including the four archives earlier checkouts lacked, and the native PHP merged-contact privacy pair passed on PHP 8.3.36. With the archives present, the PHP member-page export is shown to be **stale against the engine sources changed in `f8ed4ee`**; PHP kit regeneration refuses it until `scripts/build-php-member-pages.mjs` is rerun from an installed Node kit. The `alma-kit-capabilities` regression also fails on the CRM remaining-work wording changed in the same commit. Both are open findings, not fixed here.

Tests are organised in stages ([tests/README.md](../../tests/README.md)). Everything written before 28 October 2026 was stage 1: it was run once, recorded in `tests/archive/stage-1.json` and its files were deleted; under decision D2 (same day) the 28 critical files were restored and finished tests are now kept and rerun as regression tests (`npm run test:regression`). Stages still count from 1. The CRM and loyalty plan, its decisions and phase gates are in [CRM-LOYALTY-IMPLEMENTATION.md](CRM-LOYALTY-IMPLEMENTATION.md); the release check and handover (what can be offered today, open limitations, decisions) in [CRM-LOYALTY-HANDOVER.md](CRM-LOYALTY-HANDOVER.md).

## Current interface and administration foundation

The customer entry at **/welcome** now opens with **Delivery & support**. It explains scope review, design/build, connections/testing, handover and support. The next view is a **30-day agreement showcase** with complete Lithuanian/English language switching, four delivery windows, current 50/50 figures and the existing support/warranty boundaries. It is a showcase, not a signature or payment action. Module exploration starts closed on the opening page; **Choose modules** starts with goal guidance across the same nine categories. Choosing a direction reveals the existing four-module explorer. Each module starts with a selection guide; its preview mounts only after an explicit preview action. Optional plan cards and the full price list remain collapsed until opened. Business details and the proposed roadmap retain their existing saved-intake flow.

All representations stay within the selected module. The isolated client frame has no admin-suite sidebar, sibling-module picker or automatic booking-to-kitchen navigation. Menu, reservation, pickup, editor, CRM and loyalty previews are distinct; a reservation may include selected dishes as part of the same request. Completion shows an in-place synthetic receipt. Website design uses inert actual components with neutral sample content; the original styled reference and client archives are preserved. The 68 pinned source hashes still describe the original source, with presentation adaptations recorded separately. Frames retain opaque origins, exact script-hash CSP and connect-src none.

Individual EUR starting prices and five compact plan suggestions are proposals; dated indicative USD equivalents use ECB €1 = US$1.1188 from 26 October 2026. A collapsible searchable table exposes all 61 module prices. Category counts, expanded desktop child modules, mobile category buttons and a breadcrumb show the hierarchy. Presentation labels and sample content use **Broader kit**. The default Broader kit proposal is **€2,499**, with €1,249.50 before work and €1,249.50 after acceptance. Existing in-kit and partial foundations are explicitly included; remaining extensions are separately scoped. Their 23 included-foundation IDs are snapshotted at intake. Complete foundations cannot be charged again beside the kit; partial areas may request a separately reviewed extension. Saved prices and historical accepted agreements are not rewritten. Currency conversion never rewrites quote amounts or currencies. Existing saved prices/currencies remain authoritative until reviewed. New administrator-reviewed profiles support EUR or USD, and a cart rejects mixed quote currencies. Starting prices remain proposals until a workspace-wide administrator reviews capacity/terms and activates them in **/admin?view=offers**. Activation saves existing agency catalog rows and issues a revocable intake capability. Use that exact customer URL; optionally configure GROWTH_OS_WELCOME_PORTAL_TOKEN for the default /welcome page. No production offer profile was activated in this implementation. Never label the recommended plans as measured popular/bestselling plans.

**/admin** merges the research desk, lead library, dossier, configuration/readiness, welcome offers, registered projects, settings and AI router. Legacy /app, /settings and /ai-router preserve parameters when redirecting there; /app/advanced remains a protected compatibility surface. Operational APIs retain authorization. Root/welcome catalog reads and the exact read-only reference asset prefix are enumerated public paths at the application layer; the Site itself remains owner-private.

Customer project registration uses the existing agency order/inbox records and an immutable scope/price snapshot. It does not create a customer account, start a scan or execute a provider. An operator explicitly opens research, confirms the exact identity, then applies current-priced service/module choices to the versioned dossier. Dependencies are expanded into the proposed backend selection; they are not installed. Stale prices and conflicting runtimes require review. Inbox receipts are implemented; externally delivered staff notification and a staffed 1–2 working hour callback have not been accepted live.

Optional ZIP/RAR source uploads require private R2 and the existing encryption key. Intake-specific tickets expire after 24 hours, uploads are limited to 8 MiB and a matching signature, and write-once archives are never extracted/executed. RAR requires manual review. Same-byte retries recover an activity receipt without duplicating files. Archive reads fail closed after the 30-day retention expiry; bounded cleanup is connected to the existing scheduled handler, but intended-host scheduler execution still needs operational verification. New terms propose 50% before work and 50% after completion/acceptance, 30 calendar days after deposit + approved scope + required inputs, and 30 days of small adjustments/tutorials/reported-defect support after final payment. The separate two-month technical warranty begins at acceptance. Existing accepted agreements and immutable historical client shares are not changed. New client-plan/HTML exports use the same four 30-day delivery windows as the welcome view. Custom projects need their own reviewed schedule.

The 26 October audit repaired scoped AI-receipt disclosure, workspace credential/provider management by restricted admins, cross-business history starvation, registry lookalike provenance and gateway redirect following. Python collector robots-error allow/stealth/fallback/DNS concerns remain OPEN. Generic generated client frontends, AI monetary budgets, external notifications, actual providers and public multi-tenant acceptance remain open. See [the alignment review](BACKEND-VISUAL-ALIGNMENT.md) and [current validation](VALIDATION.md). Voice stays unconnected; rc15 client kits are staging foundations. All 112 proposed stress scenarios remain not-run.

The chosen managed/custom voice approach, LT/EN content languages and GA4/GSC measurement preferences are strictly validated, snapshotted with current terms and payment figures at intake, and imported into the confirmed business’s versioned dossier selection. Same-key changes fail; retries return the original terms. Preferences do not authorize provider activation or imply inclusion in the website price. Reference scope: adapted 11-page outline, at least seven content units, two reasonable revision cycles, a lawful backlink goal, instructions and up to 60 minutes of training; extra content up to 20 units requires written agreement. Feedback is voluntary.

A generic Lithuanian 10-page proposal/agreement and 30-day plan was created from the supplied accepted documents, with client names and private payment/contact data removed. Reproducible authoring source: `templates/client-service/build_template.py`; rendered DOCX/PDF deliverables are separate. The original client agreements remain authoritative for that client. Current module and contract checks are in `MODULE-EXPLORER-VERIFICATION.json` and the validation guide.

## Delivery operations core and detailed scope audit — 27 October 2026

**/admin?view=projects** is the default work desk. It projects existing order requests and confirmed research workspaces, with original contacts, immutable selections, status, tasks, manual contact outcomes and evidence. Records are not copied into a second intake pipeline. CRM/proposals remain available at **/admin?view=crm**. The overview refreshes while visible; an open project retains its unsaved fields until explicitly reloaded. Revision checks and stable command IDs protect concurrent writes and uncertain retries.

The new `delivery_projects`, `delivery_project_events` and `delivery_project_grants` tables are introduced only by migration **0076_delivery_operations**. Existing SQL migrations and the prior 0074 snapshot remain unchanged. Events record actor/date and immutable payloads; writes use an atomic metadata revision/event batch. Narrow active-member project grants support viewing, contact logging and work management; they cannot bypass a subsequently confirmed business scope. Approval and workspace-wide commercial/reference access remain separately protected.

Customer receipts may issue a request-specific, encrypted **/project** status capability when the existing encryption key is configured. It expires after 120 days and can be rotated/revoked. It exposes that request’s selections, stage, delivery dates, generic confirmed-business collection counts and explicitly approved updates. It excludes requester contacts, raw/private observations, internal plans, reminders and other clients. Matching names/domains alone never attach evidence. The Site remains owner-private, so its outer access policy still applies to any link.

Evidence automatically appears from the confirmed business’s retained claims, with source/date/quality and unknown values. Deterministic reviews compute on load; an operator can preserve a dated review receipt and day-5/15/23/30 milestone. Start is the latest confirmed deposit/scope/inputs date; support follows final payment and warranty follows acceptance. Dates use the selected project time zone. These are operator-recorded agreement/receipt references, not payment or client-signature verification. A missed reply warning requires recorded inbound contact; the existing Gmail outreach adapter is send-only and complete inbox coverage stays unknown.

The uploaded 27 October Business OS review is an administrator-only reference. Its €2,490/50-30-20 proposal, finite unit limits and assumed hours are explicitly separate from the current **€2,499/50-50** kit and accepted agreements. No price profile was activated. Public `module-delivery-scopes.ts` contains 61 finite proposed units with specific inputs, existing foundations, completion work, related services and acceptance checks. All 16 partial areas have individual four-step build and four-case verification plans. Discovery/keyword research now show their included delivered-service relationship rather than an outside-kit code classification. Standard units do not rewrite the signed 11-page/at-least-seven-content-unit Core agreement.

All five welcome module explanations share the same scope record. The admin work desk and offers/backlog view expose full implementation plans; work items can be explicitly added as project tasks and module briefs snapshot the chosen specification version. Required prerequisites may be satisfied by compatible existing systems; conditional services are added only when needed. Standard store/membership/care bundles suppress duplicate catalogue/payment/hosting/recovery charges. Nine categories, all offer IDs, individual prices and 23 kit foundation IDs are retained. Previews remain opt-in and limited to the chosen module.

API connection forms record a specification, field mapping, failure owner and secure credential reference only. Arbitrary API adapters/execution, scheduled external notifications, complete mailbox synchronization, client-specific missing modules and the broader AI OS orchestration layer remain unimplemented. All earlier collector/runtime/CI/live-provider/restore gates and the 112 not-run planning scenarios remain open. Current checks belong in [validation](VALIDATION.md).

## Module journey audit and first-page refactoring — 27 October 2026

[The module audit](MODULE-AUDIT.md) and its [JSON ledger](MODULE-AUDIT.json) reconcile all 61 catalogue modules across five stages (305 assessments and 305 planned/reference tickets). A source index pins repository and Node/PHP kit entry points; it is not exhaustive source coverage or live certification. Every module has a proposed event/data flow, authority, concrete missing implementation and critical failure case. The audit distinguishes 47 text steppers, seven source task/design examples, three related-foundation samples, two article examples and two configuration walkthroughs. All 16 partial kit areas retain their detailed scope. Forty-three other guides still need replacement of generic build-step wording; this is an open finding, not a completion claim.

Related service navigation clears stale search, selects the target page/category, focuses/scrolls its heading and retains validated module/view URL state. Direct links and browser back/forward restore the module; keyboard tabs use explicit relationships and reduced-motion focus behavior. Customer profiles/dormant-customer examples now say related foundation rather than implying a full CRM, retention-rule or campaign system. Proposed workflow/authority cards are visible in What connects.

The admin module library adds Audit & roadmap alongside Implementation scope, with five assessments, source/runtime boundaries, completion gates, JSON export and explicit project-task creation. Reference-only AI OS/orchestration tickets have no task-add control. No acceptance state, provider execution, new permissions or price activation is created automatically. The broader first-page redesign remains a proposal: delivery/support → LT/EN agreement → collapsed categories → compact service index → focused five-stage module workspace. Contract unification across dossier/quotes/exports, precise previews, supported-preset evidence, actual adapters and an evidence-backed check ledger are ordered R1–R5 work. Field service/check-in/mobile presets, gated campaign push outcomes and previous runtime/host/provider acceptance gaps remain explicit. No schema, client archive or accepted price/terms changes are included.

## Current Broader kit review scope

The latest user direction preserves all existing categories and navigation, adds restrained visual polish, and excludes the AI OS automation layer from this review. `lib/alma-kit-capabilities.ts` is the shared Alma-only coverage registry: all 62 areas are classified as seven in-kit source foundations, 16 partial areas, 20 not-in-kit areas (the furniture workshop, added on 9 December, is the twentieth), 11 delivery services and eight outside this review. Discovery and keyword research are delivered Core services; they are separate from reusable client code. These are source classifications, never live deployment counts or completion percentages.

**AlmaChaab RC15.23.18 (received 10 December 2026).** The owner named `Alma-Chaab-RC15.23.18-CLIENT-DEPLOYMENT.zip` the newest and most advanced AlmaChaab package: the reference from which the module connectors are to be built and made to work together. What was observed, reading the archive only (nothing in it was run; its seed database and uploads were not imported):
- server version `1.24.0-rc.15.23.18`: a PHP application (`almachaab-app/src`, 60 source files) with a static site export (`public_html`) and an API front controller;
- modules named by its source files: CMS with a publishing lifecycle and AI editing, menu, orders, delivery, payments with payment sessions, customer accounts with passkeys, staff, the Skydelis staff order panel with Web Push, an e-mail outbox with SMTP profiles and diagnostics, Search Console, security sessions and trusted devices, Turnstile, rate limits, a vault, backups, health checks and an installer;
- this release changes only Skydelis, in the browser: an alarm sound chosen by the owner and kept on the device, editing which part plays, and loop settings. It adds no endpoint. Its notes report 37/37 offline tests and a 64/64 live scenario on a local copy; none was rerun here.

The coverage registry above has not been re-audited against RC15.23.18. The areas to check first are pickup and delivery, payments, the online store, the staff panel and notifications, access security, analytics and transactional e-mail. Alma's business facts in it (menu, place pages, the Kėdainiai SEO pages) stay Alma's and are not copied to other businesses.

Public module cards, the price list and the new **Kit coverage** detail show the same status, Node/PHP source limitations and remaining work. All existing categories and offer IDs remain. The latest user-requested Broader kit proposal changes only that default bundle price to €2,499; saved quotes, individual module prices, credentials and activation remain unchanged. A website cannot acquire inventory, fiscal POS, recurring memberships or a native app by selecting a catalog row.

In **/admin?view=offers**, workspace-wide administrators can expand **Broader kit & remaining work**. It maps Base44's 13 commercial reference rows onto the existing categories, identifies six bundled areas and the restaurant editing assistant's missing dedicated catalog item, lists implementation gaps and four ordered acceptance phases, and records all four supplied reviews (Grok, Google Gemini, Lovable, Base44). The review reference is returned only by the already protected welcome-admin state; internal price opinions are not imported into public client bundles or public catalog responses. The restaurant's optional document editing assistant is retained as a client-kit feature; general AI orchestration, research and automated deployment remain excluded.

The reviews are references rather than certification or market evidence. PHP payments/social/SSE/automatic rating parity, generic dispatch/capacity, enterprise multi-tenancy, valuation/effort claims and mandatory price/care rules require correction or remain unestablished. Actual source counters and uploaded-input hashes are recorded in `lib/alma-review-reference.ts`. Current verification belongs in [validation](VALIDATION.md); the prior private browser/preview and CI startup limitations remain relevant.

## Next implementation

Use v3 as the current plan inside the stable integration-plan-v2 path. Revenue focus is the permitted audit → selected quote → verified client delivery journey, before independently gated voice/ads/industry/API expansion. Preserve first-party/approved input without mandatory Google billing. No consumer-UI/manual-view label grants extraction or database rights. The plan specifies separate private/corpus publication, temporal facts and privacy/correction controls; these are not newly implemented runtime capabilities.

1. Inventory actual endpoints, jobs, settings and supported runtimes.
2. Connect source/evidence policies, legal entity/brand/location, website roles and durable confirmation/activity.
3. Prove one bounded standalone audit through a source-linked dossier, including interruption and partial-result recovery.
4. Add coverage-aware scoring, localized intent/competitor context, selected lab measurements and quality/cost evaluation.
5. Bind findings, service prices, approved scope and acceptance in one manifest; add business-scoped connections and safe effect/reconciliation controls before operational writes.
6. Pilot CRM/staff handoff, Sender, inbound voice/booking and advertising through their acceptance gates; expand industry operations/API later.

## Cleanup and verification boundary

The cleanup removes superseded reports and duplicate test entry aliases; underlying active regression implementations, migrations, client packages and runtime behavior are preserved. The new docs check catches broken local links, unreachable Markdown and duplicate test aliases. Current measured results and baseline comparison belong in [VALIDATION.md](VALIDATION.md).

GitHub Actions reported startup_failure before any jobs ran on the import ([initial run](https://github.com/genetac/growthfinal/actions/runs/40230692021), [context run](https://github.com/genetac/growthfinal/actions/runs/40230912949)). The API supplied no cause; do not claim CI is green. Local tests and artifact checks do not resolve that hosted CI startup gate or certify live discovery, providers, Windows, production recovery or customer delivery.

Source checkout does not contain databases, credentials, encryption keys or browser sessions. Preserve those through the operator's existing backup process. A repository cleanup does not authorize deployment, messages, calls, campaigns or payments.

## Refactoring implementation and transfer qualification — 27 October 2026

The customer page now exposes **five proposed levels**: Low/Clarity (€490), Mid/website (€1,990), High/Broader kit (€2,499), Premium/connected business (from €4,990), Enterprise/custom quote. Premium and Enterprise are new offer IDs; all prior IDs and prices remain. A reviewed active profile is still required before receiving requests. No profile was activated by this update. EUR remains the kit base; dated indicative USD conversion is retained. Plan detail uses the same five explanation headings and lists included services/foundations and remaining work. Standalone standard units do not replace combined accepted Core scope.

The capability workspace uses compact module choices above one focused service view. Category and module-list clicks preserve the page position; dependency links clear stale filtering, select the target and focus/scroll its heading. A return-to-choices action and a header **Admin** link are visible. The original delivery/support → bilingual agreement → collapsed exploration sequence remains. Previews stay opt-in and isolated to one module. Existing selected partial foundations now show their selection explicitly while retaining separate extension review.

`lib/module-contract.ts` projects finite units, inputs, work, dependencies, authority, workflow, checks and recheck conditions into new client-plan/dossier/export scope, new intake snapshots and implementation briefs. The 43 old generic build fallbacks are replaced with each module’s workflow, authority, next build and critical case; actual screen/field implementation remains open. Historical accepted shares, quotes and intake snapshots are not rewritten.

The admin module library adds **Transfer readiness · 61 modules** with a filterable source/procedure/missing-build inventory. Project Build plan adds append-only qualification, per-check evidence and separate client-approval forms using existing delivery project events; no schema migration is added. Qualification records client environment, source/build/configuration, scope/capacity, isolation, recovery and any required working preset. Checks record expected/actual, runtime/build/configuration/system, actor/date, source/provider receipts, exceptions, recovery owner and optional recheck date. Records bind to the project’s exact confirmed business. Controlled results, stale contexts, failed/blocked results, open exceptions and expired checks cannot satisfy current client approval. Provider-dependent modules also require an actual provider-result receipt. A later check or qualification invalidates the current client-approval projection while retaining old records. These are operator-reported references, not independently executed/provider-certified evidence.

API drafts may include typed fields/authority, provider version/scopes, triggers/event keys, bounded retry count, uncertain-outcome/recovery policy and finite cost allowance. Validation does not implement an adapter or enable execution. General AI OS modules remain reference-only and cannot enter the new qualification/check flow.

R1 shared projection, R2 layout and R5 typed ledger foundations are implemented. R1 actual preset/capacity and executable adapter acceptance, R2 exact-task previews, R3 a real intended-host client journey, R4 missing operational/specialist adapters and R5 live care/restore/scheduling acceptance remain open. The updated [module audit](MODULE-AUDIT.md) and [JSON review](MODULE-AUDIT.json) include all 61 individual prices, existing foundations, missing transfer work and five-stage completion plans. No module is newly certified as a generic package simply by this inventory.

## Completed test baseline, preset gate and build plan — 27 October 2026

The historical full run at Site source `3e1111d2955adcee083928166d5c5782f40608ca` is recorded in `tests/completed/baseline-2026-10-27.json`: **220 test files, 799 results, 797 passed and two skipped**. Its original test files remain byte-identical and runnable. Historical completion does not certify the current build. New work is registered as pairs in `tests/pairs/registry.json`; `npm run test:active` runs active pairs, `npm run test:pair -- <id>` runs a specific pair, and `npm run test:complete -- <id>` runs a pair and appends a dated result receipt before marking it completed. The full runner and CI still run all historical and new regressions. No missing historical fixture is fabricated.

For `field-service`, `check-in` and `member-mobile`, activating a configuration price now requires the administrator to record a runtime, specific supported preset/version, working-preset evidence reference and delivery-capacity reference. An otherwise-enabled offer lacking those references is saved as a **custom quote**. An old active numeric offer without qualification is unavailable for new requests until review; previous saved request snapshots remain immutable and retryable. References are stored in administrator-only eligibility metadata, excluded from the public offer projection, and are operator-reported rather than live delivery proof. No actual offer profile was activated by this change.

A compact customer module overview shows the selected scope/kit relationship, honest preview type and a proposed workflow before the five detailed stages. The admin audit displays a module-specific build sequence and its wave, with optional explicit project-task creation; deferred AI OS areas remain reference-only. The [detailed build plan](MODULE-BUILD-PLAN.md) and [structured plan](MODULE-BUILD-PLAN.json) cover **55 current-rollout modules** in dependency order across three waves and identify **six reference-only** areas. Each module records its scoped outcome, inputs, existing source, required/conditional/bundled relationships, work, failure case, planned test pair, verification and specialist/runtime gate. This is a plan, not completed module or provider acceptance.

## Module workbench, business schema and language increment — 27 October 2026

The latest request authorizes a scoped voice-receptionist **reference framework** alongside the existing 55-module sequence; general AI OS orchestration remains deferred. **/admin?view=modules** adds a NEW workbench with all 61 proposed flows and source/build boundaries. Its messaging and migration checks are browser-local, synthetic diagnostics; no provider or database execution is attached. A local SEO tool generates escaped, operator-confirmed business JSON-LD drafts for several industries, never invented ratings or automatic publication. A non-public address yields Organization. No client site is modified, and no real provider, call, recording, model training or launch was activated.

The delivery/support overview, its nine guidance cards and the new workbench controls now provide English/Lithuanian copy; the overview's selected language opens the agreement in that language. Catalogue/audit text and the rest of the customer/admin pages are still largely English; full localization is open and is labelled as such. Provider comparisons, exact remaining work and the ordered implementation sequence are in [the current implementation guide](ALL-IN-ONE-IMPLEMENTATION.md). The new workbench does not claim that every module is transferable or already built.

## Business-centred architecture and proposal handoff — 27 October 2026

The project work desk opens a **Module map** for a selected request/business and shows a clearly marked example when none is selected. The real graph combines the immutable customer request/kit foundations with separately saved operator-proposed additions. It draws planned business-to-module and module-to-module relationships, pages six nodes at a time and lists cross-page relationships in the selected detail. Adding an area focuses its map node; the selected module can open its own implementation scope. A customer can also open a read-only map of current choices in the roadmap. Neither map installs code or changes a quote or accepted request.

A website address entered in the empty desk prefills the existing website-research form; search and exact identity confirmation remain explicit. Authorized project approvers can upload one private 8 MiB ZIP/RAR for manual review, with scoped access, write-once identical retry and a 30-day access expiry. Expired objects share the existing scheduled cleanup prefix; live scheduler execution remains unverified. The archive is not extracted, scanned or executed. Current project-specific recommendations are conditional scope questions; an operator can create a follow-up task and open the existing CRM proposal flow after identity confirmation. The CRM screen now loads the existing scoped marketplace instead of an empty list and only preselects an explicitly linked business. A suggestion is not itself a measured finding, priced quote, message or automatic sale.

The existing [55-module build plan](MODULE-BUILD-PLAN.md) remains a delivery plan. Source foundations and dependencies are inventoried but have not yet been physically separated into independently installable, verified packages for every business and runtime. The [implementation guide](ALL-IN-ONE-IMPLEMENTATION.md) records the next milestones and open boundaries.

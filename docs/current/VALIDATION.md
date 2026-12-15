# Current validation and verification limits

Application: rc40.7. Source-tree cleanup baseline: GitHub `89b4e320f6074c55f8762f4aa99d2897df34c29b`.

## Commands

```text
npm run verify:docs
npm run typecheck
npm run verify:php
npm run test:release
node tests/run-all-tests.cjs
npm run verify:schema
npm run verify:client-kits
npm run verify:all
```

`node tests/run-all-tests.cjs` runs the current test stage. Finished stages are recorded in `tests/archive/`; their test files are kept and run with `node tests/run-all-tests.cjs --regression` (decision D2). CI runs both. `node tests/run-all-tests.cjs --list` enumerates every runnable test without running it. `npm run test:pair -- <pair-id>` runs one pair and `npm run test:complete -- <pair-id>` records a passing pair. The [test workflow](../../tests/README.md) explains stages, receipts and revisions.

For controlled browser/extension checks use [the browser guide](../../tests/browser/README.md). For extracted Node/PHP runtime acceptance use [client-runtime contracts](../../tests/client-runtime/README.md); run them only against isolated client data and instrumented providers. Public-source/provider, Windows, actual host, restore and production-load acceptance remain separate.

The v3 [blueprint validator](integration-plan-v2/validate_unified_spec.py) checks planning-artifact consistency only. Its [112 scenarios](integration-plan-v2/Growth-OS-Stress-Test-Specification.json) remain not-run.

## Intelligence layer, phase 1 — 15 December 2026

Local Windows run, Node 24.22.0, on `feature/intelligence-layer` from `0887c84`, with the change uncommitted. The worktree links `node_modules` and `universal-engine/node_modules` from the main checkout's install, so no clean install ran. No AI provider was called. The tests use written examples, controlled receipts in the AI job runner's shape, and fresh databases with no AI route. What was built is in the [project context](PROJECT-CONTEXT.md#intelligence-layer-phase-1-15-december-2026).

**Base checked first.** On `0887c84`, the re-frozen head of pull request #10, Gate 2 (`sha256sum -c --strict` on both manifests, and `cmp`, 3,032 entries) and Gate 3 passed again. `origin/feature/engine-atlas` was at that commit.

**New pair `intelligence-result`, 23 of 23 passed** with `npm run test:pair` and in `npm run test:complete` (receipt `tests/completed/intelligence-result-20261214222723028.json`).
- 13 behavior tests:
  - the five certainties are the design system's line tokens. A result seals itself, and it still passes the check after a trip through JSON;
  - voice desk, on written calls:
    - a typed Lithuanian reservation is observed field by field, each value quoting the caller's exact words;
    - an assumed date is a suggestion, and the missing phone number says what settles it;
    - staff reviews become a person's confirmed, corrected and added claims;
    - a second AI reading adds a suggestion only where it reads something else, and names its route;
    - a transcript heard by speech to text gives no observed claims;
  - Studio: a restaurant owner's message (quotes, the catalog's usual set, buttons as proposals), catalog prices and totals, a lead search proposed for a person to decide, and a message it cannot read;
  - Technical QA: issues stay suggestions with only the evidence the job was given, the severity score becomes missing, and checks are proposed read-only actions;
  - endpoints: `POST /api/studio`, the voice desk's case actions and list, and `GET /api/internal-ai-jobs` return results that pass the check. Each equals the builder's result for what the endpoint returns, and none stores anything.
- 10 boundary tests:
  - an AI claim marked observed or confirmed is settled to a suggestion, and the check refuses one sealed that way;
  - only a named person confirms, with who and when;
  - numbers without evidence become missing and their values are dropped; a person's and an example's numbers stand;
  - an action reported as done, approved or running is refused. So are a person deciding a publishing action, an unknown risk class, a command without a namespace and a receipt field;
  - any change after sealing breaks the seal, and unknown fields are refused;
  - quotes whose positions do not match, records without a name, suggestions without a reason, gaps without what settles them, and duplicate ids are refused;
  - voice: words that are not in the transcript are not evidence, and a person's ruling stands over the AI reading;
  - Studio: an answer the AI route helped with is never observed;
  - AI jobs: an unmapped recipe is refused, a failed run is a missing answer, and references the job was not given are left out;
  - the four result modules make no network, database or AI calls, and each endpoint gives `null` if a result cannot be built.

**Mutation check.** Each of the three rules the owner asked for was removed in turn from `lib/intelligence-result.ts`, in both the builder and the check, and each made tests fail. The file was restored byte for byte after each run, and its SHA-256 was compared.
- AI claims allowed to be observed or confirmed: 2 failing tests.
- Numbers without evidence kept: 2.
- Actions accepted as run, approved or done: 1.

**Also run:**
- the pairs of the changed code: `voice-desk` 16 of 16, `studio-intelligence` 17 of 17 and `engine-host-port` 36 of 36;
- `npm run typecheck`: pass;
- `npm run lint`: 0 errors and 569 warnings, as on `169c31e`. A first run had 573, from 4 unused names in the new test files, since removed;
- `node tests/run-all-tests.cjs`, the current stage: 412 tests, 410 passed, 2 failed. The failures are the `growth-rules` pair, because `ast-grep` is not installed. A first run in this worktree also failed 10 Universal Engine test files on the missing `pg` package: only the root `node_modules` had been linked. With `universal-engine/node_modules` linked as well, they passed;
- `npm run test:regression` with `PYTHONUTF8=1`: 524 tests, 522 passed, none failed, and the 2 historical skips.

No run changed a tracked file.

**Release manifests.** Not re-frozen on this branch. Gate 2 fails here until the release operation runs again after review, because the new and changed files are not in `SHA256SUMS.txt` and `SHA256SUMS-COMMERCIAL.txt`.

**Not verified:** a real AI route, the browser (no page shows results yet), the whole gate run on this branch, Linux, hosted CI and any deployment.

## Full local validation after the design system and release manifests — 14 December 2026

Local Windows run of gates 2 to 8 of `.github/workflows/growth-os-validation.yml`, on a clean detached checkout of `feature/engine-atlas` @ `169c31e`, the design system commit and the head of [pull request #10](https://github.com/genetac/growthfinal/pull/10). Node 24.22.0 (CI pins 24.22.1), PHP 8.3.36, Python 3.12.10 with `PYTHONUTF8=1`. The method is the one of the [approval screen run](#full-local-validation-after-the-approval-screen-and-release-manifests--9-december-2026):
- dependencies linked from this checkout's install, so Gate 1 was not run;
- every gate ran even when an earlier one failed.

| Gate | Result |
|---|---|
| 2: frozen manifests | Failed, as expected before the re-freeze: 118 of the 2,972 entries in each manifest, exactly the files that the six commits since `530fcf4` changed (W1, the lead finder, the studio and its regression record, the voice desk and the design system). The two manifests are identical |
| 3: runtime checksums and release identity | Pass. `runtime-file-checksums-v9660.sha256` 30 of 30 |
| 4: F-02 authentication regression | Pass, 13 of 13 |
| 5: schema conformance, module connections, Atlas, client kits | Pass. 143 module relationships, none missing; the engine roadmap is current |
| 5b: PHP runtime and golden vectors | Pass, 1,125 vectors and 5 ledger scenarios |
| 6: typecheck, lint, verified build | Pass. Lint: 0 errors, 569 warnings. The build verified 47 emitted RSC browser assets and the Sites artifact |
| 7: current stage | 389 tests: 387 passed, 2 failed (below) |
| 7: regression, the kept tests of finished stages | 524 tests and the 2 historical skips in each run. Run 1: 521 passed, 1 failed (below). Run 2: 522 passed, none failed |
| 7: artifact, packages, archive checks | Pass. Unified and Scout share source fingerprint `a7f3614e…`, as after the approval screen |
| 8: read-only audit with the finding policy | PASS, no failures |

No gate changed a tracked file.

**The two current-stage failures** are again the `growth-rules` pair: `@ast-grep/cli`, a declared dev dependency, is still not installed in this machine's `node_modules`, so the scan did not run.

**The regression failure in run 1** was Scrapling's `test_concurrency_cap_holds` timing check (2 != 1) in `tests/scrapling-security-f06.test.mjs`, the known timing flake under load. It passed alone (1 of 1), and no commit since `530fcf4` touches the Scrapling code. The whole regression suite then ran again on the same checkout.

**Release manifests re-frozen.** After this run and the documentation updates, `SHA256SUMS.txt`, `SHA256SUMS-COMMERCIAL.txt` and `COMMERCIAL-CLEAN-MANIFEST.json` were re-frozen with the release operation in [Release inventory](#release-inventory), as operation `design-system-full-local-validation`.
- 3,032 entries, up from 2,972: the 60 files that the six commits added. None was removed.
- The untracked `.claude/` folder, which is not part of the source tree, was excluded for that one command through a temporary `core.excludesFile`.
- Afterwards Gate 2 (`sha256sum -c --strict` on both files, and `cmp`) and Gate 3 passed in this checkout.

**Hosted CI.** Pull request #10 was opened on 14 December. Its first run of this workflow did not start: GitHub reported that the account is locked because of a billing issue. No hosted gate has run for this branch.

**Not verified:** Gate 1's clean install, Node 24.22.1, Linux, the `growth-rules` scan, a hosted CI run and any deployment.

## Survey design system — 11 December 2026

Local Windows run, Node 24.22.0, on `feature/engine-atlas` @ `bdbbf93` with the design system uncommitted. Nothing was deployed, no provider was called and no font was downloaded. What was built is in [the project context](PROJECT-CONTEXT.md#survey-design-system-11-december-2026).

**New pair `survey-design-system`, 13 of 13 passed** with `npm run test:pair` and in `npm run test:complete` (receipt `tests/completed/survey-design-system-20261211115320082.json`).
- 6 behavior tests:
  - `app/layout.tsx` loads `design-tokens.css` first and `design-system.css` last, with no `next/font/google`;
  - the palette, the faces, the 12px floor and the certainty line grammar are tokens;
  - each certainty class draws its line, and the evidence badges use them: measured and observed are solid with the marker wash, calculated is dashed, not measured is hatched;
  - one focus ring and the reduced-motion rule;
  - Studio, Leads and the Voice desk use the shared header with the five work-area links in order, the current one marked green;
  - only the module map draws the survey grid.
- 7 boundary tests:
  - no stylesheet sets `text-transform: uppercase`, and no letter-spacing of 0.05em or 0.8px or more is left. This test also checks that the sweep reads at least 20 stylesheets and 40 components, so the checks cannot pass on an empty tree;
  - no font size from 7px up to 12px (smaller sizes are drawing marks);
  - no Georgia, Times, Geist or bare serif stack;
  - no `↗` or `→` ends link or button text in a component;
  - the header stays out of the embedded lead finder and voice desk, and off the public `/app` page, its frame and the welcome experience;
  - headline phrases are not restyled, and the welcome page's brand is hidden inside the workspace frame;
  - the three grid fixes that keep phone widths from overflowing.

**Runs**
- `npm run typecheck`: passed.
- `npm run lint`: failed, 317 errors and 3,637 warnings. Every error is in one of three Claude Code worktrees under `.claude/worktrees/`, which are other sessions' checkouts that `eslint.config.mjs` does not ignore. Outside `.claude/`: 1,438 files, 0 errors, 569 warnings (567 at the last record). The files this change touches and adds have no problems.
- `node tests/run-all-tests.cjs`, the current stage: 389 tests, 387 passed, 2 failed. The two failures are the Growth Rules tests, because `ast-grep` is not installed, as in earlier runs. This change touches nothing under `client-runtime-adapters/`.
- `npm run test:regression`: 524 tests, 522 passed, 0 failed, 2 skipped.
- `node --test tests/campaign-blueprint.test.mjs`: 3 of 3. It pins `.implementation-kit` and `.campaign-window-controls` in `globals.css`.
- `npm run verify:docs`: no problems.
- The build and gates 2 to 5b and 8 of the validation workflow were not run before the commit. They ran afterwards on the commit, `169c31e` ([full local validation after the design system](#full-local-validation-after-the-design-system-and-release-manifests--14-december-2026)).

**Browser checks** in the app's browser pane, on the `growth-os-dev` server with the local D1:
- **Desktop, 1280×800:** `/studio`, `/leads`, `/voice-desk`, `/app`, `/app?view=plan`, `/admin`, `/admin?view=ai` and `/research`. The tab's console showed one error: the 404 from opening `/services`, which is not a route in this build.
- **Phone, 375×812:** the document width was measured against the viewport. `/studio`, `/leads`, `/voice-desk`, `/app`, `/app?view=plan` and `/admin` are all 375px wide. Before the fixes, `/app` and `/admin` measured 677px, because the map explorer grid had no column limit (already so at `bdbbf93`), and `/studio` measured 426px, because of the new header links. The area links and the sidebar tabs scroll inside their own rows.
- **Dev server:** its worker lost its connection once, after many files changed at once ("Network connection lost"). It was restarted, and every page then answered 200.

**Not checked:**
- rendering on macOS and Linux, where Bahnschrift and Segoe UI are absent and the fallbacks apply;
- screen readers;
- the public services site;
- pages that need data this local database does not hold, such as dossier tokens and client shares.

## Voice desk — 10 December 2026

Local Windows run, Node 24.22.0, on `feature/engine-atlas` @ `1a63a51` with the voice desk uncommitted. No speech-to-text or AI provider was called. In the tests, both routes are a fetch stub on a loopback custom route, and the browser copy had no AI route. What the desk does is in the [project context](PROJECT-CONTEXT.md#voice-desk-shadow-mode-10-december-2026).

**New pair `voice-desk`, 16 of 16 passed** with `npm run test:pair` and in `npm run test:complete` (receipt `tests/completed/voice-desk-20261210163147575.json`). The first `test:pair` run passed 15 of 16. The test sent the 8.4 MB upload as a streamed form; when the size limit stopped reading it, Node's form encoder raised `ERR_INVALID_STATE`, an error in the test harness rather than the route. The fixture now sends the encoded bytes, as the worker passes them on. The route was not changed.
- 9 behavior tests:
  - a Lithuanian reservation: the request, the name, the phone written as +370, the date, the time ("pusę aštuonių") and the party size, each with its exact words;
  - a Lithuanian takeaway order with quantities, an English booking, a cancellation with the phone said as words, and a price question recognised as Lithuanian;
  - checks against the profile: a closed day, a time outside the hours and a party over the limit. A date already past moves to next year with a note, and relative days count from the call's own time;
  - the AI second reading keeps only values with an exact quote, the comparison shows where the readings agree and differ, and a non-JSON reply is refused;
  - the route flow: profile, typed call, overview, review, a second review (the first rows kept), a missed field, the call-back status, and deletion together with the reviews;
  - the gate: 49 reviewed calls are still collecting. At 50 it is met at 96%, and one more wrong review saved in the same instant takes it to 94%;
  - a recording through the stub: only its SHA-256, size and type are stored. The request carries the file, the model, the language and the words to listen for, and no authorization header. A WAV declared as MP3 is stored as WAV, automatic language sends none, and each transcription is a router run;
  - with an extraction route connected, the second reading is used and names the route;
  - the Studio: three "try" messages open the Calls panel, while a price question, "Add voice receptionist" and a bare "test" keep their earlier answers.
- 7 boundary tests:
  - a viewer can read but not write or upload, and a member limited to one business is refused. Nothing is stored;
  - another workspace sees nothing. It gets 404 when it reviews, changes the status of or deletes a call, types a call against the profile, or edits the profile;
  - no route (409 `AI_ROUTE_REQUIRED`), a failing route (502) and silence (422) store no case;
  - refused before the provider is asked: an image or a script (415), an empty file (400), a file over 7 MB (413), a body over 8 MB (413), no file (400), an unknown profile (404), an unsupported language (400) and a JSON body (415);
  - invalid profiles, transcripts, reviews and statuses, and invalid JSON (400). The trigger refuses a direct `UPDATE` of a review;
  - multipart is accepted only on `/api/voice-desk/audio`, a cross-site upload is refused (403), and the worker's longer read deadline covers only this path;
  - transcription is refused for Anthropic and for a speech-endpoint route that also has text tasks. A route saved without tasks excludes it, and a speech route that was saved but not tested is not offered.

**Kept tests revised.** Migration `0084` changed the counts pinned in two kept stage-1 tests:
- `tests/d1-migration-chain.test.mjs`: 83 migrations, the last file and the trigger list;
- `tests/d1-upgrade-transition.test.mjs`: 42 applied migrations, 218 tables and the trigger list.

Both revisions are recorded in `tests/archive/stage-1.json` with the previous and new SHA-256. Run alone, the two files passed 12 of 12.

**Also found and fixed in this change:**
- The atlas graph (`lib/atlas.generated.ts`) had been stale since `5c39754`: its source digest no longer matched `lib/`. `npm run atlas:build` rebuilt it, and only the digest changed. `npm run verify:atlas` passes, and so does the `atlas-graph` pair (10 of 10).
- Reviews saved in the same millisecond were ordered by their random ids. They now count in save order, which the gate test covers.
- A speech route's connection test was logged as a classification run. It is now a transcription run.
- Found in the browser check:
  - the AI Router form, edited in this change, started every new route with `transcription` ticked. The router refuses transcription on a route that cannot take it alone, so every new route except a Gemini one would have been refused when saved. New routes start with the seven text tasks again, and the form explains the speech task;
  - the accuracy card did not change after a review until the page was reloaded. The page now reads the overview again after each review or status change;
  - with no speech route, Record and Upload were disabled without saying why. Each now says where to connect a route.

**Browser check.** A throwaway copy of the working tree with its own local database, the Vite dev server, the local owner and no AI route. `node scripts/migrate-local.mjs` applied `0084` to the copy's local D1 (9 commands); the owner's local database was not touched. Widths: the pane (731–1009 px) and 375×812.
- Saved the example restaurant's profile, then read the Lithuanian reservation example: six fields, each highlighted in the transcript.
- Reviewed it with three fields right and the time wrong (20:00), then marked the time right. The accuracy card read 75% (3 of 4), then 100% (4 of 4), with 49 more calls to review before the gate.
- In the Studio, "Noriu išbandyti skambučių atsiliepimą" opened the Calls tab with the desk inside it, showing the same profile and call.
- Record and Upload were disabled and said why. In AI Router, a new route's task list started without transcription, with the note.
- Nothing overflowed at either width, and the header links were visible. The final pages logged no console errors; the two listed came from loads before the server restart and the migration.

**Full runs.**
- `npm run typecheck`: exit 0. eslint on the 22 changed source and test files: 0 errors and 0 warnings. Both ran after the last edit.
- `node tests/run-all-tests.cjs`, the current stage: 376 tests, 374 passed, 2 failed. The two failures are the Growth Rules tests, because `ast-grep` is not installed, as in earlier runs. The first run also failed the atlas test (above). The last two page edits (the route hints and the AI Router default) came after this run; no test reads those files.
- `npm run test:regression` with `PYTHONUTF8=1`:
  - run 1: 524 tests, 518 passed, 4 failed, 2 skipped. The four were the migration counts above;
  - run 2, after the revisions: 521 passed, 1 failed, 2 skipped. The failure was Scrapling's `test_concurrency_cap_holds` timing check (2 != 1), run while the preview server was starting. It passed alone (1 of 1), and the Scrapling code is unchanged;
  - run 3, after every edit and with the preview server stopped: 524 tests, 522 passed, 0 failed, 2 skipped.

**Not verified:** a real speech-to-text or AI provider, a real microphone, accuracy on real Lithuanian callers or consented recordings, telephony, a hosted deployment and screen readers. The desk is a Growth OS host feature, not a client kit, so it has no PHP side.

## Studio — 10 December 2026

Local Windows run, Node 24.22.0, on `feature/engine-atlas` @ `45da19f` with the studio uncommitted. No AI provider was called. The tests use a fake runner, or a fresh database with no AI route. The browser copy had no AI route and no provider connection. What the studio does is in the [project context](PROJECT-CONTEXT.md#studio-10-december-2026).

**New pair `studio-intelligence`, 17 of 17 passed** with `npm run test:pair` and in `npm run test:complete` (receipt `tests/completed/studio-intelligence-20261210115607528.json`).
- 9 behavior tests:
  - suggestions for a restaurant owner. The module asked for comes first, then the usual set minus what is already chosen, each with its reason and starting price. The foundations they would add are named, and nothing is selected;
  - Lithuanian: a café owner in Kaunas, and a furniture maker who needs cutting plans and quotes;
  - lead searches in English and Lithuanian: an accented town, a town abroad, no town, and a bare "restaurants in Vilnius";
  - an owner who wants more customers gets a plan, not a search for competitors;
  - a module's links, from the catalog: what it adds, what needs it, what is chosen with it;
  - prices: the totals by cadence equal the welcome catalog's estimate; areas sold after a consultation are named; packages cover two or more chosen areas;
  - add and remove: automatic foundations, and a module that stays because another choice needs it;
  - the AI hint is used only for a message the planner did not understand, and unknown ids are dropped. The prompt carries the catalog and the message, nothing from the workspace;
  - the endpoint answers same-origin JSON with the planner's answer and stores nothing.
- 8 boundary tests:
  - no selection change unless the message says add or remove: 19 messages, including a search that names a module;
  - unknown ids in the selection, actions and hints are ignored; frozen inputs stay unchanged; the same message gives the same answer;
  - only the first 2,000 characters are read, and the planner makes no network request;
  - place names are validated: script tags, query syntax and an over-long hint are refused; Lithuanian town forms are recognised;
  - a business type remembered from earlier drives suggestions only when the message asks for them;
  - an AI hint cannot override the planner. A missing route, non-JSON, an array, null, a string and a thrown error all fall back to the planner; fenced JSON is accepted;
  - the endpoint refuses a cross-site post (403); bad JSON, a non-object, an empty or over-long message (400); and a body over 16 KiB (413). None of these stores anything. With no AI route it falls back and says so. A read-only member gets 403 for the AI and 200 for the planner;
  - the page sends one kind of POST, to the planner, and the Work panel only reads. A prepared search only fills the form. `/studio` and `/api/studio` are workspace paths, and `/app` stays public.

**Mutation check.** Three deliberate defects were put in one at a time, and each made tests fail. The files were restored byte for byte after each. This ran when the pair had 16 tests; the 17th was added after the browser check.
- Suggestions selected automatically: 4 failing tests.
- AI ids not checked against the catalog: 2.
- The AI permission check removed: 1.

**Also found and fixed in this change:**
- `npm run typecheck` failed on W1's `client-runtime-adapters/modules/workshop/store.ts`: `largestOffcut` was typed as `never`. A type annotation fixes it; the JavaScript after type stripping is unchanged, and the type check now passes.
  - Generated client kits embed the pack's source, so the generator's `--check` in the regression suite reported stale packs. `node scripts/generate-client-module-packs.mjs` regenerated `lib/client-module-packs.generated.ts` and its metadata.
  - Only the workshop pack's SHA-256 changed. Its version stays 1.0.0, because W1 was never pushed or released.
  - The PHP twin is unchanged. The pairs `workshop-node` (7 of 7) and `workshop-php` (2 of 2) passed again.
- eslint on the changed files found three `react-hooks/set-state-in-effect` errors in `app/leads/lead-finder.tsx`. Two came from the committed lead finder (`45da19f`) and one from the new prefill. The effects now defer their updates with `queueMicrotask`, as other screens do. The changed files now show 0 errors and 0 warnings.
- The workspace area switch overflowed the collapsed 70 px sidebar (701–1000 px wide), already with two links. It now stacks.

**Full runs.**
- `node tests/run-all-tests.cjs`, the current stage: 360 tests, 358 passed, 2 failed. The two failures are the Growth Rules tests, because `ast-grep` is not installed, as in earlier runs.
- `npm run test:regression` with `PYTHONUTF8=1`: 524 tests, 521 passed, 1 failed and 2 skipped. The failure was the generator's stale-pack check after the W1 type fix (above). After the packs were regenerated, that test file passed on its own (3 of 3). The full rerun then passed: 524 tests, 522 passed, 0 failed and 2 skipped.

**Browser check.** A throwaway copy of the working tree with its own local database (the owner's local database was not touched), the Vite dev server, the local owner. Widths: an 800 px pane, 1440×900 and 375×812.
- Conversations: a restaurant plan, "Add all 6", a CRM question, a price question and a furniture-workshop search. The Map, Solution, Leads and Work tabs followed each answer. The totals matched the arithmetic (€4,030 one-time for seven areas).
- The prepared search filled the Leads form with carpenter, Kaunas and LT. No search ran: the page made only GET requests, plus `POST /api/studio` when the AI box was ticked. Ticked, an unrelated request fell back without a route and said so. The console showed no errors from the page.
- It found five problems, now fixed:
  - a search for other businesses changed the planned business's type;
  - "Best for: all" now reads "Any kind of business";
  - a remembered business type answered every later message with suggestions, so unrelated requests never reached the AI router (now covered by the pair);
  - on phones, cramped header pills, card headers and price lists;
  - the area-switch overflow above.
- A deliberately damaged stored conversation rendered its valid messages as text. The invalid entries were dropped, and the page kept working.
- No lead search, website check or AI provider call was made.

**Not verified:** a real AI route, a hosted deployment and screen readers. The studio itself is a Growth OS host feature, not a client kit, so it has no PHP side.

## Lead finder — 10 December 2026

Local Windows run, Node 24.22.0, on `feature/engine-atlas` @ `d1df21a` with the lead finder uncommitted. Controlled fixtures only: a recorded Overpass answer and fake websites. No request went to the live Overpass API or to a real website. What the finder does is in the [project context](PROJECT-CONTEXT.md#lead-finder-10-december-2026).

**New pair `lead-finder`, 19 of 19 passed** with `npm run test:pair` and in `npm run test:complete` (receipt `tests/completed/lead-finder-20261210111330612.json`).
- 10 behavior tests:
  - the Overpass query for a named area with a country filter, for a bounding box and for a custom tag;
  - a map search that stores three named places once each, with source URL, licence, attribution, map data time, address and the first phone number. An unnamed place, a repeated element, a negative id and a changeset are skipped. A confirmed business with the same phone is flagged as a possible duplicate;
  - a repeated search that keeps the operator's decision and resets the website check when the website changed;
  - inferred module suggestions, each with its reason;
  - a website check that reads robots.txt first, waits the 2 s crawl delay and records the page facts with a SHA-256 receipt;
  - RFC 9309 matching: own group first, longest rule, Allow on a tie, `*` and `$`;
  - a Lithuanian semicolon list with quoted values and a skipped row, imported twice without new leads;
  - the hand-off into the discovery approval queue: identity key `osm:way/2002`, linked both ways, never queued twice;
  - the CSV export: source and licence on every row, formulas neutralised;
  - the HTTP route for the local owner: overview, search, decision and an export with a byte order mark.
- 9 boundary tests:
  - injected tags, place names and country codes refused before any query is built;
  - ten failed Overpass answers kept as failed runs with no leads: 429, 504, 500, a redirect, not JSON, a runtime-error remark, no elements, a non-object, a network error, and more than 12 MB;
  - daily budgets per workspace: 40 searches, 300 website checks, at most 8 per call;
  - another workspace sees and changes nothing;
  - runs and checks are append-only, a promoted lead stays linked to its business, and only the two licensed sources are accepted;
  - refused decisions and promotions;
  - website checks stopped by a robots.txt error (503 or network), a disallow group for this agent, a 30 s crawl delay, a cross-site redirect, a redirect to a private address, five private or local addresses (no request sent) and a non-HTML page;
  - owner lists bounded in size, rows and columns, with a required name column;
  - the route refuses cross-site posts (403), other content types (415), oversized bodies (413), bad JSON and unknown actions.
- Search ignores case and accents through a folded `search_text` column, because SQLite `LIKE` folds ASCII letters only. It was added after the first run showed "žalias" not finding "Žalias".

**Mutation check.** Four deliberate defects were put in one at a time, and each made a test fail. The files were restored after each.
- A robots.txt 503 read as allow: 1 failing test.
- Decisions ignoring the workspace: 1.
- Formulas not neutralised in the export: 2.
- Cross-site redirects followed: 1.

**Kept tests revised for migration 0083** (counts and trigger lists only), with the revisions recorded in `tests/archive/stage-1.json`: `tests/d1-migration-chain.test.mjs` and `tests/d1-upgrade-transition.test.mjs`, 12 of 12. Also run: `tests/d1-runtime-bootstrap.test.mjs` and `tests/managed-site-releases.test.mjs`, 7 passed and 2 skipped (the historical fixtures, skipped as before).

**Full runs.** These ran before the last wording fix, which touched only the finder's own files; the pair was rerun after it.
- `node tests/run-all-tests.cjs`, the current stage: 343 tests, 341 passed, 2 failed. The two failures are the Growth Rules tests, because `ast-grep` is not installed, as in earlier runs.
- `npm run test:regression` with `PYTHONUTF8=1`: 524 tests, 522 passed, 2 skipped, 0 failed. A first run without `PYTHONUTF8=1` failed the same 20 PHP kit and engine-copy tests as on 8 December: Python read a source file in the Windows code page.
- `scripts/local-verify-env.sh` sets `PYTHONUTF8=1`, but its generated `php.ini` left out `intl`, which the test prerequisites require, so a run with it selected no tests. `intl` is now in its extension list, and `npm run verify:php` passes with it.

**Browser check.** A throwaway copy of the working tree with its own local database (all migrations applied there; the owner's local database was not touched), the Vite dev server, the local owner, 800 px wide.
- `/leads` rendered with the 44 types. A pasted three-row Lithuanian list was imported, showing contact links, website badges, suggestion chips and status badges.
- A shortlist decision, the accent-insensitive search ("zalias") and "Send to research" into the discovery approval queue all worked. The console showed no errors.
- It found two wording bugs, now fixed and covered by the pair: a list lead without a website said "No website is listed on the map", and one result read "1 businesses".
- No map search or website check was run from the browser.

**Not verified:** a live Overpass search, a live website check, and the page on a hosted deployment. PHP is not involved: the lead finder is a Growth OS host feature, not a client kit.

## Furniture workshop pack (W1) — 9 December 2026

Local Windows run, Node 24.22.0, PHP 8.3.36 (CLI, no OPcache), Python 3.12.10, on `feature/engine-atlas` @ `530fcf4` with the pack uncommitted. What the pack does is in the [platform plan](UNIFIED-PLATFORM-PLAN.md#workshop-os-in-growthfinal-9-december-2026). Receipt names use UTC.

**New pair `workshop-node`, 7 of 7 passed** with `npm run test:pair` and in `npm run test:complete` (receipt `tests/completed/workshop-node-20261209171024581.json`).
- 3 behavior tests:
  - the configurator's calibration chest: revision 1 and all eight calibration parts; legs 8, runner pairs 350 mm × 4, handles 4; one board sheet (29 pieces) and one HDF sheet (8), 72 strategies each; estimate 275.99 EUR, markup 55.20, VAT 69.55, total 400.74 EUR; customer details not stored;
  - a re-import and two size changes as revisions 2 to 4: a retried change saved once, the modules to the right moved, the change text, and every export recalculating to its stored hashes;
  - 120 seeded random projects and both fixtures pass the sheet plan validator, no board piece is turned against the grain, and repeated runs are identical.
- 4 boundary tests:
  - refused files, currency and requests, with nothing stored. Files: wrong format or schema, an unknown key, a control character, a finer decimal, a negative size, more than 1,000 pieces, more than 1,000 extras. Also an unknown currency, a missing key, a project without its revision, and an oversized body (413);
  - a changed retry (409), a stale import (409), ten refused size changes, and `UPDATE`/`DELETE` refused as `append_only`;
  - anonymous callers (401), a disabled module (404), and another business that sees nothing;
  - the validator itself reports missing, duplicated, turned, misplaced and too-close pieces. Pieces exactly one kerf apart pass; 0.1 mm closer fails.

**New pair `workshop-php`, 2 of 2 passed** (receipt `tests/completed/workshop-php-20261209171030796.json`). `firstDifference` is null in both, and PHP refuses `UPDATE` and `DELETE` with `append_only`.
- 26 steps: imports, every view, two size changes, exports, three random projects, and two 30-module projects with 427 and 552 board pieces.
- 25 boundary steps: 22 refusals, the two imports they rely on, and another business's empty project list.

**Mutation check.** Three deliberate defects were put into `store.ts` one at a time, and each made a test fail:
- kerf dropped from one cut: the random-project and validator tests;
- board pieces turned against the grain: the random-project, revision and validator tests;
- the stale check removed from size changes: the boundary test.

The file was restored after each, and its SHA-256 matched the original. The check ran while a full run of the current stage was in progress; that run is described under the regression results.

**Revised for the 62nd catalog area** (counts only; every other check unchanged):
- Completed pairs, reopened, given a dated note and completed again; their earlier receipts are kept:
  - `connected-module-workspace`, 4 of 4 (receipt `…-20261209133834381.json`);
  - `module-connection-growth-plan`, 4 of 4 (`…-20261209133838051.json`), purpose now "All 62 capabilities";
  - `website-proposal-directions`, 3 of 3 (`…-20261209133841897.json`).
- Kept tests, with revisions recorded in their ledgers:
  - `tests/alma-kit-capabilities.test.mjs` (stage 1);
  - `tests/pairs/module-layer-review/behavior.test.mjs` (stage 3).

**Generators and checks.**
- `scripts/generate-client-module-packs.mjs --check`: 61 packs, all with PHP twins.
- `scripts/generate-module-runbook-plan.mjs --check`: 62 cards.
- `npm run verify:atlas`: PASS, and the engine roadmap is current. In the generated graph the solution is node `cap:furniture-workshop`, built from `pack:workshop` and recommending quotes and inventory; the pack depends on the admin module. There is no data edge yet, because the pack neither reads nor publishes an integration view.
- `npm run verify:module-connections`: 62 capabilities, 61 backend packs, 143 relationships, none missing. `--write` updated `MODULE-AUDIT.json`.
- **Growth Rules.** `ast-grep` is still not installed, so the scan did not run. A text search of the pack for the three rule patterns (`new DatabaseSync`, `fetch(`, `curl_init`) found none.

**Performance on this machine**, calculation only, two runs each with nothing else running:

| Project | Node | PHP |
|---|---|---|
| Three 100-module stress projects (932–950 board pieces each) | 0.14–0.33 s | 1.0–2.0 s |
| 30 modules (284 board pieces) | 0.04 s | 0.36 s |
| 7 modules (68 board pieces) | 5–7 ms | 34–40 ms |

Before the speed-ups, importing one 100-module project through the PHP test harness took 54 s. The result hashes of the five stress projects were the same before and after the speed-ups, and the same in both runtimes.

**Regression and current stage.**
- **First regression run:** 524 tests, 517 passed, 5 failed, 2 skipped. The machine slept during it; the run took 3.5 hours.
  - Two failures were the catalog counts revised above.
  - Two were PHP `spawnSync` timeouts after about three hours, in `client-operations` and `commerce-authorities`.
  - One, in `engagement-ledger`, failed after 22 minutes: one of its nested engine test files ran no tests and exited with code 1.
  - Those five files were rerun: 15 of 15 passed.
- **First full run of the current stage:** 324 tests, 320 passed, 4 failed. It overlapped the mutation check:
  - the Node and PHP workshop boundary tests loaded `store.ts` while the stale-check defect was in place, so a stale size change returned 500 instead of 409;
  - the other two failures are the Growth Rules tests below.
- **Current stage, rerun after the restore:** 324 tests, 322 passed, 2 failed. Both failures are the Growth Rules tests, which need `ast-grep`; it is not installed here, as recorded before.
- **Second regression run:** 524 tests, 522 passed, 0 failed, 2 skipped.

**Not done:**
- The release manifests were not re-frozen; that needs the owner's go-ahead. They were re-frozen on 14 December, after the [full local validation of the design system commit](#full-local-validation-after-the-design-system-and-release-manifests--14-december-2026).
- Nothing is committed.
- The kit's console views were not opened in a browser. The local Atlas page did not open in the browser preview either, because the site policy check did not complete; the graph above was read from the generated file.
- The generated catalogue documents that were already stale were not regenerated.

## Full local validation after the approval screen and release manifests — 9 December 2026

Local Windows run of gates 2 to 8 of `.github/workflows/growth-os-validation.yml`, on a clean detached checkout of `feature/engine-atlas` @ `6ebb030`, the approval screen commit. Node 24.22.0 (CI pins 24.22.1), PHP 8.3.36, Python 3.12.10 with `PYTHONUTF8=1`. The method is the one of the [R1 run](#full-local-validation-after-r1-and-release-manifests--8-december-2026):
- dependencies linked from this checkout's install, so Gate 1 was not run;
- every gate ran even when an earlier one failed.

| Gate | Result |
|---|---|
| 2: frozen manifests | Failed, as expected before the re-freeze: 7 of the 2,964 entries in each manifest, exactly the files the approval screen changed. The two manifests are identical |
| 3: runtime checksums and release identity | Pass. `runtime-file-checksums-v9660.sha256` 30 of 30 |
| 4: F-02 authentication regression | Pass, 13 of 13 |
| 5: schema conformance, module connections, Atlas, client kits | Pass |
| 5b: PHP runtime and golden vectors | Pass |
| 6: typecheck, lint, verified build | Pass. Lint: 0 errors, 567 warnings. The build lists `/api/engine-approvals` |
| 7: current stage | 315 tests: 313 passed, 2 failed (below). The 11 `engine-approvals` tests passed |
| 7: regression, the kept tests of finished stages | 524 tests: 522 passed, none failed, 2 historical skips |
| 7: artifact, packages, archive checks | Pass. Unified and Scout share source fingerprint `a7f3614e…`, as after R1 |
| 8: read-only audit with the finding policy | PASS, no failures |

No gate changed a tracked file.

**The two current-stage failures** are again the `growth-rules` pair: `@ast-grep/cli`, a declared dev dependency, is still not installed in this machine's `node_modules`, so the scan did not run.

**Release manifests re-frozen.** After this run and the documentation updates, `SHA256SUMS.txt`, `SHA256SUMS-COMMERCIAL.txt` and `COMMERCIAL-CLEAN-MANIFEST.json` were re-frozen with the release operation in [Release inventory](#release-inventory), as operation `engine-approvals-full-local-validation`.
- 2,972 entries, up from 2,964: the 8 files the approval screen added. None was removed.
- The untracked `.claude/` folder, which is not part of the source tree, was excluded for that one command through a temporary `core.excludesFile`.
- Afterwards Gate 2 (`sha256sum -c --strict` on both files, and `cmp`) and Gate 3 passed in this checkout.

**Not verified:** Gate 1's clean install, Node 24.22.1, Linux, the `growth-rules` scan, a hosted CI run and any deployment. The workflow runs on pull requests and on pushes to `main`, so pushing this branch alone does not run it.

## Engine approval screen — 9 December 2026

Local Windows run, Node 24.22.0, PHP 8.3.36, Python 3.12.10, on `feature/engine-atlas` @ `b27450e` with the approval screen uncommitted. What the screen does is in the [platform plan](UNIFIED-PLATFORM-PLAN.md#approval-screen-9-december-2026).

**New pair `engine-approvals`, 11 of 11 passed** with `npm run test:pair` and in `npm run test:complete` (receipt `tests/completed/engine-approvals-20261208222501736.json`; the receipt names use UTC).
- 5 behavior tests:
  - the owner's list, soonest expiry first, with the declared risk and permissions, the business, the requesting credential and the digest;
  - an approval with a note: the record, the activity event, and the engine queuing exactly that input but not another;
  - a rejection by an admin for every business, which the engine can neither queue nor reopen;
  - what each role sees and may decide;
  - the rendered panel (its controls, history, notices, empty, loading and error states), and the navigation wiring.
- 6 boundary tests:
  - refusals for members, viewers and admins outside the business, with nothing changed;
  - the decision bound to the person's current workspace;
  - the reviewed digest, a single decision, a race of two decisions with one winner, and expiry (with a mocked `Date`);
  - malformed, cross-site, oversized and non-JSON requests;
  - forged fields, the engine's credential and the Worker policy;
  - no signed-in person, an unexpected failure (500 without detail), and a database without the engine tables (503 with the migration hint).
- It ran against a D1 shim built from the full migration chain, reusing the engine host pair's fixture. People were identified the way local mode identifies them (`GROWTH_OS_LOCAL_OWNER_EMAIL`), not through a hosted identity provider.

**Mutation check.** Five deliberate defects were put into `lib/engine-approvals.ts` one at a time, and each made the intended test fail:
- a decision not bound to the person's workspace: the workspace test;
- the list ignoring the businesses a person is assigned to: the visibility test, and the panel test, which renders a viewer's list;
- the reviewed digest not checked: the single-decision test;
- the decider taken from the request body: the forged-fields test;
- an unexpected failure shown with its message: the failure-reporting test.

The file was restored after each defect, and its SHA-256 matched the original.

**Browser check** in the preview, on the local dev server (`.claude/launch.json`, `growth-os-dev`):
- The view opens from Configuration & tools → Engine approvals.
- The local database had not been migrated to `0082_engine_host`, so the real route first answered 500. That led to the 503 with a migration hint, which the screen then showed. The local database was not migrated or written to.
- With sample states from the real module on a throwaway test database, served to the page by a `fetch` stub inside the browser, the populated list rendered in the app's styles. The confirmation step and the approve flow worked; the page sent the approval id, the decision, the reviewed digest and the note. The list also worked at phone width. The stub was removed by reloading.

**Other checks**
- Gate 4 (`tests/request-auth-policy.test.mjs`, `tests/fail-closed-auth-f02.test.mjs`): 13 of 13.
- `npm run typecheck` was clean.
- Lint: no errors in the source tree, and the same 567 warnings as on 8 December, none in a changed file. The run also reported 210 errors and 2,044 warnings in `.claude/worktrees`, untracked worktrees that are not part of the source tree.
- `npm run build` (the verified build) passed and lists `/api/engine-approvals`.
- Current stage: 315 tests, 313 passed, 2 failed. The failures are the `growth-rules` pair again: `@ast-grep/cli` is not installed in this machine's `node_modules`.
- Regression, the kept tests of finished stages: 524 tests, 522 passed, none failed, 2 historical skips.
  - A first regression run without `PYTHONUTF8=1`, which `scripts/local-verify-env.sh` sets, failed 20 tests. `scripts/upgrade-client-kits.py` read a source file in Windows' default code page and stopped on a decode error.
  - This change does not touch that script.

**Not verified**
- The screen against a migrated database in the dev server or on a hosted deployment, and a decision by a person signed in through the hosted identity provider.
- The engine asking through R1 and a person deciding on this screen in one run: no engine-side adapter exists yet. The pair links them through the host in-process.
- Concurrency on real D1.
- Gates 2, 3, 5, 5b and 8, and Gate 7's artifact, package and archive checks, were not rerun before the commit. They ran afterwards on the commit, `6ebb030` ([full local validation after the approval screen](#full-local-validation-after-the-approval-screen-and-release-manifests--9-december-2026)).
- The release manifests: after these changes, 7 of the 2,964 entries in each manifest no longer matched (three `app/` files, three docs including this one, and the pair registry), and the 8 new files were not listed. They were re-frozen after that full local run.

## Full local validation after R1 and release manifests — 8 December 2026

Local Windows run of gates 2 to 8 of `.github/workflows/growth-os-validation.yml`, on a clean detached checkout of `feature/engine-atlas` @ `ac49b6d`, the R1 commit. Node 24.22.0 (CI pins 24.22.1), PHP 8.3.36, Python 3.12.10 with `PYTHONUTF8=1`. The method is the one of the [earlier run](#full-local-validation-and-release-manifests--8-december-2026):
- dependencies linked from this checkout's install, so Gate 1 was not run;
- every gate ran even when an earlier one failed.

| Gate | Result |
|---|---|
| 2: frozen manifests | Failed, as expected before the re-freeze: 7 of the 2,947 entries in each manifest, exactly the files R1 changed. The two manifests are identical |
| 3: runtime checksums and release identity | Pass. `runtime-file-checksums-v9660.sha256` 30 of 30 |
| 4: F-02 authentication regression | Pass |
| 5: schema conformance, module connections, Atlas, client kits | Pass |
| 5b: PHP runtime and golden vectors | Pass |
| 6: typecheck, lint, verified build | Pass. Lint: 0 errors, 567 warnings |
| 7: current stage | 304 tests: 302 passed, 2 failed (below). The 24 `engine-http` tests passed |
| 7: regression, the kept tests of finished stages | 524 tests: 522 passed, none failed, 2 historical skips |
| 7: artifact, packages, archive checks | Pass. Unified and Scout share source fingerprint `a7f3614e…` |
| 8: read-only audit with the finding policy | PASS, no failures |

No gate changed a tracked file.

**The two current-stage failures** are again the `growth-rules` pair: `@ast-grep/cli`, a declared dev dependency, is still not installed in this machine's `node_modules`, so the scan did not run.

**Release manifests re-frozen.** After this run and the documentation updates, `SHA256SUMS.txt`, `SHA256SUMS-COMMERCIAL.txt` and `COMMERCIAL-CLEAN-MANIFEST.json` were re-frozen with the release operation in [Release inventory](#release-inventory), as operation `engine-http-r1-full-local-validation`.
- 2,964 entries, up from 2,947: the 17 files R1 added. None was removed.
- The three untracked `.claude/` files, which are not part of the source tree, were excluded for that one command through a temporary `core.excludesFile`.
- Afterwards Gate 2 (`sha256sum -c --strict` on both files, and `cmp`) and Gate 3 passed in this checkout.
- `core.autocrlf` is off and there is no `.gitattributes`, so the checked-out bytes are the committed bytes on any platform.

**Not verified:** Gate 1's clean install, Node 24.22.1, Linux, the `growth-rules` scan, a hosted CI run and any deployment. The workflow runs on pull requests and on pushes to `main`, so pushing this branch alone does not run it.

## Engine HTTP interface (R1) — 8 December 2026

Local Windows run, Node 24.22.0, on `feature/engine-atlas` @ `6dadc15` with the R1 changes uncommitted.

**New pair `engine-http`, 24 of 24 passed** in direct runs of each file, with `npm run test:pair` and in `npm run test:complete` (receipt `tests/completed/engine-http-20261208201645797.json`).
- 11 tests are the engine's conformance cases, run through the real route modules with real signed requests by `RemoteHost`, a test client that implements the port over HTTP (`tests/pairs/engine-http/http.mjs`).
  - The two cases about secrets are not run over HTTP, because no route serves secrets. They stay in `engine-host-port`, and the run and artifact isolation they also check is a boundary test here.
  - Approval expiry is tested by moving a mocked `Date` (`mock.timers` from `node:test`), because a database trigger keeps a decided approval's expiry unchangeable.
- 4 more behavior tests: a check that exactly the two secret cases are left out; the manifest; the end-to-end write path (approval asked and decided through the host, budget, run, event, artifact, cancel), with 5 activity events and 17 audited requests; and the Worker policy for the twelve routes.
- 9 boundary tests: credential refusals; the host's second check of the credential; signatures, nonce replay, operation keys, content type and size; scopes and forged fields; other workspaces and business-limited credentials; isolation; invalid input; an unknown outcome after a write starts; and the routes that must not exist.
- It ran against a D1 shim built from the full migration chain, with the public API wrappers and the real credential hashing. Nothing from the Survibe package was executed, and the engine itself did not call these routes.

**Mutation check.** Five deliberate defects were put in one at a time, and each made the intended boundary test fail:
- the host no longer cross-checks the wrapper's credential;
- unexpected failures reported as a typed 400;
- the Worker policy letting any engine POST path through;
- approvals readable by any credential in the scope;
- reads requiring the write scope.

Each file was restored, and its SHA-256 matched the original.

**Regression and gates**
- `engine-host-port`: 36 of 36, after the host's input errors became `EngineHostInputError`.
- Gate 4 (`tests/request-auth-policy.test.mjs`, `tests/fail-closed-auth-f02.test.mjs`): 13 of 13.
- `npm run typecheck` was clean.
- eslint on the changed files: no errors. Its 2 warnings, unused imports in `lib/public-api-runtime.ts`, predate this change.
- `npm run build` (the verified build) passed and lists the twelve routes.

**Not verified**
- A hosted run on Workers and remote D1, and the engine calling these routes: no engine-side adapter exists yet.
- The full current stage, the regression suite and gates 2, 3, 5 and 8 after these changes. They ran afterwards on the commit, `ac49b6d` ([full local validation after R1](#full-local-validation-after-r1-and-release-manifests--8-december-2026)).
- The release manifests: after these changes, 7 of the 2,947 entries in each manifest no longer matched (three docs including this one, three `lib/` files and the pair registry), and the 17 new files were not listed. They were re-frozen after that full local run.
- OpenAPI: the engine routes are not in `/api/v1/openapi.json`; `GET /api/v1/engine` describes them.
- Concurrency on real D1, as for the engine host.

## Full local validation and release manifests — 8 December 2026

Local Windows run of gates 3 to 8 of `.github/workflows/growth-os-validation.yml`, on a clean detached checkout of `feature/engine-atlas` @ `62cebeb`. Node 24.22.0 (CI pins 24.22.1), PHP 8.3.36 (WinGet), Python 3.12.10 with `PYTHONUTF8=1`.
- Dependencies were linked from this checkout's existing install. Gate 1 (`scripts/install-ci.sh`) needs Linux `flock` and was not run.
- A clean checkout was used because this checkout holds Claude worktrees under `.claude/worktrees/`. The `**/*.ts` include in `tsconfig.json` and `eslint .` would scan them; CI has none.
- Each gate ran even when an earlier one failed. CI stops at the first failure.

**PHP prerequisites.** This machine's PHP CLI loaded no `php.ini`, so none of the eight extensions that `scripts/check-php-runtime.cjs` requires were available. A CLI `php.ini` beside `php.exe` now loads pdo_sqlite, sqlite3, curl, mbstring, openssl, sodium, intl and zip; every other setting keeps PHP's default. `npm run verify:php` reports ready, and `expansion-batch-4` passes 11 of 11 (its four failures in the engine host run below are gone).

| Gate | Result |
|---|---|
| 3: runtime checksums and release identity | Pass. `runtime-file-checksums-v9660.sha256` 30 of 30 |
| 4: F-02 authentication regression | Pass |
| 5: schema conformance, module connections, Atlas, client kits | Pass |
| 5b: PHP runtime and golden vectors | Pass |
| 6: typecheck, lint, verified build | Pass. Lint: 0 errors, 567 warnings |
| 7: current stage | 280 tests: 278 passed, 2 failed (below) |
| 7: regression, the kept tests of finished stages | 524 tests: 522 passed, none failed, 2 historical skips |
| 7: artifact, packages, archive checks | Pass. Unified and Scout share source fingerprint `a7f3614e…` |
| 8: read-only audit with the finding policy | PASS, no failures |

No gate changed a tracked file.

**The two current-stage failures** are the `growth-rules` pair. Both tests run `ast-grep`, but `@ast-grep/cli` 0.51.1, a declared dev dependency, is not installed in this machine's `node_modules`, so Windows reports that the command is not recognized. The scan did not run here. A clean install includes it: the lockfile has the platform binaries. The 1 December entry attributed the same two failures to npm notice lines; those lines are only the output printed with the failed exit-code assertion.

**Release manifests re-frozen.** Before this run, `SHA256SUMS.txt` and `SHA256SUMS-COMMERCIAL.txt` disagreed with 101 of their 1,706 files on this branch (60 on `main`). CI checks them read-only in Gate 2 and stops there, so no later gate ran in CI. After this run and the documentation updates, they were re-frozen with the release operation in [Release inventory](#release-inventory), as operation `engine-host-full-local-validation`. Untracked `.claude/` files, which are not part of the source tree, were excluded for that one command. Afterwards Gate 2 (`sha256sum -c --strict` on both files, and `cmp`) and Gate 3 passed in this checkout. `main` stays stale until this branch merges.

**Not verified:** Gate 1's clean install, Node 24.22.1, Linux, the `growth-rules` scan, a hosted CI run and any deployment.

## Engine host — 8 December 2026

Local Windows run, Node 24.22.0, on `feature/engine-atlas` (uncommitted at the time, after security phase 2; committed afterwards as `62cebeb`).

**New pair `engine-host-port`, 36 of 36 passed** three times: with `npm run test:pair`, again after a lint fix, and in `npm run test:complete` (receipt `tests/completed/engine-host-port-20261208031151949.json`).
- 13 tests are the engine's conformance cases, ported from Survibe Connect 0.3.0 (`Connect/tests/survibe/host/conformance.ts`, SHA-256 `2f434cb1…bdcec`). 23 are Growth OS cases.
- They ran against a D1 shim built from the full migration chain, with the real credential hashing and the real credential vault.
- Nothing from the 0.3.0 package was executed, and the engine itself did not call this host.

**Mutation check.** Five deliberate defects were put into `lib/engine-host.ts` one at a time, and each made the intended test fail:
- approvals not bound to the requesting credential;
- no approval re-check before a write node;
- the credential's business scope ignored;
- input digests not recomputed at enqueue;
- expired approvals still counted.

The file was restored and its SHA-256 matched the original.

**Kept tests updated** (revisions recorded in `tests/archive/stage-1.json`):
- `tests/d1-migration-chain.test.mjs`: 81 migrations, the last `0082_engine_host.sql`, and the three new triggers. 7 of 7 pass.
- `tests/d1-upgrade-transition.test.mjs`: applied 40, tables 212, and the three new triggers. 5 of 5 pass.
- `tests/d1-runtime-bootstrap.test.mjs` (3 of 3) and `tests/migration-harness.test.mjs` (1 of 1) pass unchanged.

**Tests that read the migration chain or the runtime schema.** 20 files: 106 tests, 100 passed, 4 failed, 2 skipped. All four failures are in `tests/pairs/expansion-batch-4/boundaries.test.mjs`, where the PHP harness stops with "could not find driver": this machine's PHP has no PDO SQLite driver, as recorded on 1 December.

**Other checks**
- `npm run typecheck` was clean.
- `npm run verify:schema` passed: 2,358 columns, none missing.
- eslint on the changed files: no errors. Its one warning, an unused import in the new behavior test, was removed.

**Not verified**
- A hosted run: migration `0082` on remote D1, and the host on Workers.
- An HTTP caller, because none exists yet.
- The engine package calling this host. The conformance cases were ported; the engine was not run.
- Concurrency on real D1. The shim runs one statement at a time, so the atomic reservation and the run claim were exercised only in sequence, plus one simulated lease conflict.
- The full current stage and `npm run test:regression`. They refused to start without the PHP extensions; both ran later the same day ([full local validation](#full-local-validation-and-release-manifests--8-december-2026)).

## Security hardening, phase 2 — 1 December 2026

Local Windows run, Node 24.22.0, on `feature/engine-atlas` (uncommitted, after M3).

**Four new pairs, 48 of 48 passed** with `npm run test:pair`, then saved with `npm run test:complete`:

| Pair | Tests | Receipt |
|---|---|---|
| `security-headers` | 11 | `tests/completed/security-headers-20261201101451480.json` |
| `public-write-guard` | 13 | `tests/completed/public-write-guard-20261201101458334.json` |
| `vault-rotation` | 11 | `tests/completed/vault-rotation-20261201101505945.json` |
| `activity-seal` | 13 | `tests/completed/activity-seal-20261201101513523.json` |

They run against a D1 shim built from the full migration chain (new helper `tests/helpers/migrated-d1.mjs`). Turnstile verification is tested with a stand-in for Cloudflare's endpoint; no real Turnstile call was made.

**Kept tests updated** (revisions recorded in `tests/archive/stage-1.json`):

- `tests/d1-migration-chain.test.mjs` and `tests/d1-upgrade-transition.test.mjs`: migration count 80, applied 39, tables 207, and the six new append-only triggers.
- `tests/fail-closed-auth-f02.test.mjs`: the worker's two new imports in the import map, plus an assertion that a public response carries the security headers.
- These three, plus `tests/d1-runtime-bootstrap.test.mjs`, pass.

**Wider run.** All 226 test files that do not need PHP by name (current stage plus kept regression tests) ran together: 605 tests, 529 passed, 74 failed, 2 skipped. One failure was this change (`fail-closed-auth-f02`, fixed above). The other 73 are this machine's environment:

- PHP 8.3 without the PDO SQLite driver or curl (58);
- a Python cp1252 decode error while copying `engagement/` files (10);
- two growth-rules tests, attributed here to npm notice lines in their output (2). On 8 December the cause was found to be that `@ast-grep/cli` is not installed in this machine's `node_modules`;
- JSON or runtime mismatches caused by the PHP errors (3).

`node tests/run-all-tests.cjs` and `npm run test:regression` still refuse to start without the PHP extensions.

**Migrations and schema**

- `node scripts/migrate-local.mjs` applied `0081_security_hardening` to the local D1 and kept the existing data.
- `scripts/check-schema-conformance.mjs` reported no missing columns.

**Other checks**

- `npm run typecheck` was clean.
- eslint on the changed files: no errors (two existing warnings in `lib/project-operations.ts`).

**Dev server check** (`npx vite`, local mode)

- `/app` and `/admin` send the nonce CSP and the base headers. Every rendered `<script>` carried the nonce. Both pages hydrated with no CSP violations from the new policy.
- The client demo frame loaded in an iframe. Its own meta CSP blocks one demo image (`seed/proto-7.webp`), as it did before this change.
- Seven POSTs to `/api/welcome-intake`: five reached the handler (400, empty body), and the sixth and seventh returned 429 with `Retry-After: 45`.
- `GET /api/security` as the local owner returned the activity-log verification (no events locally) and the bot check as not configured. The vault status said the key is not initialized, because this dev server starts without `GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY`; the local launcher sets one. `POST {"command":"seal-activity"}` found nothing to seal.

**Not verified**

- A hosted deployment: the headers from `public/_headers`, HSTS, Turnstile with real keys, and the scheduled seal and purge on Workers cron.
- Key rotation on real stored credentials.
- MFA and passkeys in Cloudflare Access.

## Business Case (M3) — 30 November 2026

Local Windows run, Node 24.22.0, on `feature/engine-atlas` (uncommitted, after M2).

**Pair `business-case`: 9 of 9 passed** with `npm run test:pair`, against a D1 shim built from the full migration chain. Receipt: `tests/completed/business-case-20261130202706959.json`.

- **4 behavior tests:**
  - stages advance only on persisted records;
  - reloading restores the selection, runtime, direction and both artifacts;
  - details only completes Assess without a scan claim;
  - the Case bar and the module workspace are wired to the case API.
- **5 boundary tests:**
  - a stale revision is refused and leaves no receipt;
  - no cross-workspace or out-of-scope access, and viewers are read-only;
  - new evidence, re-confirmed identity and changed selection mark results stale;
  - recording needs a confirmed identity and a selection;
  - strict input validation, and the route authorizes and bounds requests.

**Migrations and schema**

- `node scripts/migrate-local.mjs` applied 0000–0080 through wrangler to this machine's local D1. Existing local data was kept.
- `scripts/check-schema-conformance.mjs` passed: 2,280 columns, none missing.
- Migration tests passed:
  - `tests/d1-migration-chain.test.mjs` 7 of 7;
  - `tests/d1-upgrade-transition.test.mjs` 5 of 5;
  - `tests/d1-runtime-bootstrap.test.mjs` 3 of 3;
  - `tests/migration-harness.test.mjs` 1 of 1.
- The first two pin migration and table counts. They were updated for 0080, and the Stage 1 hash revisions are recorded in `tests/archive/stage-1.json`.

**Other checks**

- `npm run typecheck`, `npm run verify:atlas` (roadmap now 3 of 8 verified) and eslint on the changed files were clean.
- Related pairs passed:
  - `atlas-workspace` 11, `atlas-graph` 10, `connected-module-workspace` 4, `module-connection-growth-plan` 4, `business-growth-workflow` 8, `proposal-review-handoff` 4, `client-website-review` 4, `website-implementation-plan` 6;
  - `scan-archive` 10 and `release-handover` 5, both run directly.

**Browser check**

The local dev server ran on the migrated local D1 with one synthetic business, "Atlas Test Dental" (`example.test`), and a confirmed research request inserted locally.

- The Case bar showed Discover and Confirm done, with Research as the next step.
- Applying a starter autosaved revision 2. Save as proposal gave revision 3, with Propose done and Build needing you.
- Removing an area made the proposal stale at revision 4. After clearing session storage and reloading, the case restored the selection.
- "No website · details only" in the Case bar completed Assess at revision 5, and the workspace picked it up.
- The same Case bar appeared on the dossier screen.
- The local `business_case_events` table held receipts 1–5 in order, plus the `module-proposal` artifact.
- Fixed during the check: the workspace showed its own commands as changes made elsewhere.

**Not checked**

- A two-tab conflict in the browser; the revision conflict is covered by the boundary test.
- Recording a website assessment from a live scan in the browser; it is covered by store tests only.
- `npm run test:regression` refused to start because of the PHP CLI extension prerequisite noted for M1.

## Shared Atlas workspace (M2) — 30 November 2026

Local Windows run, Node 24.22.0, on `feature/engine-atlas` after `8f83fc2` (M1).

**Pair `atlas-workspace`: 11 of 11 passed** with `npm run test:pair`. Receipt: `tests/completed/atlas-workspace-20261130195730082.json`.

- **6 behavior tests:**
  - all 61 areas are reachable on the map;
  - the selection matches `moduleWorkspaceModel`;
  - active-area edges equal the merged relations;
  - Connect counts equal the graph edges;
  - all 60 packs link back to their areas;
  - the kit is shared by the workspace and the project map;
  - views, presets, journeys and the roadmap come from the generated sources.
- **5 boundary tests:**
  - no internal paths, endpoints, notes or drafting aids in the customer view;
  - areas added automatically cannot be unticked;
  - the twelve-line intake limit is explained;
  - hostile and stale input is handled;
  - the roadmap ticks only from a passing receipt and fails when stale.

**Static and generated checks**

- `npm run atlas:build` regenerated the roadmap: 2 of 8 milestones verified (M1, M2).
- Before that, `npm run verify:atlas` correctly refused the roadmap as stale once the new receipt existed.
- `npm run verify:atlas`, `npm run typecheck` and `npm run verify:module-connections` passed.
- eslint on the changed files was clean.

**Related pairs: 42 of 42 passed.** `atlas-graph` 10, `connected-module-workspace` 4, `module-connection-growth-plan` 4, `business-growth-workflow` 8, `proposal-review-handoff` 4, `client-website-review` 4, `website-implementation-plan` 6, `solution-suggestions-ui` 2.

**Browser check** on the local Vite dev server (`growth-os-dev`), 1440×900 and 375×812.

- **User `/app`:** Map with status badges, legend and journey overlay.
  - The restaurant starter gave 6 chosen + 1 added.
  - The inspector, step 03 and the map heading stayed in step.
  - Connect refocused both the ring and the inspector.
  - Adding a suggested partner from the kit moved the count to 7 of 12 everywhere.
  - Building blocks showed 60 blocks, 3 used by the selection, with no internal notes.
  - Step 03 showed the same kit.
- **Admin `?view=modules`:**
  - the same selection carried over;
  - the Plan view showed M0 open, M1 verified and M2 proposed before the receipt;
  - the compiled package showed 13 modules, 11 admin sections and 5 connections.
- **Customer scope map (My plan, `fromMap` handoff):** the 7 areas, marks, relationships and full kit appeared.
- **Mobile:** Connect stacked without horizontal overflow.
- **Fixed during the check:**
  - a hydration mismatch from a two-part SVG `<title>`;
  - overlapping Connect orbs, by moving to a needs/partners column layout with a "used by" strip.

**Not checked in the browser**

- Admin project desks: the local D1 database here has no `workspaces` table, a local environment gap unrelated to this change. Its `ArchitectureMap` is the same component checked through the customer map.
- `node tests/run-all-tests.cjs`, `npm run test:regression` and `verify:all`: not rerun, because the PHP CLI extension prerequisite noted for M1 still applies.

These are planning views, not live installation, provider or client acceptance.

## Atlas graph (M1) — 30 November 2026

Local Windows run, Node 24.22.0, PHP 8.3.36, on `feature/engine-atlas` (base `3bc6207`, the `codex/connected-module-workspace` tip, which contains `origin/main` `9c3fe8d`).

- **Baseline before changes:** `npm run typecheck` passed; `npm run verify:module-connections` gave 61 capabilities, 60 packs, 141 relationships, 11 bindings and nothing missing; `npm run verify:docs` passed.
- `npm run atlas:build` wrote 184 nodes and 404 edges. `npm run verify:atlas` passed.
- `npm run test:pair -- atlas-graph` passed 10 of 10:
  - 6 behavior tests: counts, closure parity with `compileSolutionScope` for all 61 capabilities, recommendations, existing-system coverage, build preview blockers, search;
  - 4 boundary tests: unknown ids, customer-view redaction, graph integrity, stale-graph and missing-label refusal.
- `npm run typecheck` and eslint on the changed files were clean.

- `node tests/run-all-tests.cjs` refused to start: this Windows PHP CLI lacks pdo_sqlite, sqlite3, curl, mbstring, openssl, sodium, intl and zip. It ran no tests; this is an environment prerequisite, not a test result.
- Instead, the current-stage pairs touching the changed files passed 32 of 32: `connected-module-workspace`, `business-growth-workflow`, `module-connection-growth-plan`, `website-implementation-plan`, `proposal-review-handoff`, `existing-site-enrichment` and `client-website-review`.

The regression suite and `verify:all` were not rerun. The graph is a source projection, not live installation, provider or client acceptance.

## Research-to-proposal completion and PHP rerun — 12 November 2026

Review branch: `codex/connected-module-workspace` ([draft PR #8](https://github.com/genetac/growthfinal/pull/8)). Main and the previous review head were rechecked at `9c3fe8d89b9c17759111f5bbc489aace8d58f38e` and `b60f49843ea34a49f94dc072979537d7bc82aaee`. This adds to the 8–9 November work; it does not merge or deploy it.

The original **176 PHP-dependent failures** were a native runtime prerequisite cascade. Once PHP, its required extensions and inherited CLI configuration were available, the 9 November full run finished with **686 tests: 684 passed, 0 failed, 2 skipped**. No PHP tests were disabled or relabelled as skipped. The missing `mbstring` extension and a backup/restore child process that did not inherit a parent-only `php -c` setting were isolated during setup; using `PHPRC` gave parent and child processes the same configuration. Two failures introduced in the test-stage scratch helper were repaired by copying the new prerequisite script into that fixture.

The 12 November workspace uses Debian 13 rather than the earlier Ubuntu image. The isolated official Ubuntu PHP 8.3.6 binary and extensions were retained, with the missing argon2/ICU/ZIP native libraries restored to a separate workspace prefix and package checksums verified. Runtime downloads/configuration are outside the repository. This verifies Linux code paths; it is not Windows, PHP 8.1, a real provider or intended-host acceptance.

| Check | Result |
| --- | --- |
| Latest full current + archived release run | **690 tests: 688 passed, 0 failed, 2 skipped** on 12 November; the two skips are the historical comparisons below. |
| New paired checks | 18 passed across business-growth-workflow (8), PHP prerequisite checks (4), existing-site enrichment (2), and proposal review handoff (4). Each pair has its own preserved completion receipt. |
| Typecheck | Passed on 12 November after the final source changes. |
| Full lint | Passed on 12 November: 0 errors, 567 existing warnings. |
| Verified production build | Passed on 12 November; runtime checksums, 37 emitted RSC browser assets, and ESM Worker artifact/manifest checks passed. |
| Fresh migration schema | Passed: 2,253 declared columns. Actual deployment migration history is separate. |
| Module connections | Passed: 61 capabilities, 60 backend packs, 141 directional catalog relationships and 11 literal read-model bindings; zero missing declared links/paths, zero live-verified modules claimed. |
| Documentation / test registry | Passed: 191 Markdown files, 631 local links, 296 registered test files. |
| Browser / file downloads | Latest managed preview timed out on 12 November after the environment change; status returned stopped. New UI has domain and server-render coverage, but browser interaction and actual HTML/JSON download completion remain unverified. The earlier 8–9 November browser screenshots cover older source. |
| Remote CI | Not part of the local pass. Check the updated PR head; the earlier review runs had startup failures without jobs. |

Implemented checks cover exact subset confirmation and partial failure, same-business saved evidence, fresh/expired/restricted-source handling, local keyword/page/article recommendations, no fabricated volume/ranking facts, source-text escaping, ZIP-path redaction, selected booking/order/enquiry examples, duplicate handling, accept/decline and role limits. The review-handoff repair keeps both direction selectors aligned with the map and retains the chosen Node/PHP target in schema-3 draft exports. HTML exports carry the full brief and research; accepted contract lines remain separate.

### Two remaining historical skips

`tests/d1-runtime-bootstrap.test.mjs` needs the original captures from `db/bootstrap.ts` at `8d4e25d`:

- `../evidence/F-03/fixtures/bootstrap-statements-snapshot.json`
- `../evidence/F-03/fixtures/bootstrap-fresh-schema-census.json`

Neither capture is in the current checkout or the inspected original audit package; the referenced historical commit was unavailable from the checked Growthfinal/GROWTHOSS repositories. The original test files and skip conditions remain intact. Generating these fixtures from current code would not prove pre-refactor equivalence. Current retry, shared-bootstrap, old-archive upgrade and migration/schema tests still execute. Recover the original captures, verify their provenance and rerun the two comparisons before closing this gap.

### Acceptance still required

Follow [the Windows manual checks](../../WINDOWS_START_HERE.md) for category discovery → explicit business confirmation → dossier → saved research or URL/ZIP plan → selected map → Node/PHP build review → client scope. Use both proposal-direction controls, switch between businesses, try the staff/customer example and verify exported files. Provider delivery, actual installation permissions/transactions, restore on the intended host and the missing operational adapters in [the module audit](MODULE-AUDIT.md) remain separate gates. Keep all eight integration-plan-v2 workflows disabled and its 112 proposed scenarios not-run. Another agent must independently review this implementation and rerun the relevant checks before a production-readiness claim.

## Connected growth planning and client review — initial 9 November 2026 run

Continued on review branch `codex/connected-module-workspace` ([draft PR #8](https://github.com/genetac/growthfinal/pull/8)); GitHub main was rechecked at `9c3fe8d89b9c17759111f5bbc489aace8d58f38e`. These results are from Linux / Node 24.22.1 in this checkout. This is not a production or whole-module certification.

| Check | Result in this review |
| --- | --- |
| Client website review pair | 4 passed; completion receipt recorded. Active invitation collection, server-derived scope, bounded observations, persistent quota across SQLite connections, hourly renewal/index use, origin/input rejection, failed collector/quota storage and exact auth policy. |
| Module connection / growth-plan pair | 4 passed; completion receipt recorded. All 61 catalog requirements/recommendations, native binding paths and generated inventory, optional-selection boundaries, restaurant/trades differences, existing tools as client reports, safe exports and distinct delivery preferences. |
| Full current + archived release tests | **667 total: 489 passed, 176 failed, 2 skipped.** All remaining failing cases invoke native PHP, which is absent in this environment. This run failed; it is not a release pass. |
| Migration regressions | 12 passed. The initial broad run also exposed two old migration-count expectations; updated them for migration 0079, recorded Stage 1 hash revisions, and reran the full suite with those failures resolved. |
| Schema | Passed: 2,253 declared columns and canonical triggers; fresh authoritative migration chain. Migration 0079 adds the partial scan-budget index, with schema/bootstrap/journal kept aligned. |
| Connection inventory | Passed: 61 capabilities, 60 backend packs, 141 catalog relationships, 11 literal read-model bindings; zero missing declared paths/IDs/relationships. No live-verified modules claimed. |
| Typecheck | Passed after the final source changes. |
| Full lint | Passed, 0 errors and 567 existing warnings. |
| Verified production build | Passed; 36 emitted RSC browser assets, runtime checksums and ESM Worker artifact validated. |
| Browser | Controlled two-page ZIP generated 41/100 from 7 passed and 10 failed static checks, business-specific booking/marketing proposals, an explicitly client-reported existing CRM, and inspectable module/connection/runtime details. These are synthetic fixtures, not a live business audit. |
| Documentation | Passed: 191 Markdown files, 626 local links and 288 registered test files. |
| Remote CI | The preceding review head `53a420be7bdb24b43f4591f405468323d653cf9e` reported startup failures (runs 42516327953 and 42516290116); the inspected PR run returned no jobs. No remote test success is claimed. Recheck checks on the updated PR. |

The final browser pass confirmed the selected scope moving from 16 to 17 areas after an explicit optional addition, runtime and connection-support selection, and readable connection cards after removing a collision with an older scope-badge CSS class. The full proposal's export function passes controlled content/escaping tests, but the cloud browser did not emit a download completion event after the export button was pressed; browser file delivery remains a manual check. [Controlled growth-plan screenshot](assets/connected-growth-plan.jpg).

The initial 176 PHP failures included explicit `php ENOENT`/missing-PHP errors and harness failures caused by absent PHP output; that initial run did not establish whether those implementations passed on PHP. The later native Linux reruns are recorded above. Windows, intended-host deployment, real provider callbacks/delivery and restore acceptance remain independent. A valid client invitation with a real configured collector was tested through controlled handler fixtures, not through a deployed customer session. No external campaign, message, payment, client installation, main merge or deployment was performed.

Connection guidance/configuration/care are proposal preferences, not activated commercial products. The existing priced intake receives chosen capability IDs; the full assessment export and exact connection scope still need to accompany review. Keep all eight integration-plan-v2 workflows disabled and its 112 application scenarios marked not-run until separately implemented and executed.

## Connected workspace and evidence-based website assessment — 8 November 2026

Review branch: `codex/connected-module-workspace`, based on GitHub main `9c3fe8d89b9c17759111f5bbc489aace8d58f38e` (tree `c44d196c1cfaedd3f971df6d3d53dc2eb02b685f`). The following checks were executed on Linux / Node 24.22.1. Earlier browser and PHP results below remain historical.

| Check | Result |
| --- | --- |
| Collector repair pair | 4 passed: pinned scalar/array DNS callbacks; identity, gzip, deflate and Brotli; size/encoding/truncation refusal; safe diagnostics |
| Website gap assessment pair | 6 passed: bounded same-site pages, ZIP declarations/routes and gaps, unknown/source-only results, exclusions/limits, partial collection, SHA-256 fallback without SubtleCrypto |
| Connected module workspace pair | 4 passed: all 61 catalog prerequisites/relationships, saved selection normalization, computed/unknown/zero scores, exact User versus protected Admin/API boundary |
| Revised website implementation pair | 6 passed; prior receipt preserved in the registry; project authorization is checked before egress |
| Focused retained regression | 26 passed: request policy, fail-closed authorization, backbone selection, suggestion UI and both URL proposal directions |
| Typecheck | Passed |
| Full lint | Passed with 0 errors and 567 existing warnings; final changed component checks also passed (2 existing warnings) |
| Documentation | Passed: 191 Markdown files, 622 local links and 284 registered test files |
| Production build | Passed; canonical runtime checksums, 36 RSC browser assets and Worker artifact validation passed |
| Browser walkthrough | User map, actual isolated website preview, connection explanations, ZIP findings, Node/PHP build selector and map-to-priced-client-scope handoff observed |

The four new/revised pairs have receipts in `tests/completed/` and are marked completed. The retained `tests/request-auth-policy.test.mjs` expectation was revised for the new exact public User catalog route; `tests/archive/stage-1.json` records the before/after hash and reason. All mutation and operational route checks remain protected.

The broad archived regression run was attempted. This container has no PHP executable; installing it through the available package manager failed. The initial run reported 402 passes, 115 failures and 2 historical skips: 114 failures belong to PHP-dependent tests/harnesses, and one was the old `/app` expectation, corrected and separately rerun above. After the expectation fix, the full rerun reported **403 passed, 114 PHP-dependent failures and 2 historical skips**. This is **not an all-green release gate**; rerun `npm run test:release` in the documented Node/PHP verification environment. No PHP application code was changed by this UI/collector work.

The browser used the managed HTTP preview and a synthetic two-page restaurant ZIP. It displayed **41/100 provisional static checks**, 7 passed and 10 needing review, source-page remediation and declared modules. The first browser pass exposed missing SubtleCrypto on HTTP; the version-only SHA-256 fallback repaired it, and the next ZIP assessment completed. The fallback is checked against Node's independent hash across empty input, padding/block boundaries and nonzero typed-array offsets. It is not used for credentials, authentication or signatures.

The User view's module selection reached the existing client scope and retained one requested module. Node and PHP configuration review were exercised; this did not build or run a client installation. The existing isolated Alma Chaab website preview rendered with neutral sample content. [Observed desktop workspace](assets/connected-module-workspace.jpg).

Still required: manual Windows checks in [the Windows guide](../../WINDOWS_START_HERE.md), actual public-site/Maps collection from the intended network, authenticated Admin/project save and reload, mobile/keyboard acceptance, rendered JavaScript-site assessment, real Node/PHP client runtime and provider acceptance. Public static checks cannot inspect private CRM, backups, permissions, payments or other server behavior. An unmeasured score stays unknown; preliminary proposals remain explicitly labelled. No client was seeded, provider connected, service deployed or live business changed.

## Website implementation proposal — 7 November 2026

Base tree `3b4d95406a95ba5e758c2a9c5f5efca83438db0d` from review revision `5b46af1e60c3cf276982bd822ca9aedd07b067d0`. Run `npm run test:pair -- website-implementation-plan` to repeat the controlled cases. The completed pair verifies URL/ZIP parity, per-area explanations, catalog prerequisites, selected runtime and repeatable proposal version, blocked egress, bounded ZIP and HTML reads, and the escaped client export. All 61 catalog areas and the catalog mappings for the 60 generated packs are checked.

Chromium 153 passed a local Workerd smoke with a migrated isolated D1 database and a synthetic collector. The URL flow rendered PHP checkout review and downloaded the client HTML. The ZIP flow stayed local, selected Node, carried over the order's recorded visual editor, and saved only suggested additions to the module map. The proposed plan fit a 390 px viewport. The local session guard refused an unauthenticated assessment before contacting the collector.

URL coverage is one public page through the configured collector, up to four requests including redirects, with up to 512 KiB of inspected HTML. ZIP coverage is a standard archive of up to 25 MiB, 5,000 entries and 150 MiB declared expanded size. The planner reads file paths and up to one static homepage of 512 KiB. The browser does not send the archive to the planner endpoint. Controlled fixtures do not certify an arbitrary existing website, its hosting, credentials, live integrations or any proposed client build.

### URL proposal directions — 8 November 2026

Run `npm run test:pair -- website-proposal-directions` for three focused cases. They check scope separation, runtime choice, stable versions, Maps report attribution, safe client exports and the legacy ZIP workflow. The original website implementation pair also passed all six checks.

Local Chromium 153 at 390 px used an isolated D1 database and a synthetic collector. One URL request produced both drafts, each with its own version and client HTML download. Switching proposals reused the observation and the ZIP path still ran locally. The Maps link opens a search for the operator-entered business and location. Listing identity, the public Website button and owner approval require separate verification.

## Completion plan, Wave A — 7 November 2026

Starting revision `79b69d42542b0bacdcedf6b4288aaac977b5bff0`. The Linux run used Node 24.22.1, PHP 8.3.6 and Python 3.12.14. The local gate `npm run verify:all` passed with receipt `20261107092125851-33.json` in `test-results/verify-all/`. Its tracked diff SHA-256 is `b98150650f9c3de21073d9d474f361fa855d340bd100cb97f3654881ffc77a10` before this validation entry.

| Check | Result |
| --- | --- |
| Current stage 4 | 117 passed, 0 failed, 0 skipped |
| Archived regression | 522 passed, 0 failed, 2 historical skips |
| Universal Engine | 57 passed, 0 failed, 0 skipped; public contracts compiled |
| Root typecheck and lint | Passed; lint reports 0 errors and 567 warnings |
| Growth Rules and generated packs | Passed; 60 packs and 60 PHP twins |
| Documentation and registered base kits | Passed; 191 Markdown files, 618 local links and 3 kit archives |
| Application build | Passed; built Worker artifact and 31 RSC browser assets verified |
| Local browser smoke | Chromium 153 loaded `/welcome`, restored the CRM connections tab from its deep link, searched and cleared the module list, and displayed the explorer at 390px without page exceptions |

The `ue-alert-escalation` fixture now creates private files with mode `0600`. Its registry revision retains the earlier receipt. The new `client-outbound-transport` pair proves that a real loopback redirect receives no follow-up request, a mixed set of public and private addresses is refused, and a removed host cannot receive a queued webhook. Node and PHP use the same refusal behavior. `growth-rules` records the scoped source scan and its valid and invalid fixtures.

The reference kit and historical review tooling retain their archived bytes and use their own verification. The application lint fixes keep the existing screens and defer effects that read browser or network state until their asynchronous callbacks run. The PHP restore drill uses a CLI configuration inherited by the child process, including PDO SQLite.

Status remains provisional. Windows verification and the hosted drill with independently verified mail, webhook, uptime and restore evidence are open. Further scanner integration, Code Atlas and the later plan waves follow their stated gates.

## UE worker heartbeat — 5 November 2026

- **New:** `src/heartbeat.mjs`, `Store.touch`, `worker.heartbeat` command, heartbeat loop in `bin/worker.mjs`, worker and worker-credential health components, `/health` worker fields, `workerStaleMinutes` threshold; the shared test helper's worker token gains `worker.heartbeat` and its server passes the tenant.
- **New pair `ue-worker-heartbeat`** (3 tests), including the real worker process recording its heartbeat. Reran all UE pairs (29/29 with the new pair).
- **Runs here:** current stage 112/112; `tsc --noEmit`, `verify:client-kits` and `verify:schema` pass. The finished-stage regression suite was not rerun, because only engine code changed. No browser check.
- **Not run:** PostgreSQL upsert, external uptime monitoring.

## UE credential expiry reminders — 5 November 2026

- **New:** `installation.expiry` jobs scheduled on register and rotate; `Bridge.credentialCheck` opening routed credential alerts; rotation and revocation settle them; worker handler; console wording.
- **New pair `ue-expiry-reminders`** (3 tests).
- **Runs here:** current stage 109/109; `tsc --noEmit`, `verify:client-kits` and `verify:schema` pass. The finished-stage regression suite was not rerun, because only engine and console code changed. No browser check this time.
- **Found:** the engine worker's own token expires within 90 days and needs operator renewal (recorded in the bridge record).

## UE installation setup — 5 November 2026

- **New:** `src/installations.mjs` (register, rotate, revoke, list, token binding for bridge events); `GET /v1/installations`; credential component in the health view; revoked installations retired from the application state; console Installations section; contract update; test tokens `alphaAdmin` and `betaAdmin` in the shared helper.
- **New pair `ue-installations`** (2 tests). Reran all UE pairs (`ue-bridge`, `ue-alert-email`, `ue-alert-escalation`, `ue-health`, `ue-health-alerts`).
- **Browser check** on a local engine: register, rotate with overlap, revoke.
- **Runs here:** current stage 106/106; `tsc --noEmit`, `verify:client-kits` and `verify:schema` pass. The finished-stage regression suite was not rerun, because only engine and console code changed.
- **Not run:** a real host using a registered token; expiry reminders.

## UE health alerts — 5 November 2026

- **New:** health incidents open routed alerts (email, webhook, escalation) and are marked healthy again; the `health.stale` worker job raises missing-report alerts; installation times judged against the report time; console wording; shared helper `tests/helpers/ue-health-report.mjs`.
- **New pair `ue-health-alerts`** (3 tests). Reran: `ue-bridge`, `ue-alert-email`, `ue-alert-escalation`, `ue-health` (18/18).
- **Browser check** on a local engine with synthetic reports.
- **Runs here:** current stage 104/104; `tsc --noEmit`, `verify:client-kits` and `verify:schema` pass. The finished-stage regression suite was not rerun, because only engine and console code changed.
- **Not run:** a real host, mail provider or webhook receiver; job pruning.

## UE installation health — 5 November 2026

- **New:** `installation.health_reported` (contract updated) sent by the Node and PHP kernels from the kit cron scripts; engine storage of the latest report per installation; `GET /v1/health` with five separate dimensions; `health` operator thresholds; console Health section; PHP helper `tests/helpers/php-ue-health.php`.
- **New pair `ue-health`** (4 tests). Unknown-first view, healthy, stale, degraded, ignored older reports, overdue jobs, synthetic connection states, Node/PHP snapshot parity, a generated PHP client reporting from cron, payload refusals, business isolation, LOCAL mode and broken settings, failed sends, thresholds and kit wiring.
- **Browser check** on a local engine with synthetic reports: five cards, one healthy and one degraded installation.
- **Runs here:** current stage 101/101; `tsc --noEmit`, `verify:client-kits` and `verify:schema` pass. Client kernel code changed, so the finished-stage regression suite was rerun: 521 of 524 passed, with 1 failure and 2 not counted as passes. The failure, `tests/scrapling-security-f06.test.mjs` (Python egress matrix, unrelated to UE), passed when rerun alone; it has failed intermittently before.
- **Not run:** a real host's cron, PHP 8.1/Linux, health alerts, provider API and data-integrity checks.

## UE alert escalation and webhook — 5 November 2026

- **New:** operator `alertWebhooks` targets (private secret files, allowlisted https hosts), signed `alert.webhook` jobs, delayed `alert.escalate` checks with escalation email and `alert.escalated` webhook, route fields `webhook`, `escalateAfterMinutes` and `escalationEmail`, and console display and settings.
- **New pair `ue-alert-escalation`** (3 tests). Granted targets only, signature verification, escalation once when unacknowledged, not-needed when acknowledged, retries to failure, skipped and refused webhooks, operator settings and network-policy refusals. Reran: `ue-alert-email`, `ue-bridge`, `universal-engine-component`.
- **Browser check** on a local engine with synthetic alerts: escalation states and the recipients panel.
- **Runs here:** current stage 97/97; `tsc --noEmit`, `verify:client-kits` and `verify:schema` pass. The finished-stage regression suite was not rerun, because no client code changed.
- **Not run:** a real webhook receiver or mail provider, a remote engine host, multi-level escalation.

## UE alerts screen and alert email — 5 November 2026

- **New:**
  - engine console Care alerts section, with list, acknowledge, resolve and recipients;
  - `alert.configure`, `/v1/alert-route` and alert email jobs, sent by the worker over SMTP (nodemailer 10.2.1, pinned in `universal-engine/package.json`; run `npm --prefix universal-engine ci --ignore-scripts`);
  - `alertMailer` operator configuration;
  - shared test helper `tests/helpers/ue-test-server.mjs`.
- **New pair `ue-alert-email`** (4 tests). Recipients, queuing, delivery to a loopback SMTP server, duplicates, retries to failure, skipped sends, refusals, transport settings, screen safety and kit exclusion. Reran: `ue-bridge`, `universal-engine-component` (engine 57/57, kit 184/184).
- **Browser check** on a local engine with synthetic alerts: list, acknowledge with a note, resolve with a note. A missing catalog no longer stops alerts loading.
- **Runs here:** current stage 94/94; `tsc --noEmit`, `verify:client-kits` and `verify:schema` pass. The finished-stage regression suite was not rerun, because no client code changed.
- **Not run:** a real mail provider, a remote engine host, escalation rules.

## UE Bridge v0.1 — 5 November 2026

- **New code:**
  - kernel `ueSettings`, `growth_ue_outbox` and `ueEmit` (Node `kernel.ts`, PHP `Kernel.php`);
  - delivery in `bridge.ts` and `Bridge.php`;
  - care hooks in `Workflow.php` and `workflow.ts`;
  - kit cron delivery in both runtimes;
  - engine `src/bridge.mjs` with `/v1/alerts` and the `bridge.event`, `alert.acknowledge` and `alert.resolve` commands;
  - [contract](../../contracts/ue-bridge-v1.json).
- **New pair `ue-bridge`** (7 tests):
  - the full Node demonstration against a live engine HTTP server;
  - Node/PHP outbox parity;
  - a generated PHP client delivering from its cron over real HTTP;
  - contract and engine refusals;
  - settings parity;
  - delivery classification parity using scripted responses;
  - rollback atomicity and kit contents.
- **Runs here:** current stage 90/90. Regression of finished stages: 521 of 524 passed and 1 failed, `public egress Python socket/security matrix` (`tests/scrapling-security-f06.test.mjs`). It has failed intermittently before, and it passes when rerun alone. `tsc --noEmit`, `verify:client-kits` and `verify:schema` pass.
- **Not run:** a served Node kit, a remote engine host with TLS, email or webhook alert channels, browser checks.

## Expansion batch 4: linked capabilities; all 22 built locally — 5 November 2026

- **New packs:** `spend-control`, `order-operations`, `delivery-quality`, `process-insights`, `supplier-management`, `logistics`, `demand-planning` (60 packs, all with PHP twins).
- **Existing packs gained read views:** `expenses`, `field-service`, `online-store`, each with its PHP twin.
- **New pair `expansion-batch-4`** (11 tests):
  - C09 against the kit;
  - each full kit workflow with its exception actions, request by request alike on Node and PHP;
  - links with the real partner stores in one database, plus the manual and fail-safe modes;
  - refusals alike on both runtimes;
  - a generated PHP client whose partner modules create the same views and whose cron runs the seven care checks.
- **Runs here:** current stage 83/83. Regression of finished stages: 521 of 524 passed and 1 failed. The failure was `catalog-scope-honesty`: logistics was first mapped as a slice of `pickup-delivery`, which the restaurant kit already delivers, so it was remapped to `ecommerce`. After the fix, the full regression rerun has 0 failures out of 524 tests: 522 passed; the other 2 counted as neither passed nor failed. `tsc --noEmit`, `verify:client-kits` and `verify:schema` pass.
- **Not run:** a browser walk-through of batches 1 to 4, a served Node kit, PHP 8.1 or Linux, a real host.

## Expansion batch 3: recruiting, surveys, goals, sustainability and trade watch — 5 November 2026

- **New packs:** `recruiting`, `staff-feedback`, `goals-feedback`, `sustainability-records`, `trade-watch` (53 packs, all with PHP twins).
- **Kernel additions:** starting facts and table-like fields in the record layer, and exact decimal-string arithmetic in PHP (now shared with FX).
- **New pair `expansion-batch-3`** (8 tests):
  - exact conversion beyond 64-bit products;
  - the full kit workflow of each pack, request by request alike on Node and PHP;
  - refusals alike on both runtimes, including numeric-looking milestone keys;
  - generated kit contents;
  - a generated PHP client whose `growth-schedule.php` runs all five care checks.
- **Runs here:** current stage 72/72; `tsc --noEmit`; `verify:client-kits` and `verify:schema` pass.
- **Not run:** a browser walk-through of these packs, a served Node kit, PHP 8.1 or Linux, a real host.

## Expansion batch 2: security, compliance, contracts, disputes and continuity — 5 November 2026

- **New packs:** `security-events`, `compliance-workspace`, `contract-lifecycle`, `dispute-casework`, `continuity` (48 packs, all with PHP twins).
- **Record layer additions:** choice fields, lists that may be empty, and record checks that see the current time.
- **New pair `expansion-batch-2`** (8 tests):
  - the C15 port against the kit's `recovery()`;
  - the full kit workflow of each pack, request by request alike on Node and PHP;
  - refusals and guards alike on both runtimes;
  - generated kit contents;
  - a generated PHP client whose `growth-schedule.php` runs all five care checks.
- **Parity fix:** in PHP, a list-length message read the UTF-8 dash after `$min` as part of the variable name, so it lost its range. The kernel now uses braces.
- **Runs here:** current stage 64/64; `tsc --noEmit`; `verify:client-kits` and `verify:schema` pass.
- **Not run:** a browser walk-through of these packs, a served Node kit, PHP 8.1 or Linux, a real host.

## Expansion batch 1: tax, FX, risk and policy packs — 5 November 2026

- **Kernel record-workflow layer** and four new packs: `tax-workspace`, `fx-exposure`, `risk-register`, `policy-register` (43 packs, all with PHP twins).
- **New pair `expansion-batch-1`** (8 tests):
  - the C05 port against the kit's `convertFx`;
  - the full kit workflow of each pack, request by request alike on Node and PHP;
  - the shared record rules, pack refusals and guards alike on both runtimes;
  - generated Node and PHP kit contents;
  - a generated PHP client whose `growth-schedule.php` runs all four care checks.
- **Parity fix:** rows with equal times were ordered by random IDs, so Node and PHP could list evidence differently. Insertion order now breaks ties (cash-flow included).
- **Runs here:** current stage 56/56; `tsc --noEmit`; `verify:client-kits` and `verify:schema` pass.
- **Not run:** a browser walk-through of these four packs, a served Node kit, PHP 8.1 or Linux, a real host.

## Kernel evidence workflows and the cash-flow pack — 5 November 2026

- **Kernel service:** `kernel/node/workflow.ts` and `kernel/php/Workflow.php`.
- **New pack `cash-flow`** (Node and PHP), 39 packs in total.
- **New pair `cash-flow`** (6 tests):
  - the C04 projection port against the expansion kit's own function on five vectors;
  - a full scenario life, request by request alike on Node and PHP, with append-only history checked by SQL;
  - refusals and guards alike on both runtimes;
  - an operations backup, restore drill and restored copy;
  - a generated PHP client served by `php -S`, whose `growth-schedule.php` runs the care check;
  - generated Node and PHP kit contents.
- **Reran and passing:** universal-engine-component boundaries, module-pack-framework, php-module-kit, pack-schedule, php-kernel-helpers, queue-packs-php (53 tests with cash-flow); `tsc --noEmit`.
- **Browser check** in a generated PHP client, owner signed in. Creating a scenario and adding a flow work through the console forms. The projected end of 2500.00 EUR shows as below the 3000.00 EUR reserve. Running the care check opens the `cash_reserve` finding with its amounts. The independent steps need a second staff account; the parity tests cover them, not the browser check.
- **Console fix (all packs):** a view with an empty required parameter now asks for it instead of sending the query (the cash-flow views showed "The scenario is invalid." on load).
- **Not run:** a served Node kit, PHP 8.1 or Linux, a real host.

## Universal Engine component imported and isolated — 5 November 2026

- The review package `Growthfinal-Universal-Engine-Implementation-v0.1-review.zip` is in `universal-engine/` (operator-side infrastructure, its own `package.json`, excluded from the root typecheck). Install its pinned dependencies before its pair: `npm --prefix universal-engine ci --ignore-scripts`.
- Package audit reproduced on Windows 10, Node 24.22.0: the kit had 6 and the engine 3 Windows-only failures (directory `fsync`, read-only `fsync` handle, `URL.pathname` as a file path, POSIX file-mode and `SIGTERM` assertions). Repaired; now engine 57/57 and kit 184/184 here. Component contract typecheck passes.
- **New pair `universal-engine-component`** (3 tests): both suites inside the repository; Node and PHP client kits with every module selected contain no engine files, imports or dependencies; builders and generators never refer to it.
- **Not run:** the engine against a real PostgreSQL or R2 store, Linux, or a hosted deployment. Capability status is in [the expansion record](EXPANSION-CAPABILITY-RECORD.md).

## Stripe and PayPal in the admin panel; PayPal adapter — 5 November 2026

- **Payment providers view (owner)** in the payments console:
  - Rows for Stripe and PayPal: status, mode (Stripe test or live from the key prefix; PayPal sandbox or live), default provider, missing server settings by environment variable name, the webhook address, the last connection test and the last provider event.
  - Secret values are never returned. Keys stay in the server environment: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`.
- **Owner commands:**
  - `save-setup`: default provider, PayPal mode, and https return addresses, revisioned.
  - `test-provider`: a read-only call, either Stripe's balance or a PayPal access token. With keys missing it records which ones and makes no call.
- **PayPal adapter (Orders v2):**
  - `start-paypal` creates an order with a `PayPal-Request-Id`, so a retry returns the same order, and an exact decimal amount. It stores the approval link.
  - `reconcile` dispatches by provider. For PayPal it replays an unknown create, captures an approved order once (`growth-capture-<id>`), or applies a completed capture, only on an exact amount and currency.
  - Webhooks with `paypal-transmission-*` headers are verified by PayPal's `verify-webhook-signature` against `PAYPAL_WEBHOOK_ID` before anything is applied, and each event applies once. The handled events are capture completed or denied, order approved (captured then) and refunds.
  - `take-asks` uses the default provider and the saved return addresses.
  - Node and PHP twins.
- **New pair `payment-providers`** (4 tests), request-by-request Node/PHP parity against scripted Stripe and PayPal responses: provider overview and owner-only access, settings validation, connection tests, a PayPal create, replay and capture flow, verified, refused, duplicate, mismatched and refunded webhooks, `take-asks` through PayPal, and missing keys making no calls.
- Reran and passing: payment-requests (Node and PHP), store-checkout, pack-schedule, commerce-authorities, module-pack-framework, php-module-kit, php-kit-webhooks, audit-p0-fixes.
- **Browser check (generated PHP client, owner signed in):** the providers table, saving PayPal as the default, and a PayPal connection test without keys reporting the missing names.
- **Not run:** a real Stripe test account or PayPal sandbox account. That needs the owner's credentials in the server environment.

## Neutral member page for PHP clients — 5 November 2026

- **What PHP clients with `accounts` now get:**
  - `public_html/mano.html`, built on the kit's customer API: registration, sign-in, sign-out and account deletion. It adds the newsletter switch with CRM, and the loyalty card and joining with loyalty.
  - A generated `GET /api/auth/me` route to the overlay's `PublicApi::me`.
  - The home page links "My account" again.
- **Found in the browser:** on an accounts-only client the engine's `/api/me/erase` answers "Module not enabled", because it needs CRM or loyalty. Such clients now get the generated `POST /api/me/delete-account` (`GrowthMemberApi`). It requires `confirm: true` and, in one transaction, deletes the user's push subscriptions and linked accounts, clears the user link on orders, and deletes the `User` row. The signed session cookie then no longer resolves.
- **Browser check (generated PHP client served by `php -S`):** register, session shown, sign out and in, refusal without confirmation, deletion, signed out.
- **New pair `php-member-page`** (3 tests): the same flow over HTTP on a generated client, including the old session no longer resolving and the deleted account's sign-in being refused; deletion without a session refused; the page following the selected modules; no member page or routes without accounts; no template identity.
- **`php-staff-signin` reopened and revised:** the member link now points at a page that exists.
- **Limit:** the test kit helper builds from the growth1 archive, which has no customer-value engine, so the newsletter and loyalty parts were checked only in the generated source, not run.

## Acceptance scenario A in a browser; PHP staff sign-in; resolver matrix — 4 November 2026

- **Browser journey (built-in browser, generated PHP client served by `php -S` through the real kit router; modules admin, appointments and accounts):**
  - The home page links to "Book an appointment" and to the staff page.
  - `appointments.html` showed Europe/Vilnius slots. A test booking at 09:00 was confirmed, stored as 07:00Z (UTC+2).
  - The 60-minute service plus its 15-minute buffer removed 09:00, 09:30 and 10:00.
  - "Bookings on this device" listed the booking. Cancel worked; its `confirm()` was stubbed in the page for the automated click. The slots came back.
  - After signing in (below), `appointments-admin.html` showed the calendar and configuration.
- **Findings from that journey:**
  1. Generated PHP clients do not ship the kit's exported `/admin`, `/mano` and `/virtuve` pages. The builder removes them, and they would carry the template business's name and phone (counted in the page HTML and 11 shared script chunks).
  2. Nothing replaced the sign-in, so staff pages pointed to a missing `/admin`, and the home page linked "My account" to a missing `/mano`.
  - Fixed: PHP clients now get a neutral `public_html/admin.html` on the kit's own session API (`/api/admin/login`, `/api/admin/session`, the forced first password change through `/api/admin/settings` or `/api/admin/staff`, logout). It links the selected modules' staff pages, and the home page no longer links a member page on PHP.
  - Still open: no member page in generated PHP clients. A per-client rebuild or runtime branding of the exported pages is an owner decision.
  - The rebuilt member page itself loads (checked by serving it). In generated clients it is not shipped for the identity reason above.
- **New pairs:**
  - `php-staff-signin` (3 tests): the sign-in page, an owner session with a random test password set through `cron.php owner-password`, a staff API with that session, a refused wrong password, no template identity, and no member link on PHP while Node keeps it.
  - `resolver-matrix` (4 tests, delivery plan W1-c): on both runtimes, CRM-only, loyalty-only (with its accounts prerequisite), intake-only, appointments-only, none and all four resolve without blockers, and every selection builds a kit with exactly its sources. Visible blockers: `runtime-adapter-required` for `social-login` on PHP and `vertical-adapter-required` for `menu` on a general business. Unknown or duplicate modules are refused, and a blocked selection does not build.

## Node intake and appointments on the module kernel — 4 November 2026

- `SqliteIntake` and `SqliteAppointments` now extend the kernel's `ScopedStore`: they use its transactions and connection handling, and the overlap trigger is translated in `translate`.
- `IntakeError` and `AppointmentError` extend `ModuleError`, with the same names and codes.
- Their files, routes, tables, pages and HTTP answers are unchanged. The generated kit store imports `./growth-kernel`, and Node kits that select either slice ship the kernel.
- New pair `standalone-on-kernel` (4 tests).
- Reran and passing, with no test revision needed:
  - every kept intake and appointments pair (11 pairs);
  - `intake-php` and `appointments-php`, so parity still holds;
  - `module-pack-framework`.

## Scheduled pack commands and first-need partner setup — 4 November 2026

- **Scheduled commands:**
  - A pack may declare `scheduled` commands in `module.json`. The generator refuses owner or unknown commands, and accepts body fields only from named environment variables.
  - Payment requests schedules `take-asks` every 15 minutes, with return addresses from `GROWTH_CHECKOUT_SUCCESS_URL` and `GROWTH_CHECKOUT_CANCEL_URL`.
  - Kits with a scheduled pack get one cron entry point, run as the actor `scheduler` for enabled modules only: `node --import tsx scripts/growth-schedule.mts` on Node (through the kernel's `growth-kernel-schedule`) and `php ~/almachaab-app/growth-schedule.php` on PHP (command line only).
- **First-need setup (audit P1-9, initialize deterministically):**
  - When an enabled partner has not migrated yet, `ScopedStore.integration` sets it up before reading.
  - Node kits register the selected packs' stores in a generated `src/lib/growth-integrations.ts`, which every pack route imports. PHP kits load and migrate the partner pack through `Route` and `Runtime`.
  - Found by the new end-to-end test: on a fresh PHP client every payment-link order had been refused until someone opened payment requests.
  - A failed setup still fails safely, as "not set up".
- **New pair `pack-schedule`** (stage 4, 5 tests):
  - the Node scheduler, including disabled, owner, unknown and failing jobs;
  - first-need setup, including a failing setup;
  - kit outputs;
  - a generated PHP client where an order placed over HTTP is taken by `php growth-schedule.php` exactly once.
- Reran and passing: the 13 related pairs (integrations, commerce, checkout, kits and the affected packs).
- Results:
  - Stage 4: **21 tests, 21 passed**.
  - Regression: **524 tests, 521 passed, 1 failed, 2 historical skips**. The failure is `tests/scrapling-security-f06.test.mjs` (the public egress socket matrix), which failed under load and passed when rerun alone. This is the known timing flake.
  - `tsc --noEmit`: PASS.

## Online-store checkout through payment requests — 4 November 2026

- **The flow:**
  - An online-store order placed with the `payment-link` mode records a payment ask in the kernel-owned `growth_payment_asks` ledger (order number, total, currency). This happens only when payment requests is enabled.
  - The payment requests command `take-asks` turns each ask into one payment request; its idempotent request key comes from the ask. When Stripe is configured and return addresses are given, it also starts a Checkout session.
  - The customer's order view shows the payment state and checkout link through `growth_payment_status_v1`, which now includes `checkout_url`.
  - A verified Stripe event marks the payment paid, and the store's `reconcile-payments` then marks the order paid on the exact match.
  - Cancelling an order withdraws its ask. The next `take-asks` cancels an unpaid payment, or lists a paid one for a refund.
- **New pair `store-checkout`** (stage 4, 4 tests), with scripted provider responses only:
  - Node with both packs in one database: placing, the checkout link, a paid event and reconciliation.
  - Node/PHP parity per pack: asking, withdrawing, a refused checkout, take-once, cancel and refund attention.
- Reran, all passing:
  - online-store-php, payment-requests (Node and PHP), commerce-authorities, store-till-node;
  - module-pack-framework, php-module-kit, php-kit-webhooks.
  - `tsc --noEmit`: PASS.
- Limits:
  - `take-asks` is a staff command meant to run on a schedule; the kits do not schedule it yet.
  - No real Stripe account was used. Live use needs the client's Stripe keys and a webhook secret.

## Intake and appointments on PHP; optional partners in the selection screen — 4 November 2026

Stage 4, local Windows 10, Node 24.22.0, PHP 8.3.36.

- **PHP twins of the standalone slices** are in `client-runtime-adapters/standalone/php/`: `Intake.php`, `Appointments.php` and the router classes `GrowthIntakeApi.php` and `GrowthAppointmentsApi.php`.
  - They run on the PHP module kernel (`ScopedStore`, `V`, `Time`) with the same tables, overlap triggers, error codes, stored JSON, replay and erasure rules as `intake-node.ts` and `appointments-node.ts`. A client database therefore moves between runtimes unchanged.
  - The builder installs them, the PHP kernel, the same two pages per slice and the same routes in PHP kits. The manifest records the PHP source digest. The backbone marks PHP intake and appointments `limited`.
- **New pairs**, each run with `test:pair` and recorded with `test:complete`:
  - `intake-php`: 5 tests.
  - `appointments-php`: 5 tests.
  - Both use `tests/helpers/standalone-parity.mjs`, which runs one request script through the generated Node routes and through the PHP twin (`php-standalone-harness.php`) and compares the normalized answers and stored rows.
  - Covered: forms and publishing; submit replay, conflicts and erasure tombstones; inbox paging; owner rules; guards, content types, size bounds and smuggled fields; public rate caps; slots with buffers; DST gaps in Europe/Vilnius and America/New_York; staff reschedule; export.
  - Each pair also serves a generated PHP client with `php -S` through the real kit router and sessions.
- Kept stage-3 tests revised: `standalone-intake-node` behavior and `standalone-appointments-node` boundaries. They had asserted that a PHP build refuses these modules; they now check that the PHP kit ships the twin and no Node route. Both revisions are recorded in `tests/archive/stage-3.json`.
- **Optional partners:** the dossier's solution library (`app/dossier/solution-library.tsx`, the live selection screen in the client plan) lists the resolver's `recommended` partners under "Works well with" as optional add buttons. None is added automatically, they are not counted as chosen, at most six are shown, and they are disabled when the scope is locked or full.
  - Pair `solution-suggestions-ui` (2 tests) server-renders the component with the real catalog.
  - The same buttons were added to `app/services/service-experience.tsx`, but that component is not mounted on any page in this tree.
  - No browser session was run: `/client-plan/<token>` needs a real shared plan.
- Results:
  - Stage 4: **10 tests, 10 passed**.
  - Regression: **524 tests, 522 passed, 0 failed, 2 historical skips**.
  - `tsc --noEmit`: PASS. Both standalone source generators report current.
- Not run: PHP 8.1, Linux, a real PHP host. Timestamps and wall-clock-dependent values (Retry-After, default calendar range) are compared for presence only, because the Node routes read the system clock.

## Test stage 3 closed — 4 November 2026

- `npm run test:close-stage` (run from PowerShell with `PHPRC` and `PYTHONUTF8=1` set as `scripts/local-verify-env.sh` sets them) ran stage 3 together with the kept regression tests: **524 tests, 522 passed, 0 failed, 2 historical skips**.
- It recorded `tests/archive/stage-3.json` with **182 kept files** (path, hash, origin) and opened **stage 4** with an empty registry.
- The first close attempt was refused, and nothing was archived:
  - A kept `test-stages` check required fewer than 50 current-stage files, so it could never pass while a long stage was being closed. It now states the intent exactly: the everyday run is the current registry's pairs and no kept regression file. The revision is recorded in `tests/archive/stage-2.json`.
  - `tests/scrapling-security-f06.test.mjs` failed once under load and passed on its own (the known timing flake).
- After the close:
  - `node tests/run-all-tests.cjs` reports that stage 4 has no tests yet.
  - `--regression`: **524 tests, 522 passed, 0 failed, 2 historical skips**.
- New work registers its pairs in stage 4. Not run: Linux, PHP 8.1.

## Stage fully green on Windows; PHP member pages rebuilt — 4 November 2026

Local Windows 10, Node 24.22.0, PHP 8.3.36, Python 3.12.10, with `source scripts/local-verify-env.sh`.

- **Current stage: 361 tests, 361 passed, 0 failed.** The 7 earlier failures were fixed as follows:
  - Portable paths: `fileURLToPath` instead of `URL.pathname`.
  - CRLF-safe parsing of Python output.
  - The intake test helper closes its SQLite handles on Windows paths before cleanup.
  - The PHP backup's owner-only `0600` check now runs on POSIX hosts only (`tests/client-runtime/php-operations.php`). Windows has no POSIX modes.
  - The PHP member-page export was rebuilt.
- **PHP member pages rebuilt** with `node scripts/build-php-member-pages.mjs`:
  - The tracked Node kit was extracted to a scratch folder and installed with `npm ci`.
  - The Rust-free Prisma client was prepared with `scripts/prepare-real-prisma.mjs`, which now starts `npm.cmd` through a shell on Windows.
  - On Windows the build script patches only its scratch copy of the kit's `build-static.mjs` to use a directory junction instead of a symlink. It fails closed if that line changes.
  - The new `sourceSha256` is `66687648…`, the current Node and engine digest.
  - `python3 scripts/upgrade-client-kits.py` rebuilt the three adapter 4 archives. The Node kit now also carries the 3 November engine changes. `npm run verify:client-kits`: PASS. The engagement source overlay was regenerated.
- Reopened with recorded revisions and completed again:
  - `engagement-source-overlay`, `php-member-pages`: Windows paths and CRLF.
  - `quotes-node`: its forged-key case equalled the real link about 1 run in 64.
  - Kept regression files were revised in the stage ledgers (`tests/archive/stage-1.json`, `stage-2.json`): `engagement-ledger` behavior and boundaries, and `test-stages` behavior.
- **Regression: 163 tests, 160 passed, 1 failed, 2 historical skips.** The failure is `test-stages`: it expects the current stage to hold fewer than 50 files, and stage 3 now has 182. This was the signal to close the stage; the owner approved, and stage 3 was closed the same day (see above).
- `npm run typecheck`: PASS. `generate-client-module-packs.mjs --check`: current.
- Not run: Linux, PHP 8.1, a browser check of the rebuilt member pages, a real host. Nothing was pushed, deployed, sent or charged.

## Audit fixes P1-7 to P1-11 — 4 November 2026

Same machine and runtimes as below. Each pair was run with `npm run test:pair` and recorded with `test:complete`.

- `catalog-scope-honesty` (P1-7/8), 4 tests:
  - Solutions now separate `requires` (technical and safety prerequisites, added automatically) from `recommends` (optional partners, listed as `recommended` and never added).
  - Every area resolves alone on Node and PHP, and an empty selection resolves to nothing.
  - Packs declare `partialSolutions` in `module.json`. Those solutions keep their own delivery type and read "Partial source slice (…)". The affected areas are backups, monitoring and hosting (operations), both AI assistants (draft-review), the voice receptionist (scripted IVR), web chat (approved answers only), data sync (one-off import) and ecommerce (no gateway or shared stock).
- `optional-integrations-selection` (P1-9), 4 tests:
  - Check-in and classes read memberships, and accounting reads invoicing, only when the client enabled that module. Node kits register `clientModuleEnabled` with the kernel; PHP kits use `Alma\GrowthModules::enabled`.
  - A leftover view from a disabled module is ignored.
  - An enabled partner whose view does not exist yet is refused as not set up, instead of being read as absent.
- `commerce-authorities` (P1-11), 4 tests, Node with all three packs in one database plus Node/PHP parity per pack:
  - The online store can make inventory its stock authority (`stockAuthority: 'inventory'`). Orders then hold stock in the kernel-owned `growth_stock_holds` ledger, and inventory counts unapplied holds as unavailable to counter sales, counts and reservations.
  - Cancelling an order releases its hold.
  - Inventory's `apply-holds` records each completed order as one sale movement, and a replayed request records nothing twice. Unknown SKUs or missing stock are reported and left pending.
  - `reconcile-payments` applies a paid payment request (from the `growth_payment_status_v1` view) only on an exact single match of reference, amount and currency. Several payments, a mismatch or a refund are listed for staff and never applied.
- P1-10: the operations pack's title, story and console text now say it covers the module database only, not a whole-client restore.
- Reopened with recorded revisions and completed again:
  - `module-pack-framework`: a partial slice is no longer client-kit.
  - `optional-integrations-selection`: an enabled partner that is not set up fails safely.
- Reran, all passing:
  - online-store-php; inventory and payment-requests (Node and PHP);
  - check-in-php; classes, accounting (Node and PHP); memberships-checkin-node; store-till-node;
  - operations (Node and PHP); php-module-kit; audit-p0-fixes.
- `npm run typecheck`: PASS.
- Current stage: **361 tests, 354 passed, 7 failed**, the same known environment failures.
- Still open:
  - A whole-client restore on a clean host (kit database, uploads, secrets, offsite encryption, RPO/RTO).
  - A checkout gateway linked to the online store.
  - Showing `recommended` partners in the selection UI.
  - Check-in records eligibility only. It does not use up visits; deducting visits stays a staff action in memberships.

## Audit fixes (P0-1..5, P1-6, P1-12, P2-13) — 4 November 2026

Same machine and runtimes as the section below. The fixes respond to the external audit of `51de890`.

- New pair `audit-p0-fixes`: 6 behavior and 4 boundary tests, passed and recorded. They check both runtimes request by request:
  - complete messaging export beyond 200/500 rows, with no other business included;
  - caller erasure beyond 500 callbacks;
  - public members-only class bookings refused, and staff bookings accepted;
  - 5xx answers and interrupted sends become `uncertain` and are never retried, while 429 is retried;
  - a replayed enqueue does not send again;
  - SMS segment counts for GSM extension characters and emoji;
  - the exact safe-integer money limit.
  - The Node bounded reader stops an endless body without `Content-Length` just past 256 KiB.
- Reopened with recorded revisions and completed again:
  - `messaging-php`: 5xx answers are now uncertain.
  - `classes-node` and `classes-php`: members-only classes are booked by staff.
- Reran the affected pairs, all passing:
  - messaging, payment-requests, call-handling and automations (Node and PHP);
  - `module-pack-framework`, `php-kit-webhooks` and `php-module-kit`.
- `node scripts/generate-client-module-packs.mjs --check`: current, 38 packs, 38 with PHP twins.
- `npm run typecheck`: **PASS (0 errors)**. The target is ES2020 for the BigInt literals. The kit `@/lib/auth` and `@/lib/growth-modules` aliases resolve to the type-only `client-runtime-adapters/standalone/kit-host-contract.ts`, and the intake and appointments aliases resolve to their standalone sources. The three typing errors are fixed.
- Current stage: **349 tests, 342 passed, 7 failed**. These are the same known Windows-path, POSIX file-mode and stale PHP member-page export failures.
- Known limitation: members-only classes cannot be booked publicly until member sign-in exists.
- Still open from the audit: P1-7/8, P1-9, P1-10, P1-11 and P2-14/15 (see the [delivery plan](GROWTH-OS-DELIVERY-PLAN.md)).
- Nothing was pushed, deployed, sent or charged.

## PHP module kernel and PHP twins of all 38 packs — 4 November 2026

Local Windows 10, Node 24.22.0, PHP 8.3.36 (repository-local ini via `source scripts/local-verify-env.sh`), Python 3.12.10.

- `node scripts/generate-client-module-packs.mjs --check`: **current, 38 packs, 38 with PHP twins**.
- New pairs, each run with `npm run test:pair` and recorded with `test:complete`:
  - Kernel and harness: `php-kernel-helpers`, `human-handoff-php`, `queue-packs-php` (14 queue packs, 28 tests).
  - One `<id>-php` pair for each of the other 23 packs.
  - Real-kit pairs: `php-module-kit` (a generated PHP client from the pinned Getspace kit served by `php -S` through the real kit router, with real owner sessions) and `php-kit-webhooks` (signed Stripe callbacks, the Meta handshake with dotted query keys, forged, stale and oversized callbacks).
  - Parity is request by request: identical normalized answers, stored rows (byte-identical snapshot, plan, order, import and rule JSON) and outbound provider requests (Stripe, Twilio, Meta, automation webhooks) against scripted responses.
- Reopened with recorded revisions: `module-pack-framework` and `php-module-kit`. Their PHP-refusal checks now mark one pack as not PHP-ready, because every pack has a twin.
- Fixed while porting: the PHP timestamp parser had accepted `""` and free text such as `tomorrow` (it is now strict ISO 8601 or RFC 2822, as Node accepts). PHP `trim` was ASCII-only (it is now JavaScript trim). Integral float JSON numbers were printed as `8.0`. The PHP webhook route now keeps dotted query keys that `$_GET` would rewrite.
- Known PHP differences, accepted and documented:
  - An empty JSON array where an object is expected is accepted as an empty object.
  - Without the `intl` extension, NFKC folding is skipped in web-chat matching and e-sign name comparison.
  - A date-time without an offset is read as UTC; Node reads it as server-local time.
- Current stage: **339 tests, 332 passed, 7 failed**. The failures are the same known Windows-path, POSIX file-mode and stale PHP member-page export items listed below. None is in the module kernel or packs.
- At the time of this run, `tsc --noEmit` was red (fixed later the same day, see the audit section above):
  - BigInt literals in `kernel/node/kernel.ts` with the ES2017 target.
  - Unresolved kit `@/lib` aliases in the standalone route adapters.
  - Three typing errors: `classes/store.ts`, `memberships/store.ts` (unknown to boolean) and `automations/store.ts` (`trigger` used before assignment).
- Not run: PHP 8.1, Linux, a full generated-app build, a real host, real provider accounts. Nothing was pushed, deployed, sent or charged.

## Complete Windows checkout, native PHP privacy and standalone appointments — 3 November 2026

Local Windows 10 run at `main` `f8ed4ee` plus this change; Node 24.22.0, PHP 8.3.36 (WinGet), Python 3.12.10. `source scripts/local-verify-env.sh` (with `PYTHON_DIR` when `python3` is not on PATH) writes an ignored `.sites-runtime/php/php.ini` that loads PDO SQLite and the kit extensions and sets `PYTHONUTF8=1`. The clone needs `git config core.autocrlf false`; CRLF conversion otherwise breaks 1,621 recorded hashes.

- **Inventory: 1,706 / 1,706 `SHA256SUMS.txt` rows match**, including all 13 kit and member-page archives that earlier checkouts lacked. `npm ci` completed (seven install scripts — esbuild, sharp, workerd, unrs-resolver — are blocked by the npm allow-list and were not run).
- **Native PHP `merged-contact-privacy-php`: 2/2 passed on PHP 8.3.36** (receipt `tests/completed/merged-contact-privacy-php-20261103192834427.json`). PHP 8.1 was not available and was not run.
- New pairs: `standalone-appointments-store` 11 tests, `standalone-appointments-node` 5 tests, `appointments-slot-bounds` 2 tests — all passed and recorded. The first two were rerun with `test:pair` on the final store after the slot-bound change and still pass. They cover DST gap/repeat instants in Europe/Vilnius and America/New_York, buffers, a database overlap trigger, a four-worker race (one confirmed, three `slot_taken`), rollback, tenant isolation, staff/owner permissions, origin and field smuggling on the generated routes. Route authorization is injected; no browser, real kit build or host was exercised.
- Current stage: **160 tests, 153 passed, 7 failed**. Regression: **163 tests, 154 passed, 7 failed, 2 historical skips**. `verify:docs` PASS. `tsc --noEmit` reports only unresolved kit `@/lib/...` aliases in the standalone route adapters (intake's pre-existing ones and the new appointments ones); no other type errors.
- Windows-environment failures, not product defects: `new URL(...).pathname` paths (`engagement-source-overlay`, `engagement-ledger` ×2, `test-stages` ×4; `generate-client-engagement-overlay.mjs --check` itself reports current), a POSIX `0600` backup-mode assertion (`client-operations`), deleting a still-open SQLite file (`intake-runtime-persistence` ×2), Python `\r\n` output in a route comparison (`php-member-pages` route check). One Scrapling concurrency-cap test failed once and passed on rerun (timing).
- **Real open findings:** (1) the tracked PHP member-page export is stale — its `sourceSha256` `fdb6409c…` no longer matches the current Node/engine digest `66687648…` after `f8ed4ee` changed engine sources, so `upgrade-client-kits.py` refuses PHP kit regeneration until `scripts/build-php-member-pages.mjs` is rerun from an installed Node kit; (2) `tests/alma-kit-capabilities.test.mjs` expects CRM remaining-work text matching `/blocked.*consent/`, which `f8ed4ee` replaced. Neither was changed here; the intended wording is an owner decision.
- Not run: PHP 8.1, Linux, a full generated-app build, browser journeys, real Prisma, actual host, backup/restore drill on a host, providers. No push, deploy, message or payment.

## Main synchronization preparation — 3 November 2026

- On the recovered local source, **77 focused Node tests passed**: 17 module layer, 22 intake, 21 CRM/backbone and 17 privacy/provenance. Documentation and generated runbook, intake and engagement overlay checks passed; isolated strict TypeScript checks passed for the intake and layer libraries. Project persistence/authentication use fixtures and UI tests use server-rendered React.
- The available test dependencies were borrowed locally for the focused checks: React/React DOM 19.2.6 versus the lockfile's 19.2.8, TypeScript 5.9.3 and matching Drizzle 0.45.2. A locked full install/build, native PHP, real providers, actual browser/host and current-host recovery were not run. Four unchanged archives were present in the GitHub tree but unavailable as bytes to this checkout; full archive verification is still open.
- The GitHub PR baseline matched all 1,624 available source blobs and modes in the reconstructed local baseline; the four missing archives were retained separately in GitHub. The local inventory has only path, size and SHA-256 rows, with no removed entries, and current present files matched their recorded hashes. This is not verification of the four unavailable bytes or a deployment approval.

## Module layer reviews and observations — 3 November 2026

- In the reconstructed local checkout, Node 24.22.1 passed four newly registered pairs: **17 tests** across runbook coverage, layer/runtime evidence, project mutation boundaries and React server rendering. All 61 catalog IDs map to the original runbook cards and ten distinct categories; the generated plan and source hash agree. These are tests of the review feature, not 610 passing module implementations.
- D1 persistence, retry, stale revision, required authentication and view-only denial use local D1 and identity fixtures. UI tests use server-rendered React and do not exercise interactions in a browser. Isolated strict TypeScript checks passed for the pure layer sources and the panel/library with sibling/project type stubs. The available React was 19.2.6 while the lock expects 19.2.8; a full installed-dependency build was not run.
- Recovered standalone Node intake source passed **22 tests** across storage, bounded HTTP, rate limiting, pagination, generated routes and SQLite persistence/backup fixtures; **21** existing client-backbone and CRM tests also passed. The copied generated source was stale and was regenerated from its canonical files. Isolated strict TypeScript checks passed for intake storage, runtime and HTTP helpers. Route authorization in tests is stubbed; a full generated-client build, browser, edge and actual-host recovery remain open. Node intake can be selected without CRM, loyalty, payments or email; PHP selection fails closed.
- Operator observations distinguish the selected build, configuration, environment, runtime, module and business. They do not automatically verify a running installation or grant client acceptance. The existing acceptance gate is unchanged. Project history is limited in the UI; the view warns if older events are outside the 1,000-event window.
- The scratch workspace reverted to an older checkpoint. Previously reported local appointment and catalogue drafts were not recovered; an earlier dirty checkout is preserved separately. At the recovery checkpoint, GitHub PR #5 was at `06104557c6a88512765a6f231889808cd80b0d74`. The earlier automatic reviewer rejected an inventory upload because it contained repository paths, hashes and metadata, despite the user's prior yes; check the current GitHub state separately.
- The four previously noted source archives are unavailable. Native PHP, the locked full build, an actual browser, real providers and intended-host/client acceptance were not run. No deploy, provider operation or customer communication was performed.

## Merged-contact privacy and generated-source identity — 2 November 2026

- Against the reconstructed PR #5 source (`06104557c6a88512765a6f231889808cd80b0d74`, four unchanged binary archives unavailable), Node 24.22.1 passed **139** engine/SQLite/contract tests, **21** existing backbone/CRM tests, and **17** focused tests for merge-chain privacy, consistent access-export transactions, retained alias identifiers, source overlay, file-change provenance and generated-archive identity. Golden vectors match; the generated SQLite schema and engagement overlay are current. Strict isolated TypeScript checks pass for the modified engagement sources and overlay. These are local results, not CI or a deployed client.
- The merge tests cover funded and closed accounts, long and large families, historical consent, cross-business separation, cycles and transaction rollback. A two-connection SQLite test verifies that a concurrent writer cannot split an engagement export across states. PHP export SQL was executed against SQLite from Node, but this is not PHP runtime execution. `merged-contact-privacy-php` is an active native PHP/PDO contract: PHP is absent here, so the contract and PHP 8.1/target-host behavior remain unverified.
- Source generation checks a pinned engine-file baseline before installing the updated CRM/loyalty overlay. `growth-client.manifest.json` records the exact input ZIP hash; `CLIENT-SOURCE-CHANGES.json` records added, modified and removed files. New source receipts and storage keys identify the generated ZIP bytes. The staging health check compares a manifest only; it does not attest the ZIP or deployed code.
- The original four archived inputs, a full dependency installation/build, real Prisma execution, native PHP, real provider tests, intended-host acceptance, browser journeys and actual backup/restore remain open. Twelve locally reassembled Node/PHP kit and module combinations had matching pinned engine inputs and passed structural assembly; these candidate archives do not match the original complete archive hashes and the PHP member-page archive is absent. They are fixtures, not release artifacts. Existing installed clients need a reviewed upgrade.
- An earlier automatic review blocked uploading a refreshed full-repository checksum inventory to GitHub because it contains repository paths and metadata. The local inventory was refreshed; four unchanged archive hashes were retained without their bytes, so verify the complete inventory in a complete checkout before release.
- Engagement contact erasure does not complete erasure in legacy links, free text, other modules, providers or backups. Those stores and applicable retention rules need separate implementation and verification. No production data, providers or deployments were changed.

At the 2 November storage checkpoint, the standalone Node intake storage pairs passed **8 tests** and a strict isolated TypeScript check: form revision/notice snapshots, duplicate and conflicting submission keys, isolated inbox/state changes, erasure tombstones, rollback, safe answer keys and a real two-connection same-token race. Subsequent recovered Node routes and fixture results are described above. Answer erasure does not cover backups or other modules.

## Standalone CRM and loyalty selection — 2 November 2026

- The `standalone-crm` pair exercises a generated CRM-only Node route against the real in-memory SQLite contact store, including search, matching, absent consent, unauthorized and invalid requests, ambiguous matches, module guards and generic-program gating. The PHP assertions inspect generated source; they do not execute PHP.
- CRM-only, loyalty-only, combined and neither-module staging packages were generated from locally reassembled Node and PHP kit sources. This checks source assembly and guard insertion, not installation, production startup or provider delivery. The PHP source assembly did not include the unavailable prebuilt member-page archive. The directory's add/search interaction was also checked in a browser with an in-memory mock; it did not exercise an authenticated kit server.
- The pure Node engine/SQLite/contracts suites passed **139 tests** and the engine vectors matched. The retained backbone suite passed **8 tests**; the retained contact and consent suites passed **12 tests**. These are new local runs, not CI or hosted results.
- The current environment lacks PHP and the PostgreSQL test dependency. Offline dependency installation was attempted but required packages were not in the cache, so the PHP runtime/8.1 checks, PostgreSQL tests, full project build, real Prisma runtime, real provider and actual-host checks remain open. No deployment or customer message was made.
- The source inventories retain the previously recorded hashes for four unchanged binary archives unavailable in this checkout; changed and added source was hashed locally. A complete checkout must verify the whole inventory before a release.

## Scan archive (Growth Decisions A–B) and review page languages — 29 October 2026

Same container. Nothing below is CI, a deployment or a live provider call.

- Migration `0078_market_observations` (also in the runtime bootstrap and Drizzle schemas). The migration chain and upgrade-transition tests (kept stage-1 suites) were revised with recorded revisions: 77 files, 41 marked by the bootstrap fixture, 202 tables.
- Pair `scan-archive`: recorded DataForSEO answers through the real orchestrator, real SQL on the D1 stand-in and an in-memory R2. Covers archive with raw answer, reuse at no cost for another business, forced fresh and expired answers, runs without an archive unchanged, blueprint reuse without counting requests, backfill once without changing scans, prior knowledge without other businesses' private data, credentials kept out, archive failure not losing a paid answer.
- Pair `review-languages`: every fixed text has a Lithuanian translation; the browser walk switches the PHP owner page to Lithuanian on phone and desktop.
- Stage 3: 73 tests pass. Regression: 161 pass, 2 historical skips. Full release set (`--all`): 236 tests, 234 pass, 2 skips.
- Not run: a live DataForSEO call (no credentials here; it costs money), the Scan archive panel in a browser.

## Phases 8–11: PHP member page, newsletter gate, onboarding, owner controls, operations — 29 October 2026

Same container (Node 24.22.1, PHP 8.3.6, headless Chromium). Nothing below is CI, a real host or a real mail provider.

- Engine 0.8.0: **145 tests pass**; PHP reproduces all **1,125** golden-vector comparisons (420 simulator cases added). Store tests show the simulator matches what is booked and the integrity check finds a tampered balance.
- PHP contracts all PASS, including the new `php-mail-readiness.php`, `php-launch.php` and `php-operations.php` (restore drill in a separate process). `node-engagement.mts` PASS on the stand-in and on the real Prisma Client, with the newsletter gate, owner controls and operations blocks.
- Browser (`tests/client-runtime/php-member-page-browser.mjs`): on the PHP kit served by `php -S`, phone and desktop: join, friend code, tier and boost, newsletter switch kept after reload, a friend joining with the code, the rewarded invitation; the owner's review page with checklist, health, simulator and ledger check. No page errors or failed requests.
- Stage 3: 55 tests pass; regression 163 tests, 161 pass, 2 historical skips. Kits rebuilt; `verify-client-kits.py` PASS for all three archives.
- Not run: GitHub Actions (all runs in the repository end in `startup_failure`), the Node kit's pages and the Growth OS panel in a browser, PHP 8.1, a real host.

## Referral release and cancel — 28 October 2026

- Engine 0.7.0: **141 tests pass**; PHP reproduces all **705** golden-vector comparisons (release rule cases added). Referral tables from 0.6 are rebuilt with their rows (tested).
- `php-referral-release.php` and every other PHP contract PASS; `node-engagement.mts` PASS on the stand-in and on the real Prisma Client.
- Not run: a browser, PHP 8.1, GitHub Actions, the kit's production Prisma engine.

## Tier benefits and overrides — 28 October 2026

Same container. Nothing below is CI, a browser check or a deployment.

- Engine 0.6.0: **138 tests pass**; PHP reproduces all **673** golden-vector comparisons (effective tier, boost, thank-you and tier-only reward cases added).
- Kit contracts: `php-tier-benefits.php` (5 groups) and all other PHP contracts PASS; `node-engagement.mts` PASS on the stand-in and on the real Prisma Client.
- Stage 3: 23 tests pass (pair `tier-benefits` added; `coverage-map` and `manual-activities` reopened for code that moved). Regression: 163 tests, 161 passed, 2 skips — one kept stage-2 test revised with a recorded revision because the gap it pinned (no tier benefits) was closed.
- Not run: a browser, PHP 8.1, GitHub Actions, the kit's production Prisma engine.

## Staff-recorded activities — 28 October 2026

Same container. Nothing below is CI, a browser check or a deployment.

- Engine 0.5.0: **133 tests pass**; PHP reproduces every golden-vector comparison (approval subjects `manual_activity` and `referral_release` added).
- Kit contracts: `php-manual.php` (restaurant till sale; fitness club pilot with visits, an approved membership payment and a correction) PASS; all other PHP contracts PASS; `node-engagement.mts` PASS on the stand-in and on the real Prisma Client (22 checks).
- Stage 3: pairs `coverage-map` (reopened: both kits now declare staff recording), `ledger-refunds`, `manual-activities`: all pass.
- Not run: a browser, PHP 8.1, GitHub Actions, the kit's production Prisma engine.

## Refunds, explanations and real Prisma — 28 October 2026

Same container (Node 24.22.1, PHP 8.3.6). Nothing below is CI, a browser check or a deployment.

- Engine 0.4.0: **129 tests pass**; PHP reproduces all **531** golden-vector comparisons (180 refund cases added).
- **Real Prisma Client:** `node-engagement.mts` passes on Prisma Client 6.19.3 (Rust-free `engineType "client"`, libSQL driver adapter, prepared by `scripts/prepare-real-prisma.mjs`) — 21 checks, `"realPrisma": true` — and on the stand-in. The real client found one test defect the stand-in hid: a reward created without `await` (Prisma runs a query only when it is awaited); fixed. The kit's production query engine (Rust) still cannot be downloaded here and was not run.
- PHP contracts: `php-ledger.php` (3 groups), `php-coverage.php`, `php-tiers-referrals.php`, `php-engagement.php`, `php-marketing.php`: PASS.
- Stage 3: pairs `coverage-map` and `ledger-refunds`, 12 tests, all pass. Regression (`--regression`): 163 tests, 161 passed, 2 historical skips.
- Not run: PHP 8.1, a browser, GitHub Actions, any deployment or real mail provider.

## Test policy D2 and coverage map — 28 October 2026

Same container (Node 24.22.1, PHP 8.3.6, no Prisma engines, no mail provider). Nothing below is CI, a browser check or a deployment.

- Decision D2: 28 stage-1 files restored from Git history and kept as regression tests. Stage 2 closed (files kept): closing run 163 tests, 161 passed, 2 historical skips. `node tests/run-all-tests.cjs --regression`: **163 tests, 161 passed, 0 failed, 2 skipped**.
- Stage 3 (`node tests/run-all-tests.cjs`): pair `coverage-map`, **7 tests, 7 passed**.
- Engine: **125 tests pass**. PHP reproduces all **351** golden-vector comparisons (37 coverage cases added).
- Kit contracts: `php-coverage.php` PASS (5 check groups), `php-tiers-referrals.php`, `php-engagement.php`, `php-marketing.php` PASS; `node-engagement.mts` (Prisma replaced by a stand-in) PASS, 19 checks.
- `python3 scripts/verify-client-kits.py`: PASS for the three rebuilt adapter 4 archives. `npx tsc --noEmit` (repository and the extracted Node kit): PASS.
- Not run: PHP 8.1, real Prisma, a browser, GitHub Actions, any deployment, any real mail provider.

## Member tiers and refer-a-friend — 28 October 2026

Same container (Node 24.22.1, PHP 8.3.6, no Prisma engines, no mail provider). Nothing below is CI, a browser check or a deployment.

- Stage 2 (`node tests/run-all-tests.cjs`): 6 pairs including the new `tiers-referrals`: **36 tests, 36 passed**.
- Engine 0.3.0: **119 tests pass**. PHP reproduces all **314** golden-vector comparisons (tiers and referrals added).
- Kit contracts: `node-engagement.mts` (Prisma replaced by a stand-in) PASS, 18 checks; `php-tiers-referrals.php` PASS, 4 check groups; `php-engagement.php` and `php-marketing.php` PASS.
- `python3 scripts/verify-client-kits.py`: PASS for the three rebuilt adapter 4 archives. `npx tsc --noEmit` (repository and the extracted Node kit): PASS. ESLint on the changed kit files: no errors.
- Not run: PHP 8.1 itself, real Prisma, a browser (admin forms and member page), GitHub Actions, any deployment.

## Customer value engine, mail services and test stages — 28 October 2026

Run in a Linux container with Node 24.22.1 (fetched from the npm registry for this run), PHP 8.3.6 and no access to Prisma engines or any mail provider. Nothing below is CI, a browser check, a deployment or a live provider test.

- Stage 1 closed with one run of every earlier test: **883 tests, 881 passed, 0 failed, 2 historical-fixture skips**. Its 250 files were then deleted at the owner's request and recorded in `tests/archive/stage-1.json` (path, hash, origin). The runner refuses any test with the same path or content. The npm scripts and the CI steps that ran those files (release identity/safety, F-02 authentication) were removed; `scripts/audit-readonly.mjs` now checks that the F-02 and F-06 suites are recorded in the ledger instead of present.
- Stage 2 (`node tests/run-all-tests.cjs`): pairs `test-stages`, `reward-wording`, `marketing-email`, `mail-services`, `newsletter-consent`: **30 tests, 30 passed**.
- Engine: 107 tests pass. PHP reproduces all **177** golden-vector comparisons.
- Kit contracts: `node-engagement.mts` (Prisma replaced by a stand-in) PASS, 17 checks; `php-engagement.php` PASS, 16 checks; `php-marketing.php` PASS, 7 checks. Mail was recorded by test transports, never sent.
- `python3 scripts/verify-client-kits.py`: PASS for the three adapter 4 archives. `npx tsc --noEmit` (repository and the extracted Node kit): PASS. `node scripts/audit-readonly.mjs`: PASS (the stale TEST-002 policy entry was removed because legacy source-text tests no longer exist). ESLint: no errors in files added or changed for this work; 8 earlier `react-hooks` errors in untouched files remain.
- Release manifests and the module audit were regenerated for this intentional change.
- Not run: PHP 8.1 itself, real Prisma, Docker, a browser, shared hosting, GitHub Actions, any remote D1 migration, any real mail provider.

## Module journey audit and navigation — 27 October 2026

Baseline: Site source `9bc53ea9c4156cfb2e4812a1b1aa96a7489f8c7d`, matching GitHub draft PR source `87e42a49321da3068aec30ce3566b53d2baff6f0`, tree `d79961b76604c0e64a2dff45c5aee33892c80536`. An isolated checkout recovered the published source after the local workspace resumed at an older checkpoint; the prior checkout was preserved.

- Full recursive Node battery: **794 total, 792 passed, zero failed, two existing historical-fixture skips**. Focused module audit/presentation/project-operation checks: **25 passed**. The final audit hash recheck also passes (four tests).
- All **61 modules and 305 stage assessments/tickets** are represented. Tests check unique module workflows, truthful preview classification, 43 generic-guide findings, three unevidenced presets, acyclic ticket prerequisites and reference-only AI OS work. All 61 admin audit views and five public explanation views render in controlled server tests. These are not 305 executed client/provider tests.
- Audit generator verifies **51 repository entry hashes and 71 Node/PHP kit entry hashes** against the pinned archives without executing client code. Entry indexing is bounded and does not certify exhaustive code coverage or security. The source/kits, existing tables/migrations, prices and accepted terms are unchanged.
- Actual managed-browser `/welcome` checks: direct research-module link opens/focuses its heading; a filtered research → analytics scope link clears search, changes category, focuses the new heading and positions it at **105px**. Same-category keyword navigation, back/forward module/tab restoration and End-key tab selection pass. Proposed workflow cards are readable in a **controlled 390px iframe** on the actual route. This is not physical touch/swipe or assistive-technology certification.
- A temporary static fixture uses the actual admin module-library components without workspace records, API requests or writes. The five-stage audit, source/roadmap details and mobile-app preset warning are visible; selecting a new module focuses its heading. It does not certify authenticated admin writes. Temporary assets are removed before packaging.
- Documentation graph: **PASS**, 39 Markdown files, 123 local links and 219 canonical test files. Final TypeScript check: **PASS**. Production Worker build: **PASS**, ESM default.fetch and 31 emitted RSC assets verified. Source inventories are re-frozen for this intentional change.

The [generated audit](MODULE-AUDIT.md) and [JSON ledger](MODULE-AUDIT.json) distinguish existing source, samples, planned work, defined checks and live acceptance. The broader first-page redesign, shared contract projection, missing adapters and evidence-backed check ledger remain planned. Gated campaign push durability, marketing suppression, intended-host schedules, client runtime gaps, restore and provider acceptance remain open. General AI OS/orchestration remains reference-only; all 112 separate OS planning scenarios remain not-run. No price profile, provider, real customer intake, message, call, payment or audience expansion was activated.

## Delivery work desk and detailed module scopes — 27 October 2026

Baseline: Site source `f758df9e9c16df134ac62ca50dd96636f372b1e1`, matching draft GitHub PR head `61ed10d6aa38f403acfedc3aa08c9260461a4351`, tree `60d4a539ba7fb28c69486f38b61dad0591fbdf06`.

- Full recursive Node battery: **788 total, 786 passed, zero failed, two existing missing historical-fixture skips**. A final focused recheck of all ten project-operation tests passes after making module command hashes independent of later specification changes; replay retains its original immutable plan.
- Controlled D1 operations cover automatic intake projection, exact-business evidence, request-scoped status privacy/expiry/rotation/revocation, explicit contact outcomes/reply resolution, no external effects, CAS concurrency, transactional rollback, idempotency, active-member/business-bound grants, expiry/revocation, date milestones and unknown metrics.
- Scope checks render every one of the 61 modules in all five public explanations and the admin plan. All 16 partial areas have specific four-step completion/four-case acceptance plans. Tests verify included Core research and standard-store/membership/care overlap protection. The generated catalogue includes the full scope record and individual prices.
- Schema conformance: **PASS, 2,199 columns** against the fresh immutable chain. Migration **0076** adds three project tables/indexes. Fresh-chain and controlled upgrade checks pass; existing SQL migrations and prior 0074 snapshot are unchanged. These tests are not a receipt of actual hosted migration history.
- TypeScript: **PASS**. Client-kit integrity: **PASS**. Production Worker build: **PASS**, ESM default.fetch and 31 emitted RSC assets verified. Documentation: **PASS**, 38 Markdown files, 116 local links and 218 canonical test files. Internal review content markers are absent from browser JS. Source inventories are explicitly re-frozen for this operation.
- Managed browser: actual `/welcome` delivery page, guided selection, detailed discovery, a partial local-SEO explanation and kit-coverage tab observed. A controlled **390px iframe** showed the actual welcome route and readable wrapped tabs/scope. This checks responsive CSS, not physical-device touch, swipe or assistive-technology certification.
- The real `/admin` route retained its authentication gate. A temporary read-only bundle used the real admin components and synthetic D1-test fixture to inspect project cards, contacts/evidence, follow-up forms, the 61-module plan library and partial CRM work plan. Its writes were blocked. Authenticated admin interaction and live provider/customer delivery are **not newly browser-certified**. All temporary fixture assets are removed before packaging.

The uploaded price review is stored only in administrator-authorized server state; compiled client assets are checked for its marker. €2,499 and 50/50 terms remain unchanged; no production price profile, customer request, provider, message, call or payment is activated by this implementation. API forms are specifications only, and external inbox coverage remains unknown. Missing client modules remain completion plans. The separate AI OS automation layer, 112 unexecuted planning scenarios, collector repairs, intended-host recovery, CI startup and live acceptance gates remain open. Site audience remains owner-private.

## Guided delivery, Broader kit and isolated previews — 26 October 2026

Baseline: Site source `39a1806dcc32bdf27ac59d073ae8894715d9a1ce`, matching GitHub PR head `e788ee14321b30637e7c278988eb90b56f8f9f86`, tree `e97d02c92495bcead2f0633f3292f95a11c8b345`.

- Full recursive Node battery: **774 total, 772 passed, zero failed, two existing historical-fixture skips**.
- Focused presentation, kit, module and real controlled D1 intake checks: **32 passed, zero failed**. Server rendering verifies a delivery/support opening page with collapsed exploration and no iframe, both complete contract languages, identical four delivery windows/payment figures, and guidance before any selected-module preview mounts.
- The kit proposal is **€2,499**, with **€1,249.50 + €1,249.50** payments. All 23 existing complete/partial foundation IDs are captured in the immutable intake snapshot. Complete foundations cannot be charged twice beside the kit; partial areas retain an explicit extension review. Saved offer prices and accepted historical agreements are preserved.
- TypeScript and Worker production build: **PASS**, repeated by the source packager for the final guide-first source. The final build verifies default.fetch, hosting and 28 RSC assets.
- Documentation graph: **PASS**, 38 Markdown files, 113 local links, 217 canonical test files. Source inventories are explicitly re-frozen for this operation.
- Generated preview: **zero original brand-phrase matches and zero direct window.location.assign calls**; 68 original pinned source hashes remain recorded. No admin sidebar, sibling-module selector or automatic kitchen navigation. Native link navigation is suppressed and programmatic navigation produces a local notice. Booking completion stays in an in-memory receipt. Original client archives, migrations, adapters, Scout and read-only client assets remain unchanged.

Managed preview again failed its health timeout while starting Vite/Workerd; `sites-preview status` reported stopped. Browser/mobile appearance and authenticated interaction are **not newly verified**. Controlled rendering and source/network checks are not browser certification. No provider, real client order, payment, offer activation, customer notification or audience expansion was performed. Existing CI startup, collector, runtime parity, restore and live-client acceptance gates remain open; all 112 planned application stress cases remain not-run.

## Alma-only review map and design polish — 26 October 2026

Baseline: GitHub PR source `d3346239e5b9ecaf5c1c8c412449fcb1536ea15d`, matching Site source `0d864601878a92a9168541c7ed21ffcf689d47c3`, tree `acaa5ad7c38794262b7ef3a808219692475e8138`. Existing nine categories, 61 solution IDs, offer prices and terms are preserved.

- Full recursive Node battery: **768 total, 766 passed, zero failed, two pre-existing missing historical-fixture skips**.
- Focused coverage, module and welcome checks: **26 passed, zero failed**. Four new tests distinguish kit source from generic integration, preserve all category IDs, qualify Node/PHP differences and validate the 13-row reference crosswalk.
- Actual welcome administration/intake tests retain workspace-wide administrator enforcement and verify the public catalog omits internal review data.
- TypeScript: PASS. Production Worker build and artifact checks: PASS, including 28 emitted RSC browser assets. The source workflow builds the final packaged source again.
- Documentation: PASS, 38 Markdown files, 113 local links, 216 canonical test files.
- Compiled client assets are separately checked for internal review/version/price markers; private reference content must remain server-projected after administrator authorization.

All four supplied review sections and the Base44 rate-card source were read. Input hashes, reproducible source-count definitions, 11 claim assessments and four ordered acceptance phases are retained in the administrator-only review reference. Public source coverage separates seven in-kit areas, 16 partial areas, 19 not-in-kit areas, nine services and ten outside-review areas. The 13-row commercial crosswalk identifies six bundled catalog areas plus the restaurant editing assistant's missing dedicated offer; these are separate from code implementation gaps.

This update changes the presentation and source inventory, not restaurant runtime behavior. Client kits/adapters, migrations, Scout, original reference assets and all prices remain unchanged. General AI OS automation is excluded; the optional restaurant document-proposal tool remains a scoped client feature. No provider, campaign, payment, price-profile activation or live restaurant action was performed. New browser/mobile appearance and interaction are not certified: the prior managed-preview timeout and owner-private sign-in gate remain unresolved. GitHub CI startup, intended-host, restore and live-client/provider gates remain open. All 112 separate OS planning stress cases remain not-run.

## Restaurant showcase and EUR/USD price update — 26 October 2026

Baseline: GitHub main `091548d4bfb89d0b8a51f075dd189f5251bc6489`; matching Site source `be3f08229e6838958908ffdb6f57a3dfc7282ac5`. This is a separate executed update; the historical results below retain their original scope.

- Full recursive Node battery: **764 total, 762 passed, zero failed, two pre-existing missing historical-fixture skips**.
- Focused module/welcome/solution/client-plan checks: **42 passed, zero failed**. The rebuilt frame's seven dedicated checks also pass.
- TypeScript: PASS. Production Worker build and artifact checks: PASS, including 28 emitted RSC browser assets. The source workflow repeats the build for the final packaged source state.
- Documentation: PASS, 38 Markdown files and 110 local links verified.
- All **68** pinned demo source files match the uploaded Alma Chaab rc.15 website archive exactly. Client kit archives, Node/PHP adapters, migration files, Scout source and styled client reference have no source changes.
- New controlled checks verify dated EUR/USD arithmetic without mutating saved quotes, complete 61-module price coverage, separate monthly cadence, synthetic table requests with selected dishes and authoritative sample item prices, CMS draft revision conflicts and denial of real network/payment actions.

The visual editor and booking/menu components are built into an isolated frame with synthetic data. Source/hash checks and controlled API tests establish that isolation; they do not certify the appearance or every interactive control. Managed preview startup timed out, and the hosted owner-private Site showed its sign-in gate in the browser. Desktop/mobile browser journeys are **not newly verified** for this update. No real order, account, notification, provider call, payment or production offer activation was performed. Existing collector, CI startup, host/restore and live-client acceptance gates remain open; all 112 planning stress scenarios remain not-run.

## Module explorer and client terms — 26 October 2026

Based on private Site source `c3bb3563695f656d818957d47bd1436bb4dafa5e` / GitHub main `718537acdd1fb7edae6c93cc55dfe6d918d98bd0`, tree `3746b8caf9aeca6bf557f8b51d8c27984f4f7a8a`. This is a new executed run, separate from the earlier welcome/audit result below. The existing lock-matching dependency cache was reused, not a new network install.

| Check | Measured result |
| --- | --- |
| Full recursive Node battery | **762 total; 760 passed, zero failed, two existing missing historical-fixture skips** |
| Focused module/welcome/dossier/selection/handoff checks | **50 passed, zero failed** |
| TypeScript | PASS |
| Full lint | **0 errors, 508 warnings**, unchanged warning count |
| Production build | PASS; Worker default.fetch, hosting and 28 RSC assets verified |
| Schema | PASS; **2,171 columns**, no migration changed |
| Node/Getspace/Render kit integrity | PASS; archives, source, seed and owner/key behavior |
| Preserved migration/Scout/client kit/reference baseline | **312 files, zero hash mismatches** |
| Reusable Lithuanian DOCX/PDF | 10 pages; all final pages visually checked, generic identity/terms and absence of inherited title borders checked |

Managed desktop browser checks observed the four-module category layout, styled website reference, actual loyalty/customer/CRM/account UI, sample kitchen order creation and acceptance, bilingual content switching, voice path selection, measurement walkthrough and the $500/$500 partner terms. All sample data stays in the isolated frame. Mobile widths, authenticated admin/provider use and a real registration/callback are not newly browser-certified. A source-edit HMR interruption and browser-extension metadata messages were observed; the receipt does not claim zero browser console errors.

New generated delivery plans/HTML share the welcome view’s four 30-day windows. The intake captures preferences, terms and split-payment figures; D1 checks verify retry immutability and their confirmed-business dossier import. Existing accepted agreements and saved share snapshots retain their original scope. Selecting a module does not activate a provider or make its custom work part of the website price.

The [module receipt](MODULE-EXPLORER-VERIFICATION.json) records commands, hashes and boundaries. Existing collector/security/operations findings remain OPEN. No production offers, client launch, paid provider action, call, message or payment was executed. All 112 proposed application stress cases remain NOT-RUN; refreshed planning pointers and validator probes are artifact checks only. Hosted CI startup remains a separate unresolved gate.

## Welcome journey and audit repair verification — 26 October 2026

Baseline: GitHub main 4a140ab2b8d074e85492bb1802dca3c804dfbbfd, source tree 55fa58b5bb3f2ef66ea215a9a4e00aff01829f0b. All 1,425 baseline blobs were checked. Reused Linux dependencies match the package lock apart from cached root version metadata; this is not a fresh dependency installation. The source package version remains rc40.7.

| Current check | Measured result |
| --- | --- |
| Final recursive Node battery | **756 total; 754 passed, zero failed, two pre-existing historical fixture skips** |
| New welcome route/domain checks | **14 passed**, including real D1 routes and controlled R2, current prices, exact confirmation, scope import, upload retries and bounded retention |
| New access/history/registry checks | **5 passed**, including direct Node/PHP scope saves, the actual internal AI listing route and scoped-admin credential/provider denials |
| Worker/auth rerun after scheduled-handler addition | **12 passed**, with the enumerated import fixtures updated; boundary assertions retained |
| Full TypeScript | PASS |
| Full ESLint | **0 errors, 508 warnings** (506 existing and two internal navigation advisories); baseline had 20 errors |
| Worker production build | PASS; default.fetch/hosting verified, 28 emitted RSC assets |
| Schema | PASS, **2,171 columns**; no migration changed |
| Node/Getspace/Render source packages | PASS: source/archive hashes, private seed exclusions and preserved owner/key behavior |
| Scout runtime fingerprints | PASS; no extension runtime change |
| Existing Python security suite, baseline audit | **63 tests passed**; collector implementation was not changed by the welcome update |

The broad run initially caught four VM-import fixture failures after adding the retention scheduler import. Those fixtures now enumerate the new module. A subsequent documentation update retained the protected agency/isolation contracts; their 60 checks pass. The final full run above is green. No regression was deleted or disabled. Two absent historical bootstrap captures remain explicit skips, not invented evidence.

Desktop managed-browser checks observed the four priced plans, all eight restaurant cart names, pagination/search/empty state, minimization/expansion, explanatory dialog focus/Escape, the script-disabled Alma iframe, four-stage recommendations, and disabled registration before profile activation. Registration requires business details. The UI distinguishes a price proposal from an activated intake link. Browser QA used synthetic business details; the private admin/provider flow and mobile widths were not browser-certified. Controlled route tests do not substitute for those gates.

The machine-readable [welcome/audit receipt](WELCOME-JOURNEY-VERIFICATION.json) records commands, scope and open findings. Source manifests are explicitly re-frozen for this operation; all **312** protected migration, Scout, client-runtime, client-kit and read-only reference files match the baseline hashes. Intended-host retention scheduling, active price profile, a delivered staff notification/callback, live discovery/providers, generic Node/PHP customer forms, AI monetary budgets, Windows/native PHP/Docker, restore and multi-user acceptance remain open. No production scans, customer intakes, provider calls or client deployments were executed.

All 112 proposed application stress scenarios remain NOT-RUN; the blueprint validator is artifact consistency only. Historical results below keep their original scope.

## Cleanup verification

Before cleanup, the canonical Node battery completed: **745 tests, 743 passed, zero failed, two skipped**, Node 24.22.1 on Linux. The existing dependency cache was reused only after its lock matched this checkout apart from root version metadata. This is not a fresh network installation claim.

The 44 superseded Markdown reports, two obsolete text inventories and 17 duplicate test aliases are removed from the active tree. Their underlying 210 canonical test implementations remain. The baseline hash inventory also protects 881 application/schema/fixture/client runtime files. The completed local results are below.

The retained latest reviews and dated JSON evidence have their original scope; they are not rewritten to pretend an old test invocation ran under a new filename. Current commands are above, and earlier paths can be retrieved from Git history at the cleanup baseline.

### Completed local checks

| Check | Result |
| --- | --- |
| Canonical Node battery before cleanup | 743 passed, zero failed, two historical fixture skips |
| Canonical Node battery after cleanup | **726 passed, zero failed, two historical fixture skips** |
| Unique test implementations | **210 retained byte-for-byte**; only 17 duplicate entry aliases removed |
| Protected application/schema/fixture/client files | **881 unchanged**, zero hash mismatches |
| Documentation graph | **38 Markdown files**; all current pages reachable; 96 local links verified; no duplicate aliases |
| TypeScript | PASS |
| Changed maintenance-script ESLint | PASS |
| Schema conformance | PASS, 2,171 columns checked |
| Current Node/Getspace/Render client kit checks | PASS: archive/source integrity, sanitized seed and owner/key preservation |
| Proposed blueprint integrity at cleanup | PASS at v2; all eight workflows disabled and then84 application scenarios not-run |
| Canonical runtime checksums | PASS; Scout fingerprint preserved |
| Source SHA256 pair | PASS; inventory explicitly re-frozen for this cleanup |
| Unified and Scout release packaging | PASS; both archive validators completed |

The lower test count removes the same 17 duplicated entry executions; no canonical implementation or fixture was deleted. Markdown count falls from 80 to 38, and its total text is reduced by approximately 57%. Current machine-readable release evidence and unresolved review findings remain available through the index.

These checks used the local Linux runtime. They do not claim a Windows installation, a fresh network dependency installation, a real browser journey, live external providers or production acceptance.

## Service presentation and admin checks — 26 October 2026

Current scope: public catalog entry, service-draft handoff, workspace navigation, administrator-only configuration projection and saved setup-review receipts. Two new behavior test files and explicit public-entry authorization assertions were added. The prior landing-redirect assertion was updated to the requested service entry while retaining protected workspace/auth/billing checks.

- Final focused checks: 16 passed, zero failed. Actual route tests use controlled D1 and verify scoped persistence, no external requests, secret omission, foreign-business rejection and viewer/business-restricted-admin denial. A confirmed business fixture is supplied; these tests do not certify live identity discovery.
- Broad Node battery: 737 tests, 735 passed, zero failed, two existing historical-fixture skips.
- The standalone dossier/client-plan rendering and export checks passed: 21 tests, zero failed. The shared handoff stays independent of Next routing so standalone dossier exports remain portable.
- TypeScript and changed-code ESLint: PASS. Worker build and RSC/hosting artifact checks: PASS.
- Browser preview: desktop public entry, service tabs, module-to-detail navigation, voice future status, selection tray and empty-search recovery observed. The preview denies private workspace routes without verified identity. No full authenticated research-to-saved-client-plan journey or mobile browser certification is claimed.
- No new migrations, client-runtime changes, Scout capability changes or external-provider executions. The current 112 planned acceptance scenarios remain not-run. Existing CI startup failure and live provider/client/restore gates remain open.

The machine-readable [interface receipt](SERVICE-EXPERIENCE-VERIFICATION.json) records the scope. Source manifests are explicitly refreshed for the intentional interface/admin update. Historical cleanup counts above are not claims that every later UI source remains byte-identical.

## Unified plan v3 artifact checks

The current planning update is based on source commit0e4bce8d883fb639619c3e6815e795897032940f and the supplied review/addendum. It changes planning documents, proposed JSON and the artifact validator, with no application/runtime/test implementation change.

Executed for this revision: Python artifact validator with --repo against this checkout, preserving all eight prior v2 workflow step contracts and the original84 scenarios; all112 scenarios remain not-run. It verifies ten policy descriptors, the16-row partial capability ledger, eight collector groups and current code/test pointers/fingerprints. All24 deliberately invalid contract mutations are rejected. These probes are artifact checks, not application stress tests or repaired collector regressions.

The planning kit is checked as a ZIP with intact members, source/input hashes and successful isolated standard-library validation. Documentation links and source manifests are checked separately. The earlier726-pass suite is historical and is not claimed as rerun for this planning-only update. Hosted CI startup, actual collector repairs, complete inventory, live clients/providers and all product launch gates remain open.

## Release inventory

The source SHA256 manifests must reflect an intentional source-tree cleanup. They are verified, not regenerated, in CI. After the final source changes, a maintainer explicitly records this operation:

```text
node scripts/freeze-release-manifests.mjs --operation welcome-intake-and-audit-repairs --reason "Customer welcome, priced intake, scope handoff and scoped-access repairs; preserve migrations, client archives and Scout runtime"
sha256sum -c --strict SHA256SUMS.txt
sha256sum -c --strict SHA256SUMS-COMMERCIAL.txt
```

The script preserves runtime checksums and immutable migrations; those are checked separately. A source archive is verified with `npm run package:release`. This does not deploy an app or run providers.

## Open limits

The import's GitHub Actions runs reported startup_failure before any jobs ran; the cause was not exposed by the API. Local controlled results do not resolve that GitHub startup gate. [Project context](PROJECT-CONTEXT.md) and the [current technical review](BACKEND-VISUAL-ALIGNMENT.md) retain the unresolved operational/security acceptance gates.

No fixture, generated plan, compilation, health check or package test establishes live Maps discovery, licensed provider operation, customer delivery, payment settlement or a successful restore. The two missing external historical bootstrap captures remain explicitly skipped; no fixtures were invented to hide them.

## Module refactoring, plan levels and transfer ledger — 27 October 2026

Baseline: private Site source `2c55741c7f721d1767c72ec3ebcfa194677c8864`, matching GitHub draft head `c1ea0c3caae16ec62f930241d4be624861078321` / tree `ec9f9c842c301ee031800cc41fa4366ce0c91621`.

- Full recursive Node suite: **799 total; 797 passed, zero failed, two existing historical-fixture skips**. Final runtime ~75 seconds. Focused contract/welcome/project/presentation checks: **59 passed**, with **30 final evidence/surface checks** after adding confirmed-business binding and required provider receipts. The full run includes persisted typed result/qualification/client approval, retry idempotency, stale-build invalidation, explicit provider receipt and no implied acceptance from controlled checks.
- Shared finite contracts cover all 61 modules. All 43 old generic build fallbacks are replaced. The 47 text walkthroughs and three related-foundation samples remain honestly labelled; their full task previews are not claimed implemented.
- TypeScript: **PASS**. Production Worker build: **PASS**, including default.fetch, hosting manifest and **31 RSC browser assets**. Final surface/contract/audit checks: **19 passed**. Documentation: **PASS**, 39 Markdown files, 125 local links, 220 canonical test files. Source manifests and runtime/archive checks are refreshed after final source preparation.
- Managed desktop browser: five proposed plan levels, the Broader kit’s five explanation views and complete/partial foundation list, selecting the kit and opening a specific module, dependency-to-heading navigation and direct module selection were observed. An on-screen module click and an on-screen family click both retained `scrollY=637`; a dependency click focused `module-heading` at approximately 105px from the top. Locator/native automation sometimes scrolled a target into view before clicking; this is not an application selection jump. A sticky ancestor overflow issue was found and fixed during QA.
- Controlled 390px iframe of the actual welcome route: focused heading, wrapped five tabs, scoped unit and stacked scope content visually inspected. This is CSS-width QA, not physical-device/swipe or assistive-technology certification.
- Controlled admin static fixture uses the actual module library with no workspace records or write callback: the Transfer readiness view listed all 61 modules, source/procedure/reference kinds and remaining work, with filtering. Authenticated production admin mutations were not browser-driven; actual permission/persistence behavior is covered by controlled D1 tests.

Temporary QA pages/assets are removed before packaging. No new migration, modified client archive, provider call, actual client approval, message/call/payment, price-profile activation or audience expansion was performed. Typed adapter contracts are specifications only. Real generic Node/PHP delivery, intended-host/provider/restore/care acceptance, collector and prior CI gates remain open. The separate 112 OS stress scenarios remain not-run.

## Test baseline and module build-plan follow-up — 27 October 2026

Baseline: Site source `3e1111d2955adcee083928166d5c5782f40608ca`, matching draft PR head `d1ef80e627a08a5760a062458865d67c3ca6810a`. The completed baseline preserves **220 test-file hashes** and the earlier **797 passed, two skipped** result. No historic test file is deleted or relabelled as a pass.

Four new pairs cover the test workflow, preset qualification, module overview and detailed build plan. Controlled D1 checks exercise custom-quote fallback, private administrator qualification references, numeric pricing after review, legacy-offer blocking and retry of the original saved quote. The selection overview and admin build sequence are rendered for representative modules; deferred AI OS tasks remain unavailable. The plan covers 55 modules in required-dependency order, with six references excluded from rollout. Actual provider, intended-host, physical device and client acceptance remain open.

Desktop managed-browser inspection observed the reservation task overview and the field-service preset explanation. A controlled admin fixture displayed the actual preset fields and W3 build sequence without workspace data or writes; a 390px iframe showed the real module view and wrapped workflow cards. These are not physical-device or assistive-technology acceptance. Browser checks use sample content, not authenticated production admin writes. The new full recursive suite ran **815 results: 813 passed, zero failed, two existing skips**. The four new pairs separately recorded **16 passes, zero failures**. TypeScript passed. Documentation passed with **41 Markdown files, 135 local links and 228 registered regression files**. The production Worker build and source checksum validation are run by the final source packager. Previous test totals remain historical. No production offer profile, customer request, external provider, message, call or payment was activated by this follow-up.

## Module workbench and delivery language — 27 October 2026

The workbench provides local-only messaging and migration checks and an escaped business JSON-LD draft for confirmed facts. Three new behavior/boundary pairs (`module-lab`, `business-schema`, `delivery-language`) recorded **13 passes, zero failures**; their receipts are retained under `tests/completed/`. The full recursive regression run completed **828 results: 826 passed, zero failed and two existing skips**. The audit source fingerprint was regenerated after the delivery overview changed; the four audit checks then passed. TypeScript and the documentation graph passed (41 Markdown files, 137 local links, 234 registered test files).

Managed browser QA exercised the actual welcome route: Lithuanian overview content rendered and opening its agreement preserved Lithuanian. An isolated fixture using the actual workbench component, without workspace records or mutation callbacks, generated a structured-data draft from synthetic facts, mapped synthetic migration records, and blocked a sample SMS when suppression was checked. The protected live admin route was not authenticated in the preview; this is not a test of live admin access or production writes. Test fixture assets were removed before packaging.

No live provider account, inbound callback, SMS/email, client website, ZIP execution, call recording, training job, scheduled report or client acceptance was activated. The local diagnostics do not verify a provider or certify launch. Full LT/EN translation of the rest of the customer/admin system, actual website/source integrations, generic CRM/loyalty, voice, migration execution and weekly scheduling remain open. Previous hosted CI startup and live-provider/host/restore gates remain unchanged.

## Business-centred map and project source review — 27 October 2026

Three new paired behavior/boundary suites (`project-map`, `project-archive`, `proposal-handoff`) recorded **19 passes, zero failures**. Controlled D1 tests cover immutable customer selections, persisted additional-map revisions, idempotent retry, stale writes and restricted team permissions. The archive suite covers authorization, same-origin checks, 8 MiB admission through the actual Worker, content signature, identical retry, write-once behavior, per-project isolation and access expiry. It uses a private object-store test double and does not certify a live R2 upload or hosted cleanup scheduler. The CRM tests cover marketplace loading, business filtering and explicit proposal handoff without manufacturing an opportunity.

The full recursive regression run completed **847 results: 845 passed, zero failed and two existing skips**. TypeScript and the documentation graph passed (41 Markdown files, 140 local links, 240 registered test files). The generated source audit was refreshed after the interface changes; four audit checks passed. Production Worker packaging and runtime checksum validation are run by the final source workflow.

Managed-browser QA used a controlled project component fixture without production records or writes: adding a sample module focused its node on the correct page and a simulated save retained that view. A 390px iframe showed the six-node map and business centre. The actual local welcome route showed the collapsed customer map for a selected Broader kit. These are not physical-device, assistive-technology or authenticated production-admin acceptance. Temporary fixture files were removed before packaging. No provider, client website, ZIP extraction, scan, client message, price activation or proposal issuance was performed.

Automatic source inspection, independent packaging of every client module, actual provider connections, full LT/EN translation, intended-host upload/retention scheduling and client launch/restore acceptance remain open. The 55-module plan is not a completion or transfer certification.


## Standalone CRM pipeline — 2 November 2026

Generated CRM-only Node source adds opportunities and stage changes linked to canonical contacts. The controlled SQLite pair covers retry idempotency, revision conflicts, staff and module checks, tenant isolation, contact merge, erasure, append-only events and access-request export inclusion. Selection also maps the CRM solution to its standalone backend while its wider integration remains a project. This is not a full CRM: ownership, reminders and external sync remain unimplemented; PHP has no pipeline. The checks use a reconstructed checkout with four missing large archives and do not establish PHP execution, a full generated-app build, intended-host behavior, live providers or client acceptance. The [module backlog](MODULE-IMPLEMENTATION-BACKLOG.md) records current implementation gaps.

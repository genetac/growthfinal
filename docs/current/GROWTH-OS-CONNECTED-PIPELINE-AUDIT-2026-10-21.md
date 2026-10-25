# Growth OS standalone connection audit — 21 October 2026

Later update: `GROWTH-OS-MAPS-WORKSPACE-2026-10-21.md` adds the local interactive Maps panel and consent continuation to this pipeline. Its verification record supersedes the focused test count below. Live Windows/Google Maps certification remains open.

This audit supersedes the remaining-planning statements in the earlier standalone and research-refactor reports. Growth OS's primary public research path uses its included Node/Playwright collector and public website crawler. **Google Places is optional and unused by default in the local launcher. Scout is optional.** A hosted Worker still needs an accessible browser collector service to read Maps without Places; it cannot read a browser on a user's PC through localhost.

## Repaired connections

The local launcher previously required Scout's manifest and extension pages, even though the native research UI did not. That gate is removed. Root/package validation now checks the Growth OS app, Worker, collector and matching lockfile. `doctor` identifies missing prerequisites without launching a browser. A unit fixture validates a complete local app layout with no Scout files.

The launcher generated a credential vault key in the Node environment, but Vite originally forwarded only the collector variables to the local Worker. The local Worker now receives application variables declared in `.env.example`, including the vault and AI configuration. Unrelated host variables and client-prefixed values are excluded. A real workerd test verifies encryption/decryption using that handoff.

The existing zero-budget and SEO/GEO compilers were connected to older operator views. The primary research job now calls those same compilers after canonical evidence and Strategy Compiler completion, then saves versioned plans. Dossier reads derive current projections without creating scans, research jobs or analysis artifacts. This reuses native planners and preserves one evidence/action authority.

## Pipeline and authority

| Layer | Current connection | Evidence / control |
|---|---|---|
| Installation and startup | `START_GROWTH_OS.bat` → `scripts/start-local.mjs` → Vite/Worker + collector | Matching package/lockfile, browser prerequisite check, local encrypted vault; no Scout or Places key gate |
| Discovery: business / area / website | Research desk → `/api/research-requests` → standalone adapter or public page read | Durable request/revision/lease, authenticated collector; explicit failed, consent/action, empty and candidate states |
| Identity | Confirm/Reject → persisted candidate → approved business + one durable job | No research job before explicit confirmation; repeated confirmation reuses the job |
| Public website and contacts | `runScan` → `collectResearch(publicOnly)` → bounded public crawl | Source URLs/timestamps, robots policy, source classification; ordering links are not official-site ownership proof |
| Area comparison | Existing market batch, or browser-only bounded peer search after confirmation | Observed category + location query required. All captured ratings retained; other identities remain unconfirmed. No automatic paid-provider fallback |
| Registry | Public lookup preparation; separately authorized licensed connector | Public-only jobs prepare eligible Lithuanian lookup paths without calling the licensed API; absent legal/contact fields remain unknown |
| Canonical evidence | Atomic scan completion → claims/resolver → business twin | Job lease/revision protects the scan commit. Missing evidence cannot become scores or metrics |
| Strategy | Canonical evidence → existing Strategy Compiler → opportunities/actions | Missing/stale compiler references prevent current action authority. Changing the last accepted identity returns the business to pending approval and blocks compilation |
| Free research plans | Zero-budget compiler + SEO/GEO compiler → versioned analysis artifacts | Keyword hypotheses, page/content architecture, technical/local proposals, authority paths, measurement and integration roadmap. Measurements remain separate |
| Optional AI | Dossier action → server-loaded usable evidence + current hashes → verified primary model → saved draft | Approval permission, durable single-flight lease, stale-input rejection and cached completed result. AI does not create canonical claims or measurements |
| Integration setup | Native guided setup adapted to current app routes | Business-scoped controls, AI Router, dossier chapters and re-scan action replace legacy mobile/Scout navigation in this view |
| Unified dossier / export | `/api/unified-dossier` → same evidence, compiler, plans, area context, source readiness and artifact versions | Reading/exporting does not start collection or models. The full JSON download includes the same plan layers |
| Re-scan / retry | Explicit public re-scan → new job/scan for unchanged approved identity; planning retry reuses saved scan | Double-clicks reuse a job; old Maps timestamps are retained. New compiler/evidence versions mark older AI plans stale |
| Implementation / outcomes | Existing canonical GrowthAction → permission/policy → execution receipt → verification | Research does not publish, contact prospects, deploy websites, grant account access or claim business outcomes |

The Research progress chapter exposes these stages with explicit states. Keyword/backlink *measurements* are optional missing data, not requirements for free planning. Public plans can exist without SEO subscriptions or an AI provider. Their keyword opportunity scores are prioritization heuristics, not search volume or ranking measurements.

## Controlled end-to-end verification

`tests/standalone-connected-flow.test.mjs` exercises the actual API/service chain with a real authenticated HTTP collector fixture and public website fixture. No Places credentials are set. Non-fixture provider traffic is rejected by the test. The journey creates a saved request, verifies no pre-confirmation scan, confirms the subject, collects public pages/contacts, performs the bounded area comparison, persists canonical rating/evidence, compiles and saves the free plans, reads the unified dossier and downloads the full report. Other area candidates receive no automatic jobs.

Separate tests exercise both AI actions through the real provider adapter with controlled model responses, verify single-flight/cached behavior, reject stale inputs and prove canonical claims/scans/metrics remain unchanged. Further checks verify fresh re-scan, interrupted planning retry, identity revocation, cross-workspace restrictions, migration upgrades and the actual workerd redirect/vault behavior.

Current exact results are in `GROWTH-OS-CONNECTED-TESTS-2026-10-21.json`. Run the focused checks with `npm.cmd run verify:standalone` on Node 24. Production packaging requires TypeScript and the existing Worker/client-asset/artifact checks before publication.

## Verification limits and remaining work

- Real Google Maps DOM/navigation, Windows launch/installation, consent interaction and source-specific network behavior still require the local run. Supported browser QA is unavailable in this environment; no browser was installed or improvised for certification. `doctor` here correctly reports the browser binary as missing.
- Maps collection is bounded to ten listings, not an exhaustive geographically certified 10–20 km census. When the browser is busy, the source requests an explicit retry instead of claiming an empty search. Missing category/location skips automatic peers; public plans continue.
- The existing history endpoint supplies the latest 50 requests. Full pagination/global counts beyond that window remain open.
- The pre-existing broad regression failures remain separate from the repaired native chain. Missing historical fixtures/docs, old UI assertions and Scout packaging/permission checks prevent whole-product release certification. Scout's reported live crash has not been declared fixed.
- No live client candidate was confirmed or production scan created by these controlled tests. No paid dataset or model was enabled automatically.
- Client-authorized GSC/GA4/GBP, licensed registry data, backlink/keyword-index datasets, live external mutations, measurement/outcomes and paid billing flows need their own credentials and live verification. Their absence does not block public browser/crawl/planning.

Windows installation and updates: `WINDOWS_START_HERE.md` at the source ZIP root. The ZIP includes matching package and lockfiles; no extra nested project folder is required.

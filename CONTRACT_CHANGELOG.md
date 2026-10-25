# CONTRACT CHANGELOG

## rc.30 — Agency Convergence

- Activated scoped operator behavior under amended L15: `operatorScope: self | agency`; self mode remains backward-compatible.
- Activated L19 Delegated Operator Scope. Agency research is limited to explicitly registered businesses, raw browser evidence remains isolated per business, and only derived dossiers/reports may be delivered outside the operator workspace.
- Amended L13 for agency operation: Google work remains globally sequential with exactly one worker lease and a 120-second cooldown before a different business may acquire it.
- Amended L17 for agency scope: existing per-business ceilings remain unchanged; agency-wide ceilings are max 25 active businesses/jobs and max 100 Google queries/day.
- Amended L18 reset semantics: self mode clears the single canonical job; agency mode clears only the active business job and queue entry while preserving other isolated client jobs.
- Added `operatorAccountV1` schemaVersion 4 as a scope/queue/limits object only. It does not contain raw evidence or become a second business truth source.
- Added canonical `businessResearchJobsV3[businessId]` persistence in agency mode. `scanState.businessResearchJobV3` is only the currently selected compatibility view; self mode retains the existing single-job storage behavior.
- Added Scout agency UI controls for self/agency mode, active-business switching, queue-current and run-next-queued operations.
- Added contract-enforced global Google lease acquisition/release, daily query ledger, inter-business cooldown, queue status, and active-client switch guards.
- Extended the Growth OS external bridge with sanitized agency scope/queue controls; no raw evidence is exported by the agency control surface.
- Converged the existing Growth OS Agency Command Center with Scout through a `scoutConvergence` projection instead of creating another agency dashboard/engine.
- Added rc.30 regressions for operator normalization, business registration, queueing, single-worker enforcement, cooldown, global daily ceiling, cross-business evidence rejection, Scout UI/runtime markers, and Growth OS Agency Command Center convergence.
- Updated the historical rc.22 privacy regression to reflect L18's scoped agency reset while preserving full self-mode clear semantics.

### Migration note

Scout `businessResearchJobV3` remains schemaVersion 3. Agency mode adds `operatorAccountV1` schemaVersion 4 plus a per-business canonical job registry. Switching an existing self installation to agency mode migrates the current canonical job into the registry; switching back to self restores the selected canonical job to the legacy single-job location. No raw evidence is copied across businesses and no second GrowthAction/strategy authority is introduced.

## rc.29 — Certification

- Added L23 Certification truth/failure boundary. Automated contract, browser and real-device/live-source certification are separate gates.
- Added fixed machine failure taxonomy: `blocked`, `layout`, `network`, `tab-closed`, `extension-context`, `bug`.
- Added `businessResearchJobV3.certification` as bounded diagnostic metadata; no parallel research/history store.
- Added Google layout canary. Suspect populated SERPs cannot be persisted as empty truth; explicit no-results pages remain valid zero-row observations.
- Added tab-close and generic scan failure diagnostics while preserving canonical cursor/evidence for resume.
- Added automated rc.29 interruption matrix covering tab closure, operator-action pause, extractor drift and extension-context invalidation.
- Added optional Playwright/browser certification runner with Chromium fallback. Environment unavailability is reported as `BLOCKED_ENVIRONMENT`, not PASS.
- Updated manual certification template for Android interruption/resume, live extractor canary, block taxonomy, worker-tab recovery and Maps/Rekvizitai Confirm/Decline flow.

### Migration note

`businessResearchJobV3` remains schemaVersion 3. The additive `certification` object defaults safely for existing jobs. No database migration and no new execution authority are introduced.


## rc.28 — Market Memory

- Added L22 Market Memory privacy/advisory boundary. Market Memory may summarize private business history and anonymity-qualified aggregate category patterns, but it may not become action, approval, execution, verification, or causality authority.
- Added `lib/market-memory-engine.ts`, a deterministic derived projection over the existing Monitoring Engine and Outcome Learning authority. No `marketMemoryV2`, raw cross-client evidence store, or second historical database was added.
- Reused existing `monitoringRuns` and `monitoringChangeEvents` for this business's dated local history, existing verified `outcomeLearningRecords` for private action/outcome history, and only eligibility-passed `outcomePatternStatistics` for cross-business learning.
- Added deterministic readiness states: `empty → baseline → history-ready → learning-ready → network-ready`. A single monitoring run is baseline-only; trend requires dated comparisons under L21.
- Added bounded recurring-signal extraction from monitoring change events and bounded private action-pattern summaries from verified learning records.
- Added anonymity-enforced category memory. Cross-business projections expose aggregate dimensions/statistics only and exclude business names, cities, workspace/business IDs, source URLs, private learning record IDs and raw evidence payloads.
- Added current-action memory that may report private same-action history or an exact eligible aggregate pattern match. It does not alter the canonical Strategy Compiler priority or GrowthAction identity.
- Added canonical `market.memory` CALCULATED evidence projection and advanced Business Digital Twin schema 18 → 19. Scout `businessResearchJobV3` remains schemaVersion 3.
- Added `market.memory_refreshed` as a learning-domain public event and a bounded `/api/market-memory` get/refresh route using existing business permission checks.
- Wired Market Memory refresh into relevant deterministic strategy/action lifecycle points so Monday Morning does not display stale action-memory context after canonical Next Best Action changes.
- Added one shared Market Memory projection to desktop Monday Morning and mobile Today. No separate phone memory compiler exists.
- Preserved the non-causal outcome boundary: historical association can inform advisory context but does not prove that an action caused a ranking, lead, booking, sale or revenue outcome.
- Added rc.28 regression coverage for baseline/history readiness, cross-business privacy, reuse of existing Monitoring + Outcome Learning authority, absence of parallel raw history stores, shared Monday Morning projection, and advisory-only behavior.
- Normalized stale historical tests that referenced retired extension trees or wording/version assumptions; runtime authority was not broadened.

### Migration note

Growth OS Business Digital Twin schema advances to 19 by adding a derived `marketMemory` projection. No database migration is required because rc.28 reuses the existing Monitoring, Outcome Learning, Evidence Registry, GrowthAction and strategy tables. Scout research jobs remain schemaVersion 3. Existing businesses without Market Memory evidence remain valid and project `readiness: empty` until refreshed.

## rc.27 — Delta / Rescan + Verification

- Added L21 Historical Delta Truth Boundary: movement/velocity/regression requires two immutable dated observations; the first run is baseline-only.
- Added schema-v3 additive `scanHistory`, `activeScan`, `deltaState`, `scheduler.rescan`, and `limits.maxScanRuns=26`. No `deltaHistoryV2`, review-history side store, or duplicate business record was introduced.
- Added deterministic runtime `compileScanDelta(previous,current)` with keyword improved/declined/gained/lost classification, target review-count/rating movement, 30-day review velocity, peer movement, competitor/site fingerprint changes, and bounded summary output.
- Tightened competitor review-velocity validation: CALCULATED velocity is legal only when baseline/current scan IDs exactly match the current canonical delta pair and elapsed time is positive.
- Added first-run `activeScan` provenance so new evidence can carry `scanId`; rc.26.x completed installs are upgraded by preserving the existing completed scan as an immutable baseline when the first rc.27 rescan starts.
- Added operator-visible `Rescan now`: refresh confirmed target Maps evidence, preserve locked identity/seed, clear only dynamic run outputs, then re-enter the same Google → Maps peers → competitor → intelligence → benchmark → dossier lifecycle.
- Added weekly recurrence as a due/reminder alarm only. `scheduler.rescan.autoStart=false`; the alarm never auto-opens Google or steals focus and explicitly requires the operator to press Rescan now.
- `dossier.render` now finalizes one scan summary, appends history, calculates the current delta when possible, records a CALCULATED delta evidence row, and emits the scan/delta summary through the existing Scout workflow outbox.
- Reused existing Growth OS Monitoring Engine / `monitoringRuns` / `monitoringChangeEvents` and formal Verification receipts. Monday Morning now projects measured monitoring delta and verification status/regression instead of hard-coding movement as NOT_MEASURED.
- Preserved the causality boundary: a rescan/verification can prove that a postcondition or monitored fact changed but cannot prove the action caused a ranking, lead, booking, sale or revenue outcome.
- Added rc.27 regression coverage for two-scan truth requirements, deterministic delta math, review-velocity validation, existing Monitoring/Verification projection, operator-visible recurrence, and absence of duplicate history stores.

### Migration note

`schemaVersion` remains 3. New history/rescan fields are additive defaults. Existing rc.26.x jobs remain valid; the next completed scan becomes a baseline, or an already-completed rc.26.x job is captured as the upgrade baseline immediately before its first delta rescan. Growth OS database schema is unchanged because rc.27 reuses the existing Monitoring/Verification tables and canonical Evidence Registry.

## rc.26 — Monday Morning + Canonical Actions

- Added L20 Recommendation Truth Boundary to the normative Scout/Growth OS contract and executable runtime helper.
- Added a disposable `mondayMorning` projection to the Unified Growth Blueprint: Top 3 Problems, Top 3 Opportunities, and at most five current canonical GrowthActions. No `growthPlan.actions[]` or other persistent action authority was introduced.
- Reconstructed the full current Strategy Compiler opportunity/action set from the canonical Business Digital Twin so Monday Morning consumes existing action IDs, evidence refs and deterministic priority scores.
- Weekly actions now require at least one referenced source-observed/measured claim. Calculated-only, AI-inferred, conflicted or unknown evidence cannot satisfy L20.
- Added deterministic priority passthrough from Strategy Compiler opportunities/canonical GrowthActions; presentation and AI layers do not reprioritize.
- Changed the desktop default decision surface from Control Center to Monday Morning and added evidence chips that navigate to exact canonical evidence claims.
- Added the same Monday Morning projection to the phone Today surface; mobile does not compile a separate recommendation universe.
- Added the rc.26 Dossier interpretation standard across deeper sections: “What this answers / How to interpret / What to do next.” These are presentation guides only and do not create new evidence/action truth.
- Preserved existing GrowthAction → Policy/Approval → Workflow → Verification → Outcome authority. Monday Morning cannot execute or self-verify work.
- Movement since last scan remains `NOT_MEASURED` until rc.27 stores a second dated observation/delta history.
- Added rc.26 regression coverage for the 3/3/5 bounds, canonical-action authority, L20 evidence gating, deterministic ordering, movement truth boundary, shared desktop/mobile projection and exact evidence navigation.
- Hardened an older Dossier command compatibility branch so absent canonical Dossier metadata cannot cause a nullability failure.

### Migration note

No persistent research schema bump is required. `businessResearchJobV3` remains schemaVersion 3. Monday Morning is derived on demand from already-canonical Growth OS state and therefore creates no migration or side-channel truth universe.

## rc.25 — Competitor Intelligence Expansion

- Enriched canonical `businessResearchJobV3.competitors[]`; no second competitor datastore was introduced.
- Added bounded same-origin sitemap inventory during deep competitor audit: at most 50 retained URLs and at most three child sitemaps inspected, while the deep page crawl remains capped at five public pages.
- Expanded competitor site evidence with JSON-LD/schema types, FAQ/Organization/WebSite/LocalBusiness signals, author/freshness/citation signals, page roles/indexability and a bounded technical profile.
- Added Maps review baselines and up to five already-visible review snippets to canonical peer/competitor evidence. Scout does not open/scroll/paginate review surfaces for rc.25 collection.
- Added deterministic review-theme classification as `CALCULATED`. Review velocity is explicitly `NOT_MEASURED` until rc.27 has at least two dated observations; schema-v3 validation rejects premature measured velocity.
- Added `benchmark.competitorIntelligence` with calculated review medians/gaps, schema/mobile/sitemap coverage, audited-page/sitemap medians, CMS mix and page-role coverage.
- Added immutable evidence records for competitor review baselines, visible review snippets, website audits and sitemap inventories.
- Extended the Unified Dossier competitor cards to surface review baseline/themes, JSON-LD/schema, sitemap/page evidence and the calculated competitor benchmark.
- Added rc.25 contract tests for page/sitemap/review caps, review-velocity truth boundary, deterministic themes and benchmark calculations.
- Normalized one stale website-audit regression that hard-coded an obsolete Scout runtime version; historical version-pinning tests outside the focused rc.20→rc.25 chain remain historical and are not release-authority tests.

### Migration note

`schemaVersion` remains 3. rc.25 only extends existing competitor objects and `benchmark`; older jobs without `reviewSignals`, richer `websiteAudit` fields, or `benchmark.competitorIntelligence` remain valid and receive these fields on the next relevant canonical stages.

## rc.24 — Search Intelligence Expansion

- Added canonical `searchIntelligence` to schema-v3: per-query SERP composition, visible suggestions, PAA, related searches, commercial-density, winnability, business family, and keyword→asset mapping.
- Added migration-safe defaults in `blankJob()`/`mergeJob()`; no new persistent store.
- Extended visible SERP feature extraction to retain bounded text observations plus ad counts.
- Added OBSERVED evidence records for visible suggestions, PAA and related searches.
- Added deterministic CALCULATED commercial-density/winnability and asset mapping with explicit NOT_MEASURED provider-metric boundaries.
- L13/L17 unchanged: no hidden autocomplete fan-out or additional high-volume Google loop.


## rc.23 — Canonical Google Execution / Duplicate-Universe Retirement

- Retired persisted `targetResearchSeedV1300`, `targetCategorySerpBootstrapV1310`, `targetKeywordBootstrapV1320`, `visibleKeywordJobV1340`, `businessResearchJobV1800`, and `visibleGoogleResearch*V1330` state. They remain accepted only as migration inputs or generated compatibility views.
- `scanState.businessResearchJobV3` is now the sole durable Google execution authority. `runId`, keyword plan/cursor/results, Google worker-tab ownership, current query/URL, pacing, pause and error metadata resolve into the canonical record.
- Extended schema-v3 `scheduler` additively with nested `workerTabs` merge semantics and `scheduler.google` runtime metadata. No schema-version bump and no side-channel store were introduced.
- Updated legacy-state migration so rc.17/rc.18 waiting/running/paused jobs carry their tab id, current query, URL, next eligible time and run id into canonical schema-v3 state.
- Added a storage sanitizer: retired Google keys are deleted before every `scanState` commit; startup/install migration rewrites old installations into canonical-only durable state.
- Historical message/API names continue to work through computed projections generated from `businessResearchJobV3`, preventing UI breakage without restoring a second truth universe.
- Redirected the old `startBusinessAndMarketScanV1240` route into the same event/alarm-driven visible keyword pipeline used by Continue, eliminating the old long keyword-loop route as an execution authority.
- Kept the historical keyword bootstrap helper bounded by L17's canonical <=12-query limit even though it is no longer an active route.
- Added rc.23 mixed-SERP fixture regression that executes the actual organic extractor function against sponsored + local-pack + PAA + seven-organic input and asserts correct Top-5 organic numbering plus separate SERP-feature capture.
- Normalized stale rc.15/rc.17 regression expectations to test the canonical event-driven contract rather than old runtime version numbers/store assumptions.

### Migration note

`schemaVersion` remains 3. `runId` and `scheduler.google` are additive canonical fields. On first rc.23 read/save/startup, legacy Google job fields are imported into `businessResearchJobV3`, validated, then removed from persistent `scanState`. Old handler names may receive calculated compatibility views, but modifying those views is treated only as migration input to the canonical job and never persists the legacy key.


## rc.22 — Master Plan Verification + Guardrail Enforcement

- Added contract laws L13–L18: human-paced access, read-only autonomy, single-operator crawler boundary, append-only evidence, hard resource caps, and privacy minimization.
- Added executable `STAGE_TRANSITIONS` FSM data and transition guards to `ScoutSystemContractV3`. Illegal stage jumps are rejected by the canonical helpers.
- Added runtime `RESEARCH_LIMITS` for Google query count, Top-5 rows, competitor audits/pages, sitemap ceiling, authority queries, retries and evidence-log capacity.
- Added canonical `evidenceLog`, `pause`, `scheduler`, `autonomy`, and `limits` fields inside schemaVersion 3. These are additive fields; no parallel job/store was created.
- Google keyword research now caps the default session plan at 12 queries and preserves only the first five traditional organic rows per query.
- Added human-paced query scheduling. Query #1 remains the explicit operator-triggered action; later queries checkpoint first, then use a durable alarm-backed `nextEligibleAt` instead of immediate navigation loops.
- Google consent, CAPTCHA and unusual-traffic surfaces are no longer auto-accepted or retried through. They pause the canonical job with `requiresUserAction=true`, preserve completed evidence, and wait for the operator.
- The shared Google helper now exposes operator-action blocks rather than silently clicking consent; a blocked tab is surfaced to the operator instead of being hidden/closed.
- Canonical authority research now performs one Google attempt per wake-up, uses bounded retry state, human-paced retry/next-query scheduling, and stops immediately on a Google operator-action block.
- Added append-only evidence history for target Maps/registry observations, Google organic rows and SERP features, Maps peers, competitor website audits, and authority SERP rows. Current projections may refresh; prior observations stay in `evidenceLog`.
- Added code-level read-only autonomy assertion at the canonical stage runner. Research stages cannot be configured to perform external writes.
- `clear-results` now clears the canonical scan/evidence state, transient business lookup state, workflow outbox, research alarms and active worker tabs.
- Added rc.22 regression coverage for L13–L18, FSM transitions, locked-seed boundary validation, read-only autonomy, append-only evidence, Lithuanian diacritic normalization, pacing markers and privacy clear behavior.

### Migration note

`schemaVersion` remains 3. The new `evidenceLog`, `pause`, `scheduler`, `autonomy`, and `limits` fields are additive defaults supplied by `blankJob()`/`mergeJob()`. Existing rc.19–rc.21 canonical jobs are upgraded in memory when read. Legacy Google execution stores are still compatibility inputs and remain scheduled for removal in the next duplicate-universe phase; rc.22 does not falsely claim that migration is complete.

## rc.21 — Canonical Business Record / Scan List Migration

- Exact-business projection now writes the selected/unique Maps entity directly into `businessResearchJobV3.target`; the legacy `pendingBusinessLookupV1250` business record is retired and explicitly cleared.
- Added canonical `target.scanSnapshot` and optional `mapsPeers[].scanSnapshot` as backward-compatible schema-v3 fields for completed Scan-card/audit presentation.
- The Scan list in exact-business target-market mode now reads canonical target/peer snapshots first. `scanState.results` is only a migration backfill when the corresponding canonical snapshot is missing.
- Canonical selected-business restoration reads `businessResearchJobV3.dossierState.lookupCandidate` before the transient business-lookup candidate picker.
- `get-business-lookup-v9130` overlays the canonical selected business after selection; the lookup store is explicitly transient UI state, not a second business truth source.
- Canonical migration precedence was corrected so `businessResearchJobV3.businessId` wins over `businessResearchJobV1800.leadId`.
- Legacy peer rows can no longer overwrite canonical peer category/website/audit fields.
- Historical Scan rows from unrelated prior scans can no longer leak into the current market: legacy peer backfill is restricted to business IDs present in the active target-market queue.
- Canonical post-Maps stage readers prefer `target.scanSnapshot` and canonical peer snapshots before legacy Scan rows.

### Migration note

`schemaVersion` remains 3. `target.scanSnapshot` and `mapsPeers[].scanSnapshot` are additive migration fields inside the existing frozen target/peer objects. On upgrade, a completed matching legacy Scan row may backfill a missing snapshot once; after a canonical snapshot exists, legacy rows cannot overwrite it. `pendingBusinessLookupV1250` is no longer written. The ambiguous-candidate lookup store remains transient until its picker is migrated to an in-memory/session surface in a later release.

## rc.20 — Canonical Stage Runner Migration

- Automatic target-market completion now enters the schema-v3 stage machine instead of the monolithic legacy Public Discovery runner.
- Added canonical post-Maps runners for `competitors.classify`, `competitor.audit`, `intelligence.keywords`, `intelligence.gaps`, `authority.research`, `benchmark`, `growth.plan`, and `dossier.render`.
- `competitor.audit` processes one qualified competitor per wake-up and persists `competitorCursor`; one failed competitor does not block later competitors.
- `authority.research` processes one bounded query per wake-up with bounded retries and persists its cursor inside canonical `dossierState` until this cursor receives a dedicated schema field in a future schema revision.
- Canonical competitor classes are normalized to `DIRECT | ADJACENT | PEER | NOT_RELEVANT`.
- Canonical stage outputs now win over legacy migration inputs. Legacy stores backfill missing canonical values but cannot regress a post-Maps canonical stage or overwrite saved competitor audits/keyword intelligence.
- Both Scan-card and dossier Continue paths attempt `resume-canonical-research-v2000` before starting a new Google keyword job.
- Unified Dossier Google evidence and research/AI readiness surfaces now read `businessResearchJobV3` first.
- Legacy `publicDiscoveryV2`, `zeroBudgetIntelligenceV1250`, `competitorIntelligenceV1800`, and `researchCompletenessV1800` are emitted only as compatibility mirrors when canonical `dossier.render` completes.
- Failed authority queries are retained under canonical `dossierState.authorityFailures`; bounded failure advances the cursor instead of blocking the lifecycle.
- Exact Maps/Rekvizitai scans no longer satisfy Final AI Review readiness at identity capture. AI requires the `CANONICAL-v3-mirror` deterministic gate with `aiReady=true`.
- Local Maps peer completion emits an intermediate `scout.maps-peers.completed` event instead of a false final scan-complete event. True `scout.scan.completed` and after-scan AI automation are deferred until canonical `dossier.render`.

### Migration note

No schemaVersion bump is required because rc.20 uses only fields already frozen in schema v3. The temporary authority cursor lives under the existing `dossierState` object. A future schema change may promote it to an explicit top-level cursor only with a migration note.

## rc.19 — Contract Alignment Foundation

- Added normative `SCOUT_SYSTEM_CONTRACT.md` (schemaVersion 3, laws L1–L12, stage registry, organic-row and AI-gate contracts).
- Added runtime contract/migration adapter `scout-system-contract-v3.js`.
- Added `scanState.businessResearchJobV3` as the canonical lifecycle projection. Legacy rc.12–rc.18 stores remain compatibility adapters during migration; they are no longer the preferred read model for lifecycle status.
- Enforced locked-seed preservation in the canonical projection. A downstream legacy write cannot mutate an already locked canonical category/city/country/language seed.
- Unified both visible `Continue · full internal research` button surfaces onto one side-panel-owned Google-tab launcher. Removed the pending-card call to the older rc.17 start path.
- Hardened Google organic extraction against sponsored/ad, local-pack, PAA, video/image/shopping and AI-module containers. Added separate SERP-feature observation for the visible Google keyword job.
- Canonical Google rows now carry queryId, capturedAt, position, domain, classification and `google-organic-browser` evidence source in the schema-v3 projection.
- Added contract regression tests for seed locking, canonical migration, one canonical Continue action, and organic/SERP feature boundaries.

### Migration note

This is Phase 1 of duplicate-universe removal. Existing fields such as `targetKeywordBootstrapV1320`, `visibleKeywordJobV1340`, `businessResearchJobV1800` and per-lead `publicDiscoveryV2` are still written by legacy code so older UI/tests remain compatible. `businessResearchJobV3` is the canonical projection and new lifecycle work must read/write through the contract helpers first. Later phases can delete legacy writes once all readers have migrated.

## rc.26.1 — Individual Business Auto Lifecycle

- Exact-business `Find business` now projects the resolved Maps identity into `businessResearchJobV3` / Scan list before Rekvizitai research finishes.
- Removed the unintended second manual gate after exact-business identity research. A unique exact match automatically enters the existing canonical full internal research pipeline.
- Explicit selection from an ambiguous Maps candidate list is treated as the operator's identity resolution and then auto-continues through the same pipeline.
- Ambiguous Maps results are never auto-selected.
- Downstream start/pause failures preserve the partial canonical Maps/Rekvizitai card and existing Continue fallback.
- No schemaVersion change and no new truth store. L1–L20 remain unchanged.

## CSI-01 — Content & Sales Intelligence contracts + persistence

- Added native Content & Sales Intelligence domain contracts under `lib/content-intelligence/`.
- Added immutable `profileKey + version` voice lineage and `artifactKey + revision` content lineage.
- Added tenant-scoped repository interfaces, deterministic memory repositories, and Cloudflare D1 repositories.
- Added D1/SQLite migration `0061_content_sales_intelligence.sql` and matching runtime/bootstrap schema.
- Added content claim, quality-run, and performance-observation persistence linked to exact artifact revisions.
- Preserved unknown/unmeasured numeric outcomes as `NULL`.
- Added CSI-01 certification to `npm run test:platform`; unified platform suite is 14/14 green.
- Full dependency build remains unclaimed in this environment because `npm ci` was blocked by registry `EAI_AGAIN` failures.

## CSI-02 — Protected Span Engine

- Added deterministic `lib/content-intelligence/protected-spans.ts` and exported it through the Content & Sales Intelligence public module.
- Added canonical collection for keyword, metric, business/legal/person identity, contact, URL, schema, quote, product, evidence, and action protected values.
- Added opaque token masking before rewriting and exact canonical restoration afterward.
- Added fail-closed validation for missing, duplicated, unknown, malformed, and source-colliding protected tokens.
- Added original-vs-restored literal-count verification so a rewrite cannot silently introduce extra copies of protected canonical data.
- Added longest-first masking to safely handle nested protected values such as a domain contained in a full URL.
- Preserved Unicode values verbatim, including Lithuanian diacritics.
- Added CSI-02 certification to `npm run test:platform`; unified platform suite is now 15/15 green.
- Full dependency build remains unclaimed because CSI-01 dependency installation was blocked by npm registry `EAI_AGAIN` in this environment.


## CSI-03 — Claim Grounding Engine

- Added native `lib/content-intelligence/claim-grounding.ts` and exported it through the Content & Sales Intelligence module.
- Reused the canonical RC38 Evidence/Claim Graph as the factual authority; CSI-03 creates no parallel truth store.
- Added deterministic fallback classification for factual, measured, inference, recommendation, opinion, CTA, and quote claims; explicit structured classification always wins.
- Added fail-closed validation for unknown, conflicted, rejected, stale, cross-workspace, and cross-business Evidence/Claim references.
- Measured claims require a canonical Claim with usable supporting Evidence; loose Evidence ids alone cannot certify a metric.
- Inference remains inference even when evidence-backed and must remain visibly uncertain; unhedged inference requires review.
- Recommendations remain recommendations and are not treated as observed facts.
- Added factual-promise detection for CTAs so unsupported outcome promises cannot bypass evidence requirements.
- Added artifact-level ClaimReference conversion/persistence tied to exact immutable artifact revision ids.
- Added CSI-03 certification to `npm run test:platform`; unified platform suite is now 16/16 green.


## CSI-04 — Copy Quality Engine

- Added native deterministic `artifact-policy.ts` and `copy-quality.ts`.
- Added artifact-specific PASS/REVIEW/BLOCK thresholds rather than one universal quality score.
- Added named findings for specificity, generic language, unsupported emphasis, unnamed source attribution, mechanical writing patterns, repetition, formatting, SEO safety, outreach safety, and authority safety.
- Propagated CSI-03 unsupported factual claims and CSI-02 protected-span violations as release-blocking quality state.
- Added earned-authority hard blocks for link exchanges, purchased-link language, private blog network language, do-follow demands, and scaled guest-post acquisition patterns.
- Added exact-keyword density and location-repetition checks for SEO-facing artifacts.
- Added initial native English and Lithuanian pattern coverage plus negation handling for legitimate limitation statements.
- Added exact-artifact-revision quality persistence and tenant-boundary tests.
- Added CSI-04 certification to `npm run test:platform`; unified platform suite is now 17/17 green.
- CSI-05 Voice Profile Engine is the next phase; `voiceMatchScore` remains nullable until then.

## CSI-05 — Voice Profile Engine

- Added native `lib/content-intelligence/voice-profile.ts` and exported it through the Content & Sales Intelligence module.
- Added deterministic English/Lithuanian voice analysis and native Growth OS presets: direct-commercial, consultative, technical-evidence-first, warm-local-business, and premium-minimal.
- Added fail-closed voice learning policy: only approved copy, sent outreach, published content, and explicitly approved operator edits may train profiles.
- Explicitly blocked rejected drafts, unapproved generated copy, competitor copy, and raw scraped copy from voice learning.
- Added cross-client protection: business-scoped source material cannot train workspace/operator defaults.
- Added immutable voice revision derivation metadata, parent lineage, source IDs/kinds, and exact source-artifact references using the existing CSI-01 `voice_profiles` persistence.
- Added deterministic profile resolution: explicit → business → optional operator → workspace → native preset, with business voice taking priority for the business.
- Added explicit language-mismatch handling; profiles in another language are not silently reused.
- Added deterministic voice matching and named drift findings, and wired real `voiceMatchScore` into CSI-04 artifact policies.
- Added voice-match review thresholds for sales pitches, cold/follow-up email, backlink outreach, proposals, and client reports.
- Added CSI-05 certification to `npm run test:platform`; unified platform suite is now 18/18 green.
- CSI-06 Artifact Engine is the next phase.

## CSI-06 — Artifact Engine

- Added `brief-builder.ts`, `model-router-adapter.ts`, and the native `artifact-engine.ts` orchestration layer.
- Unified CSI-02 protected-value integrity, CSI-03 Claim Grounding, CSI-04 Copy Quality, and CSI-05 Voice Profiles behind one immutable artifact generation lifecycle.
- Adapted the existing OIL provider-agnostic model router for content generation + independent validation, preserving the separation-of-duties rule.
- Added fail-closed protection against missing, stale-version, or incomplete protected-span integrity reports.
- Added complete-claim-extraction certification; generation cannot release when the adapter has not examined the complete body for claims.
- Added independent-validator degradation: validator outages or non-independent validation result in REVIEW rather than fabricated PASS.
- Added explicit `blocked` artifact status for deterministic release blocks; no schema migration is required because status is free text.
- Added `ContentArtifactBundleRepository`; memory commits preflight atomically and production D1 uses one batch for artifact + claims + quality lineage.
- Added immutable artifact revision orchestration and exact brief/model/evidence/voice/quality lineage.
- Added CSI-06 certification to `npm run test:platform`; unified platform suite is now 19/19 green.
- CSI-07 Sales Pitch + Cold Email generators are next.

## CSI-07 — Sales Pitch + Cold Email

- Added provider-neutral, segment-constrained commercial generation under `lib/content-intelligence/generators/`.
- Added Sales Pitch builder/generator requiring at least two evidence-backed business-specific observations with canonical Evidence + Claim ids.
- Added Cold Email builder/generator requiring at least one grounded observation and contact-aware immutable artifact lineage.
- Canonical factual observations are locked verbatim and protected as required CSI-02 source-quote spans; optional model executors cannot paraphrase them.
- Optional model rewriting may only return the exact supplied segment ids; added/missing/duplicate segment ids are rejected.
- Added deterministic novel-literal guard preventing unlocked rewrites from introducing new numbers, percentages, URLs, or email addresses.
- Reused CSI-03 Claim Grounding, CSI-04 Copy Quality, CSI-05 Voice Profiles, and CSI-06 independent validation / immutable artifact persistence.
- Added `outreach-adapter.ts`; generated email artifacts can be snapshotted into the existing outreach lifecycle without self-approving or sending.
- External outreach remains approval-gated; only `approved` ContentArtifact revisions satisfy the send boundary.
- Added migration `0062_csi07_outreach_artifact_link.sql` and matching Drizzle/bootstrap schema field `outreach_drafts.content_artifact_id` for exact artifact-revision lineage.
- Added CSI-07 certification to `npm run test:platform`; unified platform suite is now 20/20 green.
- CSI-08 SEO + Keyword Plans is next.


## CSI-08 — SEO + Keyword Plans

- Added native SEO Plan and Keyword Plan generators under `lib/content-intelligence/generators/`.
- Added adapters for canonical `SeoGeoMasterPlan` and `GrowthBlueprintKeywordEntry` inputs; no parallel SEO/keyword truth store was created.
- Added exact preservation for keywords, measurements, `NOT_MEASURED`, URLs, structured-data types, Claim IDs and GrowthAction IDs.
- Added first-class `claim-id` protected-span type to distinguish canonical Claim references from Evidence IDs.
- Measured keyword values now require canonical Claim references and supporting Evidence; measured values without Claim references are rejected before generation.
- `not-measured` keyword rows carrying numeric measurements are rejected; missing values remain `NOT_MEASURED`, never zero.
- Canonical SEO and keyword rows are locked against model rewriting; model executors may only improve explicitly unlocked narrative.
- Reused CSI-03 grounding, CSI-04 quality, CSI-05 voice and CSI-06 immutable artifact lifecycle.
- No database migration is required.
- Added CSI-08 certification to `npm run test:platform`; unified platform suite is now 21/21 green.
- CSI-09 Backlink Plan + Outreach is next.

## CSI-09 — Backlink Plan + Outreach

- Added native authority-target adapter that reuses the existing `AuthorityTarget` qualification workflow instead of creating a parallel backlink truth model.
- Candidate, qualified and rejected states remain explicit; rejected targets are excluded from active plans by default.
- A target marked `qualified` must also be low-risk and pass every audience/activity/ownership/contact/manipulation qualification check or the adapter fails closed.
- Added Backlink Plan artifacts with protected publisher names, publisher URLs and `NOT_MEASURED` authority-metric boundaries.
- Added Backlink Outreach artifacts that can only be built for fully qualified low-risk targets and preserve a locked no-placement-assumed boundary.
- Added an authority-specific outreach adapter binding the immutable ContentArtifact revision to the existing authority target/prospect/contact lifecycle while keeping placement state `not-claimed`.
- Manipulative link-acquisition language (link exchange, paid links, PBNs, do-follow demands, scaled guest posting) remains release-blocking through CSI-04.
- Added `organization-name` as a first-class CSI-02 protected-span kind for exact publisher/partner identity preservation.
- Expanded CTA recognition for Lithuanian short-form outreach without relaxing truth or manipulation checks.
- No database migration is required; the existing outreach schema already contains `authority_target_id` and CSI-07 `content_artifact_id` lineage.
- Added CSI-09 certification to `npm run test:platform`; unified platform suite is now 22/22 green.
- CSI-10 Proposal + Client Report is next.

## CSI-10 — Proposal + Client Report + Canonical Research Reuse

- Added `lib/content-intelligence/generators/proposal.ts` with immutable proposal-snapshot lineage, explicit service/pricing rows, evidence-backed opportunity rows, and assumption-gated scenario ranges that can never be promoted to guarantees.
- Added `lib/content-intelligence/generators/client-report.ts` with explicit OBSERVED / CALCULATED / INFERRED / NOT_MEASURED report states, formula requirements for calculated rows, evidence/Claim lineage for observed/calculated rows, and a non-causality boundary.
- Added proposal/client-report exports to the native Content & Sales Intelligence public module.
- Strengthened `scout-research-orchestrator.js` with same-mission canonical request-result reuse. An identical canonical source request is still recorded as a duplicate for backward compatibility, but its normalized observations are now attached to later relevant facets instead of being discarded.
- Added `runCanonicalBusinessResearch()` to create, plan and execute the complete relevant-facet mission before focused follow-up logic.
- Added an Alma Chaab, Kėdainiai, Lithuania certification fixture proving all 18 relevant canonical facets execute in one mission, duplicate request loops are eliminated, the canonical homepage is fetched once and reused across dependent facets, and no ritual follow-up is created when first-pass coverage is complete.
- Added CSI-10 certification to `npm run test:platform`; unified platform suite is now 23/23 green.
- CSI-11 Application APIs is next.


## CSI-11 — MVP Lead + Website Intelligence APIs

- Added eight-area evidence-bounded service-demand scoring for lead collection and sales prioritization.
- Removed implicit use of legacy/default zero website/local/authority values as measured sales need.
- Added the canonical 20-point Website Readiness Framework requested for website/SEO remediation.
- Added remediation planning with MEASURE_FIRST / READY_TO_PREPARE / MANUAL_VERIFICATION states.
- Added separate Current Strength / Opportunity / Confidence / Evidence Coverage / Sellability graph rows.
- Added server-side `/api/lead-intelligence` and `/api/business-intelligence` projections.
- Added provider-neutral dossier AI revision route backed by canonical server-side section selection and literal validation.
- Added Scout runtime `serviceDemand` enrichment without replacing the existing lead-priority contract.
- Marked Search Console, GA4, GBP, PageSpeed/Lighthouse, CrUX and DataForSEO as existing native capabilities; Ahrefs remains optional/non-native.
- Added CSI-11 Alma Chaab MVP fixture and extended the unified platform suite to 24/24.

## CSI-12 — Controlled Agent Tools

- Added `scout-content-intelligence.js` as a native extension to the existing RC40 Growth OS policy/MCP agent runtime; no second agent framework was introduced.
- Added 11 controlled tools for canonical research, mission reports, lead ranking, dossier retrieval, website readiness/remediation, internal content generation/auditing/finalization, and evidence-bounded dossier revision.
- `research.run_canonical` is L3 and approval-gated; it calls the CSI-10 canonical Research Orchestrator and preserves same-mission result reuse.
- Lead/dossier/website/content application operations use explicit `contentIntelligence` hooks and fail closed with `HOOK_UNAVAILABLE` when no server/application adapter is wired.
- Added business/workspace tenant assertions before every business-scoped application hook call.
- `website.remediation.prepare` preserves `MEASURE_FIRST`; unmeasured website gaps cannot jump into AI-generated final fixes.
- `content.generate` and `content.finalize` are internal PREPARE mutations only; CSI-12 blocks any hook result that attempts to send/publish externally or returns a `sent`/`published` artifact.
- Added CSI-12 tools to the merged MCP catalog; MCP calls traverse the same autonomy and human-approval pipeline as direct agent calls.
- Added agent-level Alma Chaab certification proving 18-facet canonical research, 11 canonical reuses, one homepage fetch, no duplicate network loop and no ritual follow-up branches.
- Added CSI-12 certification to `npm run test:platform`; unified platform suite is now 25/25 green.
- No database migration is required.
- CSI-13 simplified commercial UI is next.

## CSI-13 — Commercial Lead Intelligence UI

- Replaced the primary `/app` entry surface with a simplified commercial workflow: Scan → Ranked Leads → First Analysis → Opportunity Graph → Website Remediation → Dossier Tools.
- Preserved the complete pre-existing Growth OS operating console at `/app/advanced`; no advanced capability was deleted.
- Added `lib/commercial-ui-model.ts` to normalize server intelligence for the browser while preserving `null` / `NOT_MEASURED` semantics.
- Market discovery uses the existing Maps discovery endpoint; chosen candidates are imported into the canonical workspace and then use the existing `run-scan` action for deeper research.
- Single website scanning uses the existing `/api/scan/intake` flow.
- Lead cards use `/api/lead-intelligence`; first analysis uses `/api/business-intelligence`; AI explanations use the canonical server-side `/api/business-intelligence/revise` boundary.
- Added the 8-row commercial opportunity visualization: Current Strength, Opportunity, Confidence, Evidence Coverage and Sellability remain separate.
- Added the website remediation queue based on the CSI-11 20-point website-readiness framework. `MEASURE_FIRST` rows remain research tasks and cannot become guessed AI fixes.
- Added CSI-13 certification to `npm run test:platform`; unified platform suite is now 26/26 green.
- No database migration is required.
- CSI-14 outcome learning remains next after real provider/UI end-to-end testing.

## CSI-13.5 — DeepSeek V4 + Live AI Certification

- Updated the server/provider defaults from retired DeepSeek aliases to `deepseek-v4-flash`; `deepseek-v4-pro` is the recommended harder-reasoning option.
- Added an explicit DeepSeek provider policy and rejects legacy `deepseek-chat` / `deepseek-reasoner` aliases on new saved routes.
- Added provider JSON-output support for controlled DeepSeek structured responses without forcing that option on arbitrary custom gateways.
- Added the application commercial-copy executor bridge so CSI-07/08/09 structured generators can use the existing server AI Task Router.
- Added business-scoped `/api/ai-live-certification` with one canonical service explanation and one canonical website-remediation structured-output test.
- Added live-certification controls to the simplified CSI-13 dossier UI; provider credentials remain server-side.
- Updated the RC36/OIL illustrative DeepSeek catalog to V4 Flash/Pro so the artifact layer and application router no longer disagree on model IDs.
- Added CSI-13.5 certification to `npm run test:platform`; unified platform suite is now 27/27 green.
- No database migration is required.
- CSI-14 Outcome Learning remains next.

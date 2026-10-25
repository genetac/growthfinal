# SCOUT SYSTEM CONTRACT — schemaVersion 3

**Status:** normative / single source of truth  
**Applies to:** Growth OS Scout acquisition, public research, competitor intelligence, dossier compilation, AI review gating  
**Change rule:** every code change touching the scan/research lifecycle MUST name the invariant(s) and stage(s) it affects. A new persistent field requires a schema migration note in `CONTRACT_CHANGELOG.md`.

## A1. Non-negotiable laws

```text
L1  Maps identifies; Google Search researches; competitor sites evidence; AI synthesizes last.
L2  One canonical research record per business. Legacy stores may exist only as migration/compatibility adapters; they are not independent truth sources.
L3  Research seed {category, city, country, language} is LOCKED at capture time. Nothing downstream mutates it.
L4  Category authority: Maps result-card → Maps profile → verified owned-site schema → CATEGORY_UNKNOWN. Attributes are never category.
L5  Organic position = nth traditional organic result. Ads, local packs, PAA, video/image/shopping/AI modules never renumber organics.
L6  Every stored SERP row carries queryId, capturedAt, url, domain, classification and evidence source.
L7  Truth classes everywhere: OBSERVED | CALCULATED | HYPOTHESIS | NOT_MEASURED. Volume/CPC/KD/DR/backlink totals are NOT_MEASURED until a dated provider result exists.
L8  Every stage persists independently and is resumable by its cursor/checkpoint.
L9  One worker tab per surface (Google / Maps / competitor site). Sequential on mobile; no fan-out tab storms.
L10 Never auto-scroll or steal focus from the operator viewport. Explicit operator navigation is the only exception.
L11 Failure of one research item never blocks the job: bounded retry → FAILED → advance cursor.
L12 Rescan refreshes observations keyed by business + query + observation time; it never creates duplicate business entities.
L13 Human-paced access. Google research is bounded, sequential and visibly attributable to the active job. A CAPTCHA, unusual-traffic page, or consent wall pauses the canonical job and requires operator action; Scout never bypasses or repeatedly retries through a block. Inter-query pacing targets 8–25 seconds when a live page context can safely own the delay; alarm-driven MV3 wake-ups use a >=30 second floor where the browser enforces it. Default session cap: 12 keyword queries per business. In agency scope, all businesses share exactly one global Google worker and a >=120 second cooldown between different businesses' Google stages.
L14 Read-only autonomy. Scout may autonomously research, calculate and draft only. Publishing, outreach, review replies, profile edits or any other external write requires explicit human approval.
L15 Scoped-operator crawler boundary. `operatorScope=self` preserves the original single-business operator behavior. `operatorScope=agency` permits multiple explicitly registered businesses under one operator account, but every business keeps an isolated canonical research job/evidence log and all browser research remains low-volume, sequential and operator-visible.
L16 Evidence immutability. Captured observations are append-only in `evidenceLog`. Current projections may point to the latest observation, but an older observation is never silently rewritten. Every observation carries `capturedAt` and `evidenceSource`.
L17 Bounded resource use. Self-mode hard caps remain: <=12 Google keyword queries per session, <=5 organic rows/query, <=5 deep competitors, <=5 pages/competitor audit, <=50 sitemap URLs/competitor, <=8 authority queries, <=2 retries/item. Agency scope applies the same per-business caps, plus <=25 active registered Scout jobs and <=100 reserved Google queries/day across the operator account. A cap violation is rejected at the canonical boundary.
L18 Privacy minimization. Canonical evidence is stored locally in the extension profile unless the operator explicitly invokes a separate approved export/sync action. No Scout research stage emits third-party telemetry. In self mode, Clear removes the canonical job/evidence history. In agency mode, Clear removes only the active client's canonical job/evidence history unless a separate explicit portfolio-wide deletion is invoked.
L19 Delegated operator scope. Agency mode may research only businesses explicitly registered under the operator account. Raw evidence is accessible only inside that business scope. Cross-business references are rejected. Derived dossiers/reports/benchmarks may be shared with the registered client, but `rawEvidenceSharing` is permanently false. Agency scope is a layer above the existing Scout/Growth OS engines, never a parallel crawler, action engine or evidence universe.
L20 Recommendation truth boundary. Monday Morning / Growth Plan may surface an implementation action only when it resolves to an existing canonical GrowthAction AND at least one referenced evidence claim is source-observed/measured (not calculated, AI-inferred or unknown). AI may explain or draft around a canonical action; it never creates priority or execution authority.
L21 Historical delta truth boundary. Rank movement, review velocity, recovery/regression and change verification require at least two immutable dated observations for the same canonical business/query/entity. The first scan establishes a baseline only. Rescans append observations and compute CALCULATED deltas; they never rewrite the baseline or claim causality. Recurrence may mark a scan due and notify the operator, but it never auto-opens Google or bypasses L10/L13.
L22 Market Memory privacy/advisory boundary. Market Memory may reuse this business's own dated Monitoring and verified Outcome Learning history. Cross-business learning may expose only anonymity-qualified aggregate patterns after the existing Outcome Learning privacy thresholds pass; it never exposes another business name, city, workspace/business id, private learning-record id, source URL or raw evidence. Historical association is not causality. Market Memory is CALCULATED advisory context only and cannot reprioritize, approve, authorize, execute or verify a GrowthAction.
L23 Certification truth boundary. Automated contract/fixture certification, browser-harness certification, and real Android/live-source certification are separate states. Suspect extraction never becomes false empty truth; machine-classified failures preserve resumable canonical state.
```

## A2. Canonical state object

The canonical lifecycle record remains schema-v3 per business. In self mode it is persisted as `scanState.businessResearchJobV3`. In agency mode rc.30 persists a canonical `businessResearchJobsV3[businessId]` registry and exposes `scanState.businessResearchJobV3` only as the computed active-business compatibility view. The operator/scheduling root is `operatorAccountV1` (schemaVersion 4); it contains scope/queue/limits only and never raw evidence. From rc.23 onward, `businessResearchJobV1800`, `visibleKeywordJobV1340`, `targetKeywordBootstrapV1320`, `targetCategorySerpBootstrapV1310`, `targetResearchSeedV1300`, and the `visibleGoogleResearch*V1330` fields are **retired persisted stores**. They may be accepted as one-time migration inputs or exposed as computed compatibility views, but they MUST NOT be saved as independent state. `publicDiscoveryV2` remains a dossier-stage compatibility mirror only.

```js
// schemaVersion: 3
businessResearchJob = {
  businessId, runId, status, stage, schemaVersion,
  target: { identity, mapsProfile, registry, scanSnapshot },
  researchSeed: { category, city, country, language, categorySource, citySource, locked },
  keywordQueries: [{ id, text, tier, intentGroup, status, attempts }],
  keywordCursor,
  googleResults: { [queryId]: { capturedAt, serpFeatures, rows: [row0, row1, row2, row3, row4] } },
  mapsPeers: [{ id, identity/profile facts, scanSnapshot? }], peerCursor,
  competitors: [{ id, name, mapsPeer, organicAppearances, queriesSeen, class, qualificationScore, websiteAudit }],
  competitorCursor,
  keywordIntelligence: [],
  contentGaps: [],
  contentBriefs: [],
  authorityCandidates: [],
  benchmark: {},
  evidenceLog: [],              // append-only OBSERVED/CALCULATED evidence history
  scanHistory: [{ scanId, mode, startedAt, completedAt, target, keywords, peers, competitors, truthClass:'OBSERVED' }],
  activeScan: null | { scanId, mode:'full'|'delta', trigger, baselineScanId, startedAt },
  deltaState: { status:'NOT_MEASURED'|'CALCULATED', baselineScanId, currentScanId, keywordMovement, reviewMovement, peerMovement, competitorChanges, targetChanges, verificationSignals, summary },
  pause: null,                  // canonical operator-action-required pause
  scheduler: {
    mode, nextEligibleAt, pendingAction,
    workerTabs: { google, maps, competitor },
    google: { status, seedKey, currentQueryId, currentQuery, currentUrl, startedAt, lastNavigationAt, lastCapturedAt, lastError },
    rescan: { enabled, cadence:'weekly', nextRunAt, lastDueAt, due, autoStart:false }
  },
  autonomy: { mode: 'research-only', externalWritesAllowed: false },
  limits: {},                   // runtime copy of L17 resource caps
  growthPlan: {},
  dossierState: {},
  completedStages: [],
  failedStages: [],
  retryCounts: {},
  startedAt,
  updatedAt
}
```

### rc.30 operator scope object

```js
// schemaVersion: 4 — scope/control only; businessResearchJobV3 stays schemaVersion 3
operatorAccountV1 = {
  schemaVersion: 4,
  operatorScope: "self" | "agency",
  activeBusinessId,
  businesses: [{
    businessId, displayName, status: "active"|"paused"|"archived",
    scanMode: "full"|"delta",
    schedule: { cadence: "weekly", dayOfWeek, nextRunAt },
    dataSharing: { dossierDelivery: true|false, rawEvidenceSharing: false },
    retention: { months }
  }],
  queue: [{ businessId, status: "queued"|"running"|"paused", queuedAt, updatedAt }],
  globalGoogleLease: null | { businessId, acquiredAt, reservedQueries, status: "active" },
  lastGoogleJobReleasedAt, lastGoogleJobBusinessId,
  globalLimits: { maxActiveJobs: 25, maxDailyGoogleQueries: 100, concurrentGoogleTabs: 1, interJobCooldownSec: 120 },
  queuePolicy: { concurrentGoogleTabs: 1, interJobCooldownSec: 120 },
  dataSharing: { rawEvidenceSharing: false, derivedDeliverablesShareable: true }
}
```

Agency-mode storage rules:

- `businessResearchJobsV3[businessId]` is the canonical per-business job registry. A job never contains another business's evidence.
- `scanState.businessResearchJobV3` is not persisted as a second copy in agency scope; `getState()` projects the currently selected registry entry for legacy runtime readers.
- Client switching is blocked while a different business owns an active lifecycle/Google lease.
- Queue processing is operator-triggered. Agency mode does not turn recurring/browser research into a headless scraping service.
- The global Google lease is single-owner. A different business cannot start Google research until the previous lease is released and the 120-second cross-client cooldown passes.
- The daily Google ceiling is reserved conservatively when a business starts/resumes its visible Google matrix.
- `dataSharing.rawEvidenceSharing` is validator-fixed to `false`. Cross-business evidence refs are invalid.

### Schema rules

- `businessId` is the stable Maps/business identity used by the Scan list and dossier.
- `researchSeed.locked === true` means category/city/country/language are immutable for the active research run.
- `googleResults` stores exact dated observations. Derived keyword metrics live in `keywordIntelligence`, never inside observed rows.
- Platform/directory results (Wolt, Bolt Food, Tripadvisor, Facebook, etc.) may exist as observed SERP rows but cannot mutate the seed or become an owned-site identity.
- Retired Google stores are migration adapters/computed views only. Durable code MUST persist Google execution state exclusively in `businessResearchJobV3` (`keywordQueries`, `keywordCursor`, `googleResults`, `scheduler`, `pause`, `retryCounts`).
- `target.scanSnapshot` is the canonical completed target Scan-card/audit snapshot. `mapsPeers[].scanSnapshot` is the equivalent peer snapshot when that peer has been scanned. Legacy `scanState.results` may backfill a missing snapshot during migration but cannot overwrite an existing canonical snapshot.
- Exact-business lookup candidate lists may remain transient while the operator is choosing among ambiguous Maps matches. Once one business is unique/selected, it MUST be promoted into `businessResearchJobV3.target`; `growthOsBusinessLookupV9130` and the retired `pendingBusinessLookupV1250` are not business truth stores.
- In exact-business target-market mode, the Scan list reads canonical target/peer snapshots first. Historical rows in `scanState.results` are not automatically peers; only businesses belonging to the active target-market queue may backfill canonical peer snapshots.
- `scanHistory` is a bounded append-only history of compact dated scan summaries (default max 26). It is not a second business/entity store; each entry points back to the same `businessId` and contains only the evidence needed for deterministic before/after comparison.
- `activeScan` identifies the currently executing full/delta run so newly captured evidence can carry `scanId` provenance.
- `deltaState` is disposable CALCULATED projection data over two entries in `scanHistory`. With fewer than two dated entries it MUST remain `NOT_MEASURED`.
- `scheduler.rescan.autoStart` is always false in self-mode. A recurrence alarm may set `due=true` and notify the operator, but external browser research starts only from an operator-visible action.

## A3. Stage registry

| # | Stage ID | Input | Output artifact | Resume key |
|---|---|---|---|---|
| 1 | `identity.lock` | name + country / Maps URL | `target.identity` | `businessId` |
| 2 | `seed.lock` | identity + Maps category/address | `researchSeed` | `businessId` |
| 3 | `google.research` | seed + query plan | `googleResults` | `keywordCursor` |
| 4 | `maps.peers` | seed | `mapsPeers` | `peerCursor` |
| 5 | `competitors.classify` | peers + organic domains | `competitors[]` | none |
| 6 | `competitor.audit` | top 3–5 qualified competitors | `competitors[].websiteAudit` | `competitorCursor` |
| 7 | `intelligence.keywords` | stages 1–6 | `keywordIntelligence` | none |
| 8 | `intelligence.gaps` | keyword intelligence + target/competitor sites | `contentGaps`, `contentBriefs` | none |
| 9 | `authority.research` | seed + business identity | `authorityCandidates` | authority cursor if bounded |
| 10 | `benchmark` | target + peers | `benchmark` | none |
| 11 | `growth.plan` | stages 7–10 | deterministic `growthPlan` | none |
| 12 | `dossier.render` | all evidence | `dossierState` | none |
| 13 | `ai.review` | gated compact evidence packet | hypothesis layer only | AI job id |

Each stage follows the conceptual contract:

```text
run(job) -> { patch, nextStage }
```

The orchestrator owns stage sequencing. Stage code does not silently jump around the registry.

### A3.1 Canonical stage execution contract (rc.20+)

After `maps.peers`, automatic lifecycle execution MUST enter the schema-v3 stage machine. The legacy monolithic `runZeroBudgetPublicDiscoveryV9400()` may remain as a manual compatibility adapter, but it is not the automatic target-market continuation path.

External/browsing stages are item-bounded:

```text
competitor.audit    -> at most one competitor per wake-up -> persist competitorCursor -> schedule next wake-up
authority.research  -> at most one authority query per wake-up -> persist authority cursor -> schedule next wake-up
```

Pure deterministic stages (`competitors.classify`, `intelligence.keywords`, `intelligence.gaps`, `benchmark`, `growth.plan`, `dossier.render`) write their output directly to `businessResearchJobV3` and advance only through the stage registry. Android/service-worker interruption therefore resumes from the saved canonical `stage` plus cursor rather than re-running Google/Maps.

Legacy per-lead fields (`publicDiscoveryV2`, `zeroBudgetIntelligenceV1250`, `competitorIntelligenceV1800`, `researchCompletenessV1800`) may be emitted at `dossier.render` only as **compatibility mirrors**. They are not independent truth sources and must carry a canonical-mirror marker where supported.


### A3.2 Canonical business/Scan presentation contract (rc.21+)

The exact-business workflow has one selected business record. A unique Maps result, or one candidate explicitly selected from an ambiguous Maps set, is promoted immediately into `businessResearchJobV3.target` so Maps facts and Rekvizitai identity evidence can populate the canonical Scan list progressively. Selection is **not** the same as confirmation.

After Rekvizitai identity research reaches `review-ready | complete | partial`, the exact-business flow enters `dossierState.lookupPhase = "confirmation-required"`. `target.identity.operatorApproved` MUST remain false and no `google.research`, `maps.peers`, competitor, intelligence, benchmark, dossier or AI-readiness stage may start until the operator presses **Confirm** on the enriched Scan-list identity card. Confirm sets operator approval and launches the existing canonical pipeline automatically. **Decline** removes only this unconfirmed canonical target; it must not mutate prior completed scan results or create a declined-business truth store.

`scanState.results` is a compatibility/migration source for completed scan snapshots only. During exact-business target-market research it MUST NOT define identity, category, city, selected-business state or peer membership. Peer backfill is limited to IDs present in the current target-market queue.

The transient business-lookup store is permitted only for **ambiguous candidate choice and short-lived progress/confirmation UI**. After selection, `businessResearchJobV3.dossierState.lookupCandidate`/`target` are authoritative. The legacy `pendingBusinessLookupV1250` record is retired and MUST NOT be written as a parallel business entity.


## A3.3 Explicit FSM and scheduler contract (rc.22+)

The stage registry is executable data. `ScoutSystemContractV3.STAGE_TRANSITIONS` defines the allowed normal transition from each stage. A stage may remain on itself while an item cursor advances; any non-rescan jump outside the transition table is a contract error.

Long/background continuation uses browser events plus durable alarms. Background code MUST NOT rely on a `setTimeout` loop surviving MV3 service-worker suspension. A canonical job can persist:

```js
scheduler: {
  mode: 'event-and-alarm',
  nextEligibleAt,
  pendingAction,
  workerTabs: { google, maps, competitor }
}
```

The Google keyword stage opens the first query from an explicit operator action. Later queries are paced and scheduled. If the browser requires a >=30 second alarm floor, the actual wait may exceed the nominal 8–25 second human-pacing target; it must never be shorter because of retry churn.

## A3.4 Canonical pause states (rc.22+)

`status: 'paused'` plus `pause.requiresUserAction === true` is authoritative for CAPTCHA, unusual-traffic, consent-wall and equivalent access blocks. The crawler MUST preserve completed evidence, stop automatic navigation/retries, and tell the operator why it paused. Resume is explicit after the operator resolves the visible page.


### A3.3 Canonical Google execution contract (rc.23+)

`google.research` has exactly one durable truth universe: `businessResearchJobV3`. The following runtime facts MUST live there:

```text
query plan        -> keywordQueries
resume cursor     -> keywordCursor
dated observations-> googleResults
worker tab        -> scheduler.workerTabs.google
current query/url -> scheduler.google.currentQueryId/currentQuery/currentUrl
pacing            -> scheduler.nextEligibleAt + pendingAction
block/pause        -> pause
retry state        -> keywordQueries[].attempts / retryCounts
run identity       -> runId
```

Historical rc.13–rc.18 keys may be read once to upgrade an installed profile. After migration, `saveState` strips those keys before committing `scanState`. A compatibility API may calculate their old shapes from the canonical job for older UI/message handlers, but those calculated shapes are not persisted and cannot win over canonical values.

Every old `scan-business-and-market-v1240` caller MUST enter the same event/alarm-driven visible Google pipeline as the canonical Continue action. The pre-rc.17 long keyword loop is not an execution path.

The mixed-SERP acceptance fixture MUST execute the real `extractGoogleOrganicResults()` function against a fixture containing sponsored content, a local pack, PAA and at least seven organic candidates, and assert that positions 1–5 are the first five traditional organic results while SERP features are recorded separately.

## A3.6 Monday Morning / recommendation projection contract (rc.26+)

`MondayMorningView` is a disposable presentation projection. It is never a persistent action authority. Its inputs are the latest canonical Strategy Compiler opportunity set, canonical GrowthActions and canonical evidence ledger.

The default operator view answers only:

```text
What is wrong?       -> Top 3 deterministic problems
What is the upside?  -> Top 3 deterministic opportunities
What do I do now?    -> max 5 canonical GrowthActions passing L20
```

Rules:

- Problems/opportunities are `CALCULATED` and retain evidence references.
- A visible weekly action MUST be an existing canonical GrowthAction from the current compiler run.
- A visible weekly action MUST resolve at least one evidence ref to source evidence (`direct-observation`, `google-first-party`, `first-party-measured`, `external-dataset` or `owner-reported`) whose quality is not unknown/conflicted.
- Proposal/Blueprint/AI rows do not become actions merely because they are useful. They await deterministic Strategy Compiler materialization.
- The ordering uses the existing deterministic canonical `priorityScore`; Monday Morning does not invent another score.
- Max five visible actions. Remaining canonical actions stay in the existing canonical/Blueprint drill-down.
- Every displayed evidence reference must be navigable to the canonical evidence registry.
- `movement since last scan` is `NOT_MEASURED` until two dated observations exist. In rc.27 it becomes `CALCULATED` only from canonical scan/Monitoring history; zero changes after a second run is a measured no-change result.
- Formal action verification remains the existing independent Verification authority. Monitoring may invalidate/regress a prior verification receipt; Monday Morning may display that state but cannot self-verify an action.
- Delta/verification can prove a postcondition or monitored fact changed. They MUST NOT claim that the action caused a lead, booking, sale, ranking or other business outcome.
- Existing Policy/Approval/Workflow/Verification boundaries remain unchanged. Projection is not authorization.

## A3.7 Delta / rescan / verification contract (rc.27+)

A completed canonical research lifecycle contributes exactly one compact dated `scanHistory` entry. The first entry establishes a baseline. A later full/delta run may calculate movement only by comparing the newest entry with the immediately preceding immutable entry.

Required rules:

```text
first scan                 -> OBSERVED baseline; movement NOT_MEASURED
second+ completed scan     -> OBSERVED current snapshot + CALCULATED delta
keyword movement           -> same queryId, previous/current owned-domain organic position
review velocity            -> same business/entity, two dated review counts, elapsed time > 0
competitor/site change     -> same competitor identity + bounded public-audit fingerprint
weekly recurrence          -> due/reminder only; operator starts the visible browser research
formal action verification -> existing Growth OS Verification receipt / Monitoring Engine, never Scout self-attestation
business outcome causality -> separate Outcome/Experiment layer; never inferred from temporal delta
```

- Rescan reuses the locked identity and seed. It does not re-identify the company or mutate category/city.
- Before a delta run, Scout refreshes the confirmed target Maps profile, then runs the same bounded Google → Maps peers → competitor → intelligence → benchmark → dossier lifecycle.
- The current Google/Maps/competitor evidence is appended to `evidenceLog`; old scan evidence remains intact.
- `compileScanDelta(previous,current)` is deterministic contract code. It classifies rank movement as improved/declined/gained/lost/unchanged and calculates review-count velocity only when two dated counts exist.
- A CALCULATED competitor review velocity MUST cite the same `baselineScanId` / `currentScanId` as `deltaState`; the validator rejects invented velocity after an unrelated scan.
- Growth OS reuses its existing durable `monitoringRuns`, `monitoringChangeEvents`, Verification receipts and Business Digital Twin monitoring projection. rc.27 MUST NOT introduce `deltaHistoryV2`, `reviewHistoryV2`, or another server-side monitoring authority.
- Monday Morning reads those canonical monitoring/verification projections. A previous verified action becomes `regressed` when current Monitoring evidence invalidates its postcondition.

## A4. Google organic-row contract

For each keyword query Scout stores at most the first five **traditional organic** results. Ads/sponsored blocks, Maps/local pack, People Also Ask, image/video/shopping modules, AI answer modules and Google-owned navigation are excluded from organic numbering and can be recorded only in `serpFeatures`.

Every stored row MUST include:

```js
{
  queryId,
  capturedAt,
  position,            // 1..5 among traditional organic rows only
  title,
  snippet,
  url,
  domain,
  classification,      // direct-business | editorial | directory | aggregator-platform | social | other
  evidenceSource: 'google-organic-browser'
}
```

## A5. Competitor contract

Maps peers and organic domains are separate observed sources and are cross-referenced before qualification.

Allowed classes:

```text
DIRECT
ADJACENT
PEER
NOT_RELEVANT
```

Only the strongest 3–5 qualified competitors receive bounded deep audits (normally ≤5 public pages each). Aggregators/platforms can be SERP evidence but are not deep-audited as direct business competitors.

## A6. AI gate

AI Review is optional and last. The default first-pass gate requires a confirmed identity/seed, sufficient Google query/SERP evidence, local peers, qualified competitors and compiled keyword intelligence. AI may synthesize strategy but writes only `HYPOTHESIS` output and cannot upgrade `NOT_MEASURED` metrics.

For exact Maps/Rekvizitai scans, identity capture alone MUST NOT make Final AI Review eligible. The canonical `dossier.render` readiness result is the gate authority; compatibility UI may mirror it but may not create a second readiness rule.

## A7. Agent task contract

Every agent/task touching Scout must begin with:

```text
Stage(s): <stage ids>
Invariant touched: <L#>
Schema change: none | <field + migration>
Must not: <relevant prohibited behavior>
Acceptance test: <specific definition-of-done case>
```

No silent schema drift. Every contract-affecting change is appended to `CONTRACT_CHANGELOG.md`.

## A8. Runtime validation / patch boundary

`ScoutSystemContractV3.validate(job)` validates complete canonical jobs. `validatePatch(job, patch)` is the boundary for new stage/schema patches and rejects locked-seed mutations, illegal stage transitions, and resource-cap violations. Zod is not required for v1.0 because the extension runtime already ships a hand-rolled validator with no added bundle/dependency cost; replacing it with Zod later is permitted only if equivalent contract tests remain.

## A9. Storage policy

The MV3 manifest currently declares `unlimitedStorage`, so structured `chrome.storage.local` evidence is not constrained by the default local quota on supported Chromium builds. IndexedDB is reserved for genuinely bulky immutable artifacts (for example optional raw HTML snapshots) and MUST NOT create a second business/job truth model. Metadata/index pointers remain in the canonical job.

## A10. Verification boundary

Automated unit/fixture tests can verify schema, FSM, extraction and recovery logic. A real Android/Chromium smoke test remains a manual certification gate because service-worker/tab suspension behavior cannot be truthfully certified from Node alone. Release notes must distinguish "automated regression passed" from "real-device certified".



## rc.24 Search Intelligence Extension

- `businessResearchJobV3.searchIntelligence` is an additive schema-v3 field. No side-channel intelligence store is authoritative.
- Visible Google autocomplete/suggestion text, People Also Ask questions, and related searches are stored only when observed on the visible Google surface and are `OBSERVED`.
- SERP composition, commercial-density and winnability are deterministic `CALCULATED` signals derived from bounded dated evidence. They are never CPC, volume, CTR, traffic, keyword difficulty, or ranking probability.
- Business-family classification and keyword→asset mapping are `CALCULATED`; generated content recommendations remain `HYPOTHESIS` until approved/executed.
- Hidden high-volume suggestion crawling is prohibited. L13 pacing and L17 query ceilings remain unchanged.

## rc.25 Competitor Intelligence Extension

- `businessResearchJobV3.competitors[]` remains the only canonical competitor record set. rc.25 adds evidence fields on those records and an additive `benchmark.competitorIntelligence` projection; no parallel competitor store is authoritative.
- `competitor.audit` remains sequential and bounded by L17: at most five qualified competitors, at most five inspected public pages per competitor, and at most 50 retained same-origin sitemap URLs per competitor.
- JSON-LD/schema types, page titles/H1/meta/indexability, CMS/mobile/canonical/robots/sitemap observations and the retained sitemap inventory are `OBSERVED` when captured from the dated public site. Aggregate coverage/benchmark percentages are `CALCULATED`.
- Maps rating/review-count baselines and up to five already-visible review snippets are `OBSERVED`. Scout does not open/scroll/paginate a review surface merely to manufacture a larger review sample.
- Review themes are deterministic `CALCULATED` labels over those bounded visible snippets. They are not population-wide sentiment analysis.
- Review velocity is `NOT_MEASURED` in an rc.25/single-snapshot record. rc.27 may upgrade it to `CALCULATED` only after two dated observations for the same competitor; the validator requires matching baseline/current scan IDs and elapsed time.
- Domain Rating, backlink totals, competitor traffic, conversion rate and similar provider metrics remain `NOT_MEASURED` unless a dated approved provider supplies them.
- Competitor evidence remains read-only. rc.25 does not publish, contact, review-reply, alter profiles, or mutate competitor websites.
## rc.26 Monday Morning + Canonical Actions Extension

- Monday Morning is a disposable presentation projection over the current canonical Business Digital Twin strategy, canonical GrowthActions and canonical Evidence Registry. It MUST NOT persist or own a second action list.
- The default decision surface is bounded to Top 3 Problems, Top 3 Opportunities and at most five current actions.
- L20 is executable: a weekly action is eligible only if it resolves to an existing canonical GrowthAction and at least one referenced claim is source-observed/measured. Calculated-only, AI-inferred, conflicted or unknown evidence cannot promote a proposal into the weekly action list.
- Strategy Compiler priority remains deterministic authority. Monday Morning may display that score; AI and presentation code MUST NOT reprioritize canonical actions.
- Desktop evidence links resolve to the canonical Evidence Registry. Mobile Today consumes the same Monday Morning projection rather than compiling a second phone-specific recommendation set.
- Policy, Approval, Workflow, independent Verification and Outcome Learning authority remain unchanged. Monday Morning can present an action but cannot approve, authorize, execute, verify or claim an outcome.
- Movement since the previous scan is `NOT_MEASURED` until two dated observations exist. rc.27 supplies the append-only scan/Monitoring history and deterministic delta projection; Monday Morning displays it without creating new measurement authority.


## rc.27 Delta / Rescan + Verification Extension

- Added L21 Historical Delta Truth Boundary and executable `RESCAN_CONTRACT`.
- Added bounded `scanHistory`, `activeScan`, `deltaState` and `scheduler.rescan` fields inside schemaVersion 3; no parallel history store.
- `Rescan now` refreshes the confirmed target Maps profile and re-enters the same canonical Google → peer → competitor → intelligence → benchmark → dossier pipeline with the original locked seed.
- The first completed run is baseline-only. The second+ run calculates keyword movement, target review movement/30-day velocity, peer movement, competitor/site changes and verification candidate signals.
- Competitor review velocity may become `CALCULATED` only when its scan IDs exactly match the current canonical delta pair.
- Weekly recurrence is a due reminder (`autoStart:false`). It never opens Google or starts browser research from a background alarm.
- Growth OS Monday Morning now projects the existing Monitoring Engine delta (`monitoringRuns` / `monitoringChangeEvents`) and existing independent Verification receipt. No second server-side delta/verification authority was added.
- A monitoring regression may mark the current action verification state `regressed`; delta/verification still does not prove causal business outcome impact.

## rc.28 Market Memory Extension

- Added L22 Market Memory privacy/advisory boundary.
- Growth OS reuses existing `monitoringRuns`, `monitoringChangeEvents`, private verified `outcomeLearningRecords`, and anonymity-qualified `outcomePatternStatistics`. rc.28 MUST NOT create a second raw history or cross-client evidence database.
- `market.memory` is a CALCULATED canonical Evidence Registry projection and Business Digital Twin field. The Business Digital Twin schema advances to 19; Scout `businessResearchJobV3` remains schemaVersion 3.
- Business-local memory may retain this business's monitoring run IDs and private learning record IDs as source references because they never leave that business scope.
- Cross-business/category memory exposes aggregate categorical dimensions and statistics only after Outcome Learning eligibility/privacy thresholds pass. It MUST NOT contain another business name, city, workspace id, business id, raw evidence payload, private learning record id or source URL.
- Market Memory readiness is deterministic: `empty` → `baseline` → `history-ready` → `learning-ready` → `network-ready`. A single monitoring run establishes baseline only; historical trend requires dated comparison history under L21.
- Current-action memory may report private same-action history or an exact anonymity-qualified aggregate pattern match. It MUST NOT modify Strategy Compiler priority, canonical GrowthAction identity, approval policy, execution authorization or verification state.
- Desktop Monday Morning and mobile Today consume the same disposable rc.28 Market Memory projection. No phone-specific or presentation-specific memory authority exists.
- `market.memory_refreshed` is a public learning-domain event describing a recalculated projection; it is not an execution event and grants no autonomy.
- Outcome association remains non-causal. Business-outcome causality remains the separate Outcome/Experiment layer.



## rc.29 Certification Extension

### L23 — Certification truth / failure boundary

- Certification status is evidence, not optimism. Automated fixture/contract success, browser-harness success, and real Android/live-source certification are separate states and MUST NOT be conflated.
- Runtime research failures are machine-classified into exactly: `blocked | layout | network | tab-closed | extension-context | bug`. Free-text error details may accompany the class but cannot replace it.
- Google extraction uses an explicit layout canary. A populated Google Search surface that yields zero organic rows is `layout`/suspect and MUST pause before an empty SERP observation is persisted. Zero rows may be stored only when an explicit no-results state is observed.
- Closing/suspending a worker tab or invalidating extension context MUST preserve the canonical business, locked research seed, cursor, prior results and append-only evidence. Recovery resumes the unfinished unit rather than rebuilding the job from zero.
- Automated Node/fixture checks may certify contract/schema/extractor/recovery logic. Playwright/headless Chromium browser execution is a separate automated browser gate. If the environment cannot execute it, status is `BLOCKED_ENVIRONMENT`, never PASS.
- Real Android suspension/recovery, live Google/Maps/Rekvizitai behavior, consent/CAPTCHA pause and a complete live-client run remain manual certification gates before 1.0 RC.
- rc.29 adds diagnostic/certification metadata inside `businessResearchJobV3.certification`; it does not create a second research truth store or grant new autonomy.


## rc.30 Agency Convergence Extension

- L15 is amended from single-operator to scoped-operator (`self | agency`); self behavior remains backwards-compatible.
- L19 is activated as the delegated-operator/client-isolation law.
- L13 is amended for agency pacing: one global Google worker across the entire operator account and >=120 seconds between different clients' Google stages.
- L17 is amended with agency ceilings: <=25 active registered Scout jobs and <=100 reserved Google queries/day, while all existing per-business limits remain unchanged.
- `operatorAccountV1` (schemaVersion 4) owns only scope, queue, sharing policy and global worker/limit state. It does not own research evidence or actions.
- Agency Scout persists one schema-v3 canonical research job per registered business in `businessResearchJobsV3`. The active single-job field is a computed compatibility view only.
- Existing Growth OS Agency God Mode/Attention Queue/batch engine remains the portfolio authority. rc.30 only converges Scout client scope with it; no second agency dashboard or action engine is created.
- Raw browser evidence never travels between clients. Derived Dossier/Report delivery is allowed only for the matching registered business.
- Client context switching is explicit and whole-workspace; mixed-business research screens are invalid.
- Queue processing remains operator-triggered and read-only. It may resume deterministic research or a due delta scan, but never publishes, sends outreach, approves actions or bypasses rc.26.2 identity confirmation.
- Clear/reset in agency mode removes the active client's local research evidence without silently deleting the rest of the agency portfolio.

# Growth Decisions, the scan archive and the learning loop — plan

Status: plan with decisions G1–G5, 29 October 2026. Nothing in this file is implemented yet unless a section says "exists" or a phase is marked done in section 6. It extends the existing Growth OS (Worker + D1, `/admin`, business-scoped evidence); it does not replace it. Source: the owner's Growth Decision framework plan (29 Oct) and the owner's request for a database of every scan that new clients are checked against.

## 1. What already exists (baseline, read from the code)

| Area | Exists today | Where |
|---|---|---|
| Provider calls | DataForSEO: Google organic SERP (live advanced), ranked keywords (Labs), backlinks summary, anchors, referring domains, competitors, top pages, domain intersection (link gap), on-page instant pages. SerpApi and ValueSERP as alternative SERP providers. PageSpeed Insights and CrUX. Google Search Console (OAuth sync). Google Business Profile (posts, reviews). Maps discovery by search links. AI models (OpenAI, Anthropic, Gemini, DeepSeek) | `lib/provider-orchestration.ts`, `lib/providers.ts` |
| Spend control | Per-run budget cap, cost per dataset, "credit-saver" and "complete" profiles, one live task per request, request reserve | `runProviderEvidenceBlueprint` |
| Credentials | Workspace vault with server fallback, scoped per workspace | `lib/research-provider-credentials.ts`, `workspace_integration_credentials` |
| Scan storage | Each scan keeps its evidence as one JSON document (normalized provider rows, metrics, cost, capture time, freshness) with a hash and a baseline scan | `scans`, `scan_evidence_records`, view `canonical_scan_snapshots` |
| Evidence and claims | Evidence claims with providers, freshness, confidence; dossier projection | `evidence_claims`, `lib/canonical-evidence*.ts`, `lib/canonical-dossier-projection.ts` |
| Opportunities | Compiled opportunities per business with components, coverage, score, priority, evidence links, status | `growth_opportunities`, `lib/opportunity-compiler.ts` |
| Outcomes and learning | Experiments and observations; outcome receipts; outcome learning records; **cross-workspace patterns only from opted-in workspaces and only with at least 5 samples, 5 businesses and 3 workspaces**; market memory projection | `growth_experiments`, `business_outcome_receipts`, `outcome_learning_*`, `lib/outcome-learning-engine.ts`, `lib/market-memory-engine.ts` |
| Browser collection | Local Scrapling service for pages without an API | `scrapling-service/`, `scripts/start-scrapling.mjs` |
| File storage | R2 bucket binding `BUCKET` (used for site artifacts) | `lib/product-data.ts` |

**The gap the owner named:** provider results are kept only inside each scan's own JSON document. Nothing indexes them by what was asked (query, domain, location, language, device, date), so:
- a new client in the same city or category cannot see what earlier scans already found;
- the same SERP or keyword lookup is paid for again;
- history for one query or competitor cannot be followed across clients and dates.

Also missing:
- keyword discovery from seed phrases (DataForSEO Labs Keyword Overview / Keyword Ideas);
- a decision record that ties one opportunity to its score version, approval of an exact version, execution receipt and outcome;
- per-provider spend across runs.

## 2. The scan archive ("market observations")

One row for every provider result, written by the provider adapter before anything else uses it.

| Field | Meaning |
|---|---|
| `id`, `request_hash` | Stable hash of provider + endpoint + normalized request (query, target domain, location code, language, device, options) |
| `provider`, `endpoint`, `capability`, `adapter_version` | Who answered, which call, which adapter normalized it |
| `subject_kind`, `subject_key` | What it is about: `query:<normalized phrase>`, `domain:<registrable domain>`, `place:<place id>`, `url:<normalized url>` |
| `location_code`, `language`, `device` | Market dimensions; never borrowed from another business |
| `captured_at`, `fresh_until` | When it was observed; until when it may be reused for a new run |
| `cost_usd`, `credit_units`, `item_count`, `status` | Spend and outcome (`measured`, `empty`, `error`); an empty answer is stored as empty, never as zero demand |
| `rows_json` | Normalized rows (bounded); the full raw response goes to R2 under `observations/<id>.json.gz` |
| `scope` | `market` (public data about markets and public domains: SERPs, keyword metrics, backlink data of public sites) or `private` (Search Console, Business Profile, client-supplied economics) |
| `workspace_id`, `first_business_id`, `run_id` | Who paid for it and why; links back to the run |

Rules:
1. **Write first, never overwrite.** A new observation is a new row. History per subject is the list of rows over time.
2. **Reuse before paying.** Before a provider call, the adapter looks for a `market` observation with the same request hash that is still fresh. If found, the run records a *reuse* (cost 0, original observation id) instead of calling. Freshness defaults (configurable per capability): SERP 7 days, keyword metrics 30 days, backlinks 30 days, on-page 14 days. An operator can force a fresh call.
3. **Private never crosses businesses.** `private` observations are visible only to their business. `market` observations are shared within the workspace (the agency's own data). Sharing across workspaces happens only through the existing anonymized outcome-learning thresholds, never as raw rows.
4. **Scans become references.** A scan's evidence document lists the observation ids it used. Existing scans stay as they are; a backfill job extracts their provider datasets into observations (marked `backfilled`, with the original scan id), so nothing collected so far is lost.
5. **Every scan run, not only provider calls**, records its inputs (request revision, seeds, profile, budget) so the question "why did we recommend this on that date?" has an answer.

### What a new client sees ("prior knowledge")

When a business is created or scanned, `/admin` shows what the archive already holds:
- earlier SERPs for the same queries in the same city, with their dates;
- keyword metrics already bought for the category;
- competitors already analysed, with backlink and on-page data, and earlier link gaps;
- earlier decisions in the same category and city: what was recommended, approved or rejected, and what happened, from this workspace;
- the anonymized network patterns where the thresholds are met.

Each item shows its age and whether a fresh call is advised.

## 3. Growth Decisions

A Growth Decision links:
- business and request revision;
- cluster or opportunity version;
- proposed action (page, listing, content, design, outreach);
- score with its scoring version, weights and input snapshot;
- confidence (high / medium / low) and risk (clear / review required / blocked);
- the observations used;
- the brief;
- approvals, each for an exact version;
- execution receipts;
- outcome records.

States:
`draft → researching → proposed → in_review → approved | rejected | needs_revision → executing → completed → measuring`, plus `blocked`, `failed` and `cancelled`.

A material change to an approved decision sends it back to review. An approval never covers a later version.

**Reuse:**
- `growth_opportunities` stays the compiler's output; a decision references one or more opportunity rows.
- Outcomes reuse `growth_experiments`, `business_outcome_receipts` and `outcome_learning_records`.
- The dossier stays a projection.

**Scoring (0–100), versioned.** Starting weights, to be calibrated:

| Component | Weight |
|---|---|
| Demand | 25 |
| Commercial fit | 20 |
| Achievability | 20 |
| Margin potential | 15 |
| Trend | 10 |
| Strategic fit | 10 |

Scoring rules:
- An unknown input is unknown, not zero: the score is marked provisional and confidence drops.
- Providers' difficulty and competition values are stored separately and never averaged.
- Risk is separate and can block regardless of the score.

## 4. The learning loop

1. Every decision keeps the score, the scoring version and the inputs it had.
2. Every completed decision gets an outcome record after its measurement period: Search Console clicks and impressions for the target queries and page, rank observations from the archive, and business results where the client gives them.
3. A calibration report compares predicted with observed, per scoring version, action type, category and city. It covers how many decisions met their expected direction, and where confidence was wrong.
4. Weights change only as a **new scoring version** that an operator approves after reading the report. No silent drift. Old decisions keep their old version, so they stay explainable.
5. Patterns across clients use the existing outcome-learning thresholds (opt-in, ≥5 samples, ≥5 businesses, ≥3 workspaces).

Learning stays explainable and reversible because nothing overwrites the past.

## 5. Tools that make scans better (guidance)

| Tool | What it adds | Needed for | Cost model | Status |
|---|---|---|---|---|
| DataForSEO SERP (Google organic live) | What ranks for a query in a city, with result types and features | Achievability, competitor discovery | Pay per request | Exists |
| DataForSEO Labs — Keyword Overview, Keyword Ideas/Suggestions, Ranked Keywords | Volume, CPC, intent, difficulty for seed phrases (up to 700 per request); what a domain already ranks for | Demand, commercial fit, clusters | Pay per request | Ranked Keywords exists; Overview and Ideas to add |
| DataForSEO Backlinks (summary, referring domains, intersection) | Authority and link gaps against chosen competitors | Achievability, outreach | Pay per request; may need a backlinks subscription | Exists |
| DataForSEO On-Page | Technical state of the client's pages | Website fixes | Pay per page | Exists (instant pages) |
| Google Search Console | Real clicks, impressions and positions for the client's own site | Outcomes, the learning loop | Free; needs the client's OAuth consent | Exists (sync) |
| Google Business Profile | Reviews, posts, profile state | Local actions, outcomes | Free; needs the client's access | Exists |
| PageSpeed Insights / CrUX | Speed and Core Web Vitals | Website score | Free key, quotas | Exists |
| Google Places API (New) | Business details, categories, rating counts for the client and nearby competitors | Local competitor set, category facts | Pay per request | Default discovery source when a key is configured; answers archived (phase C) |
| Scrapling (browser) | Pages without an API: ordering platforms (Wolt, Bolt Food), social pages, menus | Channel evidence | Own hosting; respect site terms | Exists as a local service; marketplace listing adapter added (off until a host is allow-listed) |
| SerpApi / ValueSERP | Second SERP opinion, other engines | Disagreement checks | Pay per request | Exists as alternatives |
| Ahrefs / Semrush | Second difficulty and backlink opinion | Later, when cost is justified | Subscription | Not connected (later) |
| AI models | Clustering, briefs, QA checks — always on stored evidence, never as a source of facts | Clusters, briefs | Per token | Exists (providers configured per workspace) |

**Minimum for a Lithuanian restaurant client:**
- DataForSEO (SERP and Labs), the client's Search Console, Business Profile and PageSpeed;
- Google Places to add;
- Scrapling for ordering platforms when the client sells there.

Before any feature is promised to a client, check each provider against the actual account: endpoint access, pricing, Lithuanian coverage, licence for reuse.

## 6. Build order and exit gates

| Phase | Work | Done when |
|---|---|---|
| A. Archive — **done 29 Oct (on recorded responses)** | `market_observations` table and R2 raw storage; adapters write observations; reuse before paying; spend ledger per provider and run; backfill from existing scans | A run on recorded provider responses stores observations; a second run with the same request reuses them at zero cost; backfill turns every stored scan dataset into observations without changing the scans; private rows never show for another business |
| B. Prior knowledge — **done 29 Oct (API and panel; panel not opened in a browser)** | `/admin` panel for a new or existing business: earlier SERPs, keywords, competitors, decisions and outcomes, with dates and freshness | A second business in the same city and category sees the first one's market observations, never its private data |
| C. Keyword discovery — **done 29 Oct (recorded answers)** | Labs Keyword Overview and Ideas adapters for seed phrases; missing data kept as unknown | Seeds produce sourced keyword observations with cost; no-data keywords are unknown, not zero |
| D. Decisions — **done 29 Oct** | `growth_decisions`, versioned scoring with input snapshots, confidence and risk, state machine, approval per version, execution receipt | An operator creates a decision from a saved business revision, sees its evidence and score breakdown, approves or rejects it, and reopens it later unchanged; an edit after approval returns it to review |
| E. Clusters and briefs — **done 29 Oct** | Explainable clusters; structured brief; QA checks | A reviewer sees why each opportunity was proposed, what is missing, and how a changed assumption changes the score |
| F. Outcomes and calibration — **done 29 Oct (recorded data; panel not opened in a browser)** | Measurement periods from Search Console and the archive; calibration report per scoring version; new scoring versions only by approval | A completed decision gets an outcome record; the report compares predicted with observed; changing weights creates a new version and leaves old decisions explainable |
| G. Backlink outreach, Places, marketplaces — **done 29 Oct (recorded answers; panels not opened in a browser)** | Link-gap prospects with reasons, outreach drafts needing approval; Google Places adapter; marketplace adapters via Scrapling | Every prospect has a reason; every message needs approval; each adapter writes observations like the others |

Every phase ships with tests on recorded provider responses. No live provider calls run from this workspace: they cost money and there are no credentials here. The owner runs the first live call with a budget cap.

### Phase A–B as built (29 October 2026)

- Migration `0078_market_observations`: `market_observations` (append-only; scope market/private; request hash; subject; market; cost; normalized rows; R2 raw key) and `observation_uses` (spend ledger: paid or reused, per run).
- `lib/market-observations.ts`: archive per run (reuse a fresh *market* answer with its raw response, else record the paid one), history and spend queries, backfill of provider datasets in past scans (once each; scans unchanged; backfilled rows are history only, never reused because they have no raw answer), prior knowledge for a business.
- `lib/provider-orchestration.ts`: every DataForSEO request goes through the archive when a run has one (`AsyncLocalStorage`); reused datasets keep their original capture time, cost nothing and do not count against the per-run request limit; a failed archive write never loses a paid answer. The automatic scan SERP and the provider blueprint both run with the archive; `forceFresh` asks the providers again.
- `GET/POST /api/scan-archive` (workspace read / operate), and a "Scan archive" panel under the business dossier (`/admin?view=analysis&businessId=…`).
- Not yet archived: SerpApi and ValueSERP answers (DataForSEO is the default SERP provider), Search Console and Business Profile syncs (they will be written as `private`).
- Tested on recorded DataForSEO answers with real SQL (D1 stand-in) and an in-memory R2; no live provider call was made.

### Phase C as built (29 October 2026)

- `lib/keyword-discovery.ts`, `POST /api/keyword-discovery` (operate), "Find keywords" in the Scan archive panel.
  - Overview: up to 700 phrases; ideas: up to 200 seeds and 1,000 ideas.
  - Country market from the business (Lithuania → "Lithuania" / `lt`). Labs coverage for a market must be confirmed on the account.
- **Archive first, per phrase.**
  - Overview requests only phrases without fresh metrics (30 days) for that market.
  - Every phrase gets its own index row (`keyword-metrics`), including phrases without data: they are recorded as unknown, never zero, and not bought again while fresh.
  - Ideas answers are reused whole.
- Ad competition (paid search) and organic keyword difficulty (provider scale) are separate fields.
- Budget cap; nothing is requested below the per-request reserve or without credentials (known phrases are still shown).
- **Google Places is the default discovery source (G4)** when configured.
  - `GROWTH_OS_DISCOVERY_SOURCE=browser` puts the browser collector (search links) first; reading the open Maps view always uses the browser.
  - Places answers are archived (market, 30 days) and a fresh answer to the same search is reused instead of paid.
  - Places reports no price per call; its cost is set on the Google account.

### Phase D as built (29 October 2026)

- Migration `0079_growth_decisions`: decisions, content versions, scores, events (append-only), execution receipts.
- `lib/decision-scoring.ts`: `growth-score-v1` weights.
  - Unknown inputs are never zero: the score covers the known weight and shows `coverage`, marked provisional.
  - Confidence comes from coverage, evidence age (older than 60 days), provider disagreement and margin assumptions.
  - Risk (clear / review required / blocked) is kept separate, and a high score never cancels it.
  - "What if" shows how a changed assumption moves the score.
- `lib/growth-decisions.ts`:
  - Scores come from the archive: latest keyword metrics for the phrases, and the business's own position from archived SERPs. The input snapshot and observation ids are kept with each score.
  - State machine as in section 3.
  - Approval requires the approve permission, the exact current version, a reason, a permitted action and no blocking risk. The approver may be the version's author (single-operator agencies); that is recorded.
  - A material edit after review or approval creates a new version, returns the decision to review and drops the old approval.
  - Execution is idempotent per key, rechecks the approval and runs the approved action. Completion needs a URL or external reference.
- `GET/POST /api/growth-decisions` and the "Opportunity Inbox" panel under the business view.

### Phase E as built (29 October 2026)

- Migration `0080_clusters_briefs`: cluster sets and decision briefs, both kept (never overwritten).
- `lib/keyword-clusters.ts` (`clusters-v1`): deterministic grouping of the market's archived phrases.
  - Lithuanian letters are folded, stop words dropped, and words cut to five letters. City names are matched on their first four letters, so "Kėdainiai", "Kėdainiuose" and "Kaune" are removed as places.
  - Groups sharing at least half their head words and the same intent are merged.
  - Each cluster states why its phrases belong together. It is flagged when intents are mixed, when it is very broad, when demand is unknown, or when it names only the place.
  - Operator edits (move, rename, merge, exclude) need a reason and create a new set derived from the previous one.
- `lib/decision-briefs.ts`: a structured brief per action type (page, listing, content, design, outreach). It carries:
  - the primary and secondary phrases, intent and language;
  - the structure guidance;
  - evidence (archive observations with dates) and competitors seen;
  - assumptions and claims to verify (prices, hours, area, availability, and any superlative or "free" claim);
  - limitations.
- **Brief versions.** Generating or editing a brief creates a new decision version carrying the brief version, so approval covers one exact brief and a brief made during review sends the decision back. The previous score is carried to the new version as a new row naming its source.
- **QA** checks evidence, freshness, risk, the offer conflict, focus, duplicates against open decisions and claims. It reports pass, needs revision or blocked, and never approves.
- **Handoff.** `GET /api/growth-decisions?handoff=…` gives markdown for implementation, only for an approved version with its brief.
- `/api/keyword-clusters` and the clusters, brief, what-if and handoff parts of the Opportunity Inbox.

### Phase F as built (29 October 2026)

- Migration `0081_outcomes_calibration`: `decision_outcomes` (append-only) and `scoring_versions` (workspace versions: proposed, active, retired or rejected).
- `lib/decision-outcomes.ts`:
  - **Measurement window.** `startMeasurement` moves a completed decision to measuring with a baseline period before the finished execution and an equally long period after it, after a wait (default 56 days each, 14 days wait). A decision moved to measuring by a plain transition gets the default window.
  - **Outcome.** `recordOutcome` reads only stored data: Search Console measurements already synced (whole-site totals and the top queries kept with each sync) and archived result pages for the decision's phrases. It calls no provider. The verdict (improved, no change, worse, insufficient data, too early) comes from phrase clicks first, then phrase position, then the archived position, then whole-site clicks, and states its basis. Every outcome says it is observed, not attributed, and keeps the score and scoring version it was predicted with.
  - **Calibration report** per scoring version: improvement rate overall, by score band (70+, 40–69, below 40), action type, confidence, category and city, and per component (average value among improved vs not improved). Groups below 5 conclusive outcomes are shown as not enough.
  - **Scoring versions.** A proposal is either suggested from the report (each weight moves at most 5 points, total 100; refused below 5 outcomes) or given explicitly, always with a note. It does nothing until approved with a reason by someone with the approve permission. The previous workspace version is then retired, and the built-in version stays for other workspaces. New scores use the active version. Earlier scores keep their version, weights and inputs.
- `/api/decision-outcomes` and the outcome and calibration parts of the Opportunity Inbox.
- **Not done:** Search Console only keeps the top 10 queries per sync in the measurement metadata, so phrases outside them are not counted (the outcome says so). Business results the client gives (orders, calls) are not part of the outcome yet. Outcomes are not yet fed to the cross-workspace `outcome_learning_records`.

### Phase G as built (29 October 2026)

- **Link-gap prospects** (`lib/link-prospects.ts`, migration `0082_link_prospects_outreach`, `/api/link-prospects`).
  - Read from the latest archived backlink intersection for the business's domain (capability `link-gap`). Nothing is fetched.
  - Each prospect states why it is there: which compared competitors it links to, how many links, provider rank and the scan date.
  - Flags: large platforms, low provider rank, only one competitor, foreign country domain.
  - Skipped: the business itself, the compared competitors, and domains already linking to the business (latest archived referring domains).
  - The operator shortlists or rejects (rejecting needs a reason). Reading the archive again refreshes only undecided prospects.
- **Outreach** reuses the existing authority pipeline instead of a second one. A shortlisted prospect is handed over as an unqualified authority target, with its reason as the evidence note. Qualification, the outreach draft, approval and the manual "sent" record happen there. Growth OS sends nothing.
- **Google Places** was connected in phase C (default discovery source, archived answers).
- **Marketplace listings.**
  - The Scrapling service has a new `POST /v1/marketplace/listing` (`scrapling-service/marketplace.py`). It reads one public listing page and extracts only what the page publishes as structured data. It is off until a host is listed in `SCRAPLING_MARKETPLACE_HOSTS`, and it honours robots.txt.
  - The answer is posted to `/api/marketplace-observations`. It is stored as a market observation (provider `scrapling`, cost 0, one per URL per day), so repeated captures show change over time.
- **Not done:**
  - The Scout extension does not yet call the listing endpoint itself; the operator pastes the service answer.
  - No platform's terms have been checked here. The owner allow-lists a host after checking.
  - Ordering platforms that render without structured data return only the page title.

## 7. Decisions (answered by the owner, 29 October 2026)

| # | Decision |
|---|---|
| G1 | Market observations are reused across the whole workspace. Private client data (Search Console, Business Profile, the client's own figures) never crosses businesses. Other workspaces learn only through the existing anonymized outcome thresholds. |
| G2 | Full raw provider responses are kept, compressed, in the existing R2 bucket, next to the normalized rows. |
| G3 | Build order: archive first (A → B → C → D → E → F → G). |
| G4 | Google Places API is the default source for local business facts, with search links still selectable. Once the archive holds fresh enough data for an area, Places becomes *recommended*, not required: the archive is checked first, and a Places call is offered only when it adds something. |
| G5 | GitHub Actions is not available (no billing; D9). Each phase is verified with the local routine. |

## 8. Handover (29 October 2026)

All seven phases are built and tested on recorded answers. Before relying on them with the first client:

1. **Live provider check.** Run one DataForSEO SERP, one Labs keyword request and one backlink intersection with a budget cap, and confirm that the archive stores them and a repeat reuses them. Do the same for Google Places once a key is set. Nothing here has made a live call.
2. **Search Console.** Connect the client's property and run the sync at least once before a decision is completed, so that outcomes have a baseline.
3. **Marketplaces.** Read each platform's terms before adding its host to `SCRAPLING_MARKETPLACE_HOSTS`.
4. **Scoring.** `growth-score-v1` weights are a starting proposal. Propose a new version only after at least 5 conclusive outcomes, and approve it with a reason.
5. **Open the panels.** Open the Opportunity Inbox, Calibration, Link prospects and Marketplace listings once in a browser. They have not been opened in one here.

Known gaps:

- Outcomes compare only the top 10 Search Console queries kept per sync.
- Business results the client gives (orders, calls) are not part of outcomes.
- Outcomes are not fed to the cross-workspace learning records.
- The Scout extension does not call the listing endpoint itself.


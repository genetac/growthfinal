# Growth OS unified workflow audit — 20 October 2026

> Subsequent implementation: see [Standalone implementation](GROWTH-OS-STANDALONE-IMPLEMENTATION-2026-10-20.md). The missing native acquisition adapter described below has now been implemented; live source configuration/certification remains pending.

## Outcome and scope

This is a source and automated integration audit of the available Growth OS workspace checkout, with repairs to Settings and the discovery-to-dossier reading path. It is not a declaration that every product feature or external provider is production-certified. The private hosted workspace and the Windows workspace use separate databases. No real business discovery, paid research, publishing to client websites, or external outreach was performed for this audit.

Preserve the present visual design. Growth OS is the main platform. Scout remains an optional collection adapter and commercial extension; its packaging and legacy UI are deferred.

## Canonical route through the product

1. Start `/app?view=scan`. Business name, location and category are query hints, not business facts.
2. Capture source observations in `research_candidates`; retain source URLs and timestamps. Public website discovery and manual observations are available. Hosted standalone Maps discovery is not yet implemented.
3. Explicitly confirm or reject the observed identity. Confirmation binds a business and revision and atomically queues its research job. Opening a source, editing an observation, or reading a dossier never confirms identity.
4. The durable job collects public evidence with a lease and deterministic scan ID. The scheduler and the connected research UI can resume it. Identity changes invalidate previous jobs. A missing website or unavailable provider yields partial research, not fabricated results.
5. Canonical Claims and the resolver/Digital Twin remain the evidence authority. The Strategy Compiler supplies governed action authority. AI artifacts remain analysis/drafts with freshness checks.
6. Open `/app?view=analysis&businessId=<id>`. The unified dossier is the shared reading surface. The same component is shown above the advanced implementation controls.
7. Continue implementation in `/app/advanced?view=dossier&businessId=<id>`. External changes retain existing approval, execution and verification gates. Plan readiness, successful execution, verification and business outcomes are separate states.

## Repairs made

- Added `/settings`, independent of business selection. Workspace branding uses the existing authenticated PATCH API; controls respect `canManageTeam`. AI Router and per-business connections remain the existing configuration mechanisms.
- Fixed the main and research navigation to open Settings directly. The previous Internal controls link opened the advanced app's default view.
- Added one `GET /api/unified-dossier?businessId=...` read model, with workspace and business-scope permission checks. It reuses the existing canonical engine, dossier projection, blueprint compiler and versioned artifact store. It creates no second evidence ledger.
- Replaced the abbreviated commercial analysis view with the unified dossier. The main dossier no longer depends on first loading the abbreviated business-intelligence projection.
- Removed the main lead card's alternate “Complete research” action. The shared confirmation/job flow remains the main research path; advanced tools are explicit controls.
- Added business-filtered research history. A business's accepted request is no longer lost when more than 50 newer requests exist.
- Included identity, public contacts, registry, research jobs/events, source readiness, missing evidence, keywords, competitor observations, website findings/pages, authority opportunities, content recommendations, action plan, saved analyses, evidence provenance/conflicts and execution/verification/outcomes.
- Retained complete saved analysis output, not only artifact counts. The latest 100 saved artifacts are displayed with status, model/provider, validation and current/stale labels. This is a bounded reading view, not an unlimited artifact archive.
- A compiler run referencing claims that are no longer usable cannot supply the unified blueprint's current action authority. This reference check does not certify that a strategy is otherwise complete.
- Classified ordering/directory/social links remain observed links. They are not promoted to an official website for the unified dossier.
- Added request cancellation on dossier changes and 20-second request timeouts for the dossier and Settings loading path. Errors remain visible with retry/refresh controls.
- Earlier deployment repair moved shared research CSS to the root layout and added RSC asset-closure validation. A successful HTML response alone is insufficient to certify hydration.

## Layer assessment

| Layer | Evidence / current behavior | Remaining gate |
| --- | --- | --- |
| Navigation and settings | Direct route; existing authenticated settings API; available before first business | Browser click-through on Windows remains to be observed |
| Discovery | Shared request/candidate persistence and explicit source anchors | Hosted Maps acquisition adapter; Google consent and source availability |
| Identity | Atomic confirmation plus durable queue; rejected/stale selections cannot start research | Live browser identity journey with a real source |
| Public research | Idempotent scan, worker lease, scheduler entry, job revision guard | Live public-source checks; source failures remain partial |
| Evidence | Existing resolver, selected claims, source provenance, conflicts and timestamps | Resolve real conflicts; source freshness remains domain-specific |
| Strategy/actions | Existing compiler run and current referenced claims feed unified blueprint | Recompile after relevant evidence changes; execution still separately governed |
| Keywords | Recorded observations and provider dataset; unknown volume/ranks remain unknown | Connect and execute the relevant provider/first-party research, then inspect saved results |
| Competitors | Persisted canonical competitor observations | Radius/category-based collection and comparable ratings; not an exact-rating lookup |
| Backlinks/authority | Existing captured datasets and authority targets | Measured link data and publisher qualification; no inferred backlink totals |
| System/AI plans | Existing saved artifact outputs with evidence/strategy freshness | Configured model route, generation, validation and current evidence |
| Unified dossier | One shared reading component and one server-resolved endpoint | No claim of full completion when sections are empty or blocked |
| Advanced controls | Same unified reading component above collapsed legacy implementation panels | Existing older tool panels still have compatibility projections; further consolidation required |
| Client share/PDF | Existing canonical client-delivery projections remain in place | They have not been migrated to this new full internal reading contract or browser-certified here |
| Billing/tenancy | Existing entitlement and access mechanisms unchanged; negative API access tests pass | Production subscription/token metering audit remains separate work |
| Deployment | Root asset repair and client-reference artifact validation | Browser interaction and real-provider certification remain pending |
| Scout | Canonical source/runtime retained; packaging failures visible in baseline | Hosted external connection origin, extension lifecycle, packaging and UX deferred |

## What still prevents an automatic complete dossier

P0: Implement a hosted business/Maps acquisition adapter with real source IDs, provenance, consent/action-required status, bounded results and the same confirmation gate. Scout currently permits localhost external connections; installing it does not connect the hosted workspace automatically.

P0: Add a persisted orchestration graph after the public scan: source capabilities and budgets → keyword/competitor/authority provider collection → canonical claim ingestion → strategy compilation → optional AI system plans → artifact validation → dossier readiness. Existing public research does not run every one of these stages. Each stage needs idempotency, retries, cancellation, explicit partial states and budget/credential checks. Do not label the public scan as the entire system finishing.

P1: Introduce one explicit readiness contract covering identity, public audit, local market, keyword metrics, authority data, integrations, strategy, AI artifacts and final review. The existing blueprint completion matrix is planning readiness, not an execution receipt or a universal product completion certificate.

P1: Finish migrating the older advanced panels and client share/PDF readers to the same server dossier contract. The internal unified view is repaired; not every older read model has been retired.

P1: Certify three live journeys: website-only, Maps business with official website, Maps business with ordering link/no official website. Verify accept/reject, queued/partial/failed/retry states and final dossier data against server records. Browser automation was not run here; the required supported browser-control capability was unavailable.

P1: Restore missing historical fixtures, release artifacts, documentation and test harness inputs, and replace obsolete text/implementation assertions with behavior checks. Do not remove failed tests merely to obtain a green count.

P2: Full billing, team scope, subscription/token cost, queue concurrency, deployment migration history and client delivery certification; Scout UX and packaging after the main platform flow is stable.

## Validation

- New dossier integration tests exercise the actual route and D1 shim: read-only dossier behavior, accepted job linkage, ordering link exclusion, empty keyword metrics, complete persisted plan output, stale artifact warnings, history beyond 50 requests, removed-claim compiler binding, cross-workspace denial and strict-auth denial.
- Focused workflow/API suite: 23 passed, zero failed.
- TypeScript validation is required before publication. Build validates the Worker, hosting manifest, runtime checksums and every RSC-referenced browser asset.
- Broad available-checkout suite and unchanged source baseline were run independently. See `GROWTH-OS-AUDIT-TEST-INVENTORY-2026-10-20.json` for exact commands, totals and failed test names. Baseline failures are not accepted as evidence of production readiness.
- No historical fixture output or synthetic test record is represented as real Alma Chaab research. Hosted business records were not changed for these tests.

## VS Code handoff

The companion workspace source archive contains this current application source, the retained design and this report. Extract to a separate folder or review/merge changes into the existing working copy. Keep existing local credentials and D1 data; neither is included. This checkout does not contain every historical release archive/fixture from the original repository. No new GitHub commit or PR was published in this task.

Use the existing local launcher (`node scripts/start-local.mjs`) from the project root. Its selected port is authoritative. A server and connected, permitted source adapter/provider are separate prerequisites; an HTTP 200 from the app does not certify Maps acquisition.

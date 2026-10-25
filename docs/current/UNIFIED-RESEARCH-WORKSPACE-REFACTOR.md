# Shared research workspace — implementation and verification

Source baseline: `main` at `3329fb383e0c1e36fdacc0d41ff65b422e2094ed`.

This change consolidates the discovery and confirmation interfaces. It is a foundation for the requested product redesign, not a claim of production readiness or complete live research coverage.

## Implemented

- `/app?view=scan`, the internal guided scan, and `/research` render the same `ResearchWorkspace` component and use `/api/research-requests`.
- Removed the separate commercial market/website capture implementations and the old internal guided scan implementation. Internal navigation has one set of names; the Simple/Expert presentation toggle is removed. Internal dossier, delivery, provider and agency functions remain available.
- Candidate cards expose explicit confirm/reject actions immediately after discovery. The direct confirmation action selects that persisted candidate, then submits its current revision to the existing server confirmation transaction. Viewing, selecting, editing and capturing never confirm identity.
- Existing confirmation/job transactions, leases, retry and invalidation safeguards remain the authority. Candidate delivery retries transient persistence failures using the same request/revision and does not suppress failed items. Late acknowledgements from cancelled discovery are ignored.
- Research has a four-step progress display, responsive forms/cards, collapsed activity details, visible source failures, and periodic persisted-state refresh so another interface's changes appear. In-flight reads from a previously selected request cannot replace the current request.
- A shared link classifier distinguishes ordering/delivery, booking, social, directory/registry, Maps, and unverified website candidates. Wolt/Bolt Food are ordering functions. Observation URLs survive in candidate evidence; known platform domains are excluded from the business website audit field and from legacy scan targets.
- Unknown official website does not prevent confirmation. Missing measurements remain partial/unmeasured. Candidate sites are not labelled ownership-verified automatically.
- The readiness bridge-ID check follows the shared research component. Controlled browser scenarios are updated for the consolidated entry points, including retry, separate branches, direct confirmation, rejection, empty/blocked acquisition and cancellation.

## Verification

- Baseline TypeScript: passed before changes.
- Focused behavioural/API regression: **36 passed, 0 failed**. The tests apply the actual SQL migrations to an isolated SQLite-backed D1 shim and execute real service modules with controlled source responses.
- New coverage verifies platform URL roles, invalid URLs, domain lookalikes, unverified site candidates, source retention, exclusion of a legacy Wolt URL from audit execution, explicit confirmation and no paid/external calls for that case.
- TypeScript and targeted ESLint: passed, with no lint findings. Babel emits its existing large-file formatting notice for the internal workspace.
- Verified production build: passed, including runtime checksum and Worker/hosting-manifest validation.
- Local HTTP probe: `/research` returned **200** with the research heading and progress steps. This is server rendering evidence, not browser interaction certification.
- Playwright discovers **19 tests across 3 files**. Browser execution was attempted and blocked at launch: the matching Chromium binary is missing. Installation returned HTML instead of the Chromium ZIP, causing archive extraction failure. No current browser-pass claim or screenshots are made.
- The full historical regression suite was not run. Previous Windows test totals are not inherited as certification of this branch.
- No live Alma Chaab discovery, candidate confirmation, paid enrichment, production migration or client deployment occurred here.

## Required local verification

Use the existing matching Playwright/Chromium installation on Windows. Start the checked-out branch's server on an unused port, keep it running, and set `GROWTH_OS_TEST_URL` to that origin in regular PowerShell. Run `npm.cmd run test:browser`. The suite includes the refreshed scan journeys and standalone research workflow checks; investigate failures rather than accepting an old test count.

Then run the existing headed consent/discovery flow outside the network-restricted agent process. Make Google's consent choice manually if prompted. Inspect the real Alma Chaab candidate, its location and classified links, and stop for explicit identity confirmation before research.

## Remaining product work

1. Browser visual and interaction verification of these changes, including mobile layout and download/new-tab behaviour. Download implementation was preserved; it was not newly browser-certified here.
2. Maps discovery without Scout: implement a configured server/provider or separately hosted browser adapter behind the same request API. The current Maps acquisition path still uses Scout; website observation, confirmation, saved jobs and dossiers work independently.
3. Finish the compact Scout surface around the shared server workflow and verify its native controls. This change consolidates the hosted surface Scout opens; it does not certify every legacy extension-local research action.
4. Implement the geographic competitor dataset requested by the owner: confirmed category/location, configurable 10–20 km scope, ratings plus review counts, source timestamps, separate branches, one reusable run dataset, and honest search coverage limits. Rating bands belong after geographic discovery, not in the identity query. No exhaustive market dataset is claimed by this change.
5. Expand durable research into visible per-stage work and supported provider execution for registry, competitors, keywords, backlinks and integrations. Provider setup, cost approval, consent and source restrictions must appear as specific blockers. The existing public-only job remains partial where evidence is unavailable.
6. Complete SaaS tenancy/billing and operational readiness checks before customer launch. The local owner workflow and existing billing code do not by themselves certify a production subscription product.

# Standalone Growth OS implementation — 20 October 2026

## Delivered behavior

Growth OS's primary business and market discovery no longer calls Chrome extension messaging. Its web app sends `discover` to the server using the saved research request and revision. The server chooses an explicitly configured standalone source, saves observed candidates, and returns persisted state. Accept/reject, revision changes, research leases, the canonical resolver and the unified dossier remain shared with optional Scout imports.

The local launcher starts an authenticated Node/Playwright Maps collector alongside the local web app. The collector uses a separate browser profile and does not load Scout. Existing Chrome is a fallback if the pinned Chromium binary is missing. Consent and CAPTCHA are user actions in that collector window. Unreadable markup, source/network failure and missing browsers return an explicit blocked/action-required/failed result; an empty DOM is never a certified empty search.

The hosted app also has a native Google Places Text Search adapter. It requires server configuration and explicit opt-in because calls are billable. One bounded call is made per explicit discovery attempt, with no pagination or automatic provider failover. The alternative is the same browser collector hosted on an HTTPS browser-capable service. The Cloudflare app cannot execute the local Node/Chromium process itself.

Neither hosted source is configured automatically: no key or external collector account was supplied. The hosted version reports this configuration gap instead of saying Scout is required or fabricating candidates.

## Canonical sequence

1. Save business/category plus location hints as a stable request.
2. Claim a persisted discovery lease for that request revision. Concurrent clicks converge on one source attempt. Completed discovery is reused. Failed discovery requires explicit retry.
3. Capture named, source-anchored candidates; retain provider, observation time and unverified website link. Query location is never substituted for observed location.
4. Operator confirms one exact identity. Capturing or editing a result creates no research job.
5. The accepted job uses that request's immutable observed Maps profile, not a second unrelated name search. Maps fields are included in the guarded atomic scan/evidence commit. Website-only scans still work independently.
6. Maps-only evidence produces a partial scan rather than being discarded for lack of an official website. An observed rating is not converted into a local SEO score.
7. Deterministic strategy compilation is attempted from committed canonical evidence. Its run ID or an explicit action-required planning error is retained on the job. No paid model or precision provider is invoked automatically.
8. Unified dossier reads retain name, address, public phone, rating, review count, source provenance, research status, evidence, deterministic plan and any separately saved analyses. Wolt/ordering/directory links are classified functions and are not official website ownership proof.

The mobile entry now uses the same responsive business/research/dossier workspace. The old Scout-centric mobile component is retained as inactive source for later product work, not the primary mobile workflow.

## Source and runtime contracts

| Capability | Independent Growth OS path | Verification |
| --- | --- | --- |
| Business and market discovery | `lib/standalone-discovery.ts`; local browser or configured Places source | Controlled provider/protocol and D1 integration tests |
| Browser acquisition | `collector/server.mjs`, `collector/maps-browser.mjs` | Auth, serialization, bounds and extractor fixture tests; no live Maps certification |
| Launch lifecycle | `scripts/start-local.mjs` starts app plus collector and passes an ephemeral token | Source review and syntax/type/build checks; Windows launcher not executed here |
| Source readiness | `/api/discovery/status`, Settings | Exposes configuration only; never returns credentials |
| Capture / identity / job authority | Existing research request API and durable queue | Concurrent discovery/confirmation, cancellation, cross-workspace and retry tests |
| Public website audit | Existing server collector, extension-independent | Controlled website/network integration checks |
| Maps evidence | Existing scan atomic commit plus canonical acquisition claims | Observed rating/phone retained; ordering links excluded from owned website |
| Deterministic plan | Existing Strategy Compiler, after scan commit | Run ID visible in controlled end-to-end test |
| Keywords / backlinks / licensed registry / AI plans | Existing native server provider APIs and analysis tools | Credentials/permission/budget and real execution still needed; missing layers remain partial |
| Unified dossier | Existing shared server-resolved dossier | Controlled persisted read/freshness/access tests |

## Local Windows instructions

Review or extract the current source into a separate folder; retain your existing `.env.local` and D1 data when merging. From the project root:

```powershell
npm.cmd ci
node .\scripts\start-local.mjs
```

Use the printed app URL. The launcher chooses a free app port and free loopback collector port. Keep the launcher open. On first Maps discovery, a separate collector browser appears. If the app reports that no browser is installed, run once:

```powershell
npx.cmd playwright install chromium
```

Complete Google consent in the collector window, then use the saved request's explicit discovery retry. Installing Scout is not required. A regular browser tab opened separately does not share the collector's cookies or observations.

## Hosted configuration

Option A: deploy the supplied `collector/Dockerfile` on a browser-capable HTTPS service. Set a strong matching `GROWTH_OS_COLLECTOR_TOKEN` on both services and `GROWTH_OS_COLLECTOR_URL` on Growth OS. Local loopback HTTP is only allowed when `GROWTH_OS_LOCAL=true`; hosted configuration requires HTTPS.

Option B: configure `GOOGLE_PLACES_API_KEY` and set `GROWTH_OS_PLACES_ENABLED=true` on the Growth OS server. Configure provider quotas, billing/key restrictions and applicable data/attribution requirements before customer rollout. Credentials are not embedded in browser JavaScript.

See `collector/README.md` for the service protocol and container instructions.

## Verification and remaining work

- TypeScript and verified production build are required before publication.
- Focused suite: 47 tests pass, including the additive migration chain/upgrade checks and the new standalone acquisition tests.
- Additive migration `0069_standalone_discovery.sql` adds only the discovery lease table. All previous migration SQL files are preserved. There are 68 migration SQL files; the upgrade census increases by one table. Tests were updated to assert that intentional change, not to suppress migration execution.
- Available broad suite: 579 tests, 528 passed, 51 failed. Failed test names match the prior audit inventory; no new failing names. Missing historical files, old UI assertions, release packaging inputs and the existing permission assertions remain unresolved.
- Controlled fixture results do not establish live Alma Chaab discovery. No production businesses or paid-provider data were created during these tests.
- Live Maps DOM behavior, Windows process lifecycle, source consent and a real candidate-to-dossier journey still require execution on a browser-capable, permitted runtime. Browser UI automation was unavailable here, so no browser installation or live browser certification was performed.
- No claim of complete feature parity or autonomous full paid research is made. Radius-based competitor collection, full keywords/backlink index data, licensed registry enrichment, AI synthesis and governed execution retain their existing prerequisites and separate validation needs.

This document supersedes the earlier audit's statement that the standalone acquisition adapter had not been implemented. It does not supersede that audit's remaining production-certification and broader orchestration requirements.

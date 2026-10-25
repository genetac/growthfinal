# Growth OS / Scout - current implementation and live summary

Updated: 2026-10-19. This repository-root file is the single current location for workflow instructions, results, and blockers. Earlier counts in repair notes are historical. No new live Alma discovery or paid enrichment was executed by the agent.

## Outcome and architecture

Growth OS remains the full platform and internal control centre. Scout is its commercial browser interface/collection adapter, using the same backend, business records, confirmation rules and research jobs. The new canonical workspace is http://127.0.0.1:4174/research. Core capture, selection, confirmation, research orchestration, progress, activity, dossiers and reports work without Scout. Maps collection specifically needs the browser adapter; its absence does not block the rest of the platform.

The implemented workflow is:

Query -> discovery -> captured candidate -> selection -> explicit identity confirmation -> durable research job -> evidence collection -> deterministic analysis -> dossier and action plan.

Discovery, selection, confirmation and execution are separate persisted states. The UI distinguishes not started, discovering, user action/consent required, source failure, completed with no matches, candidates awaiting confirmation, confirmed, queued/running research, partial completion, completion and failure. An empty array or HTTP 200 does not establish successful discovery.

## What changed and why

- Added `/research` and the shared authenticated `/api/research-requests` API. A request stores its query, immutable offered source observations, selection, confirmed identity revision, actor/time, jobs and structured activity events. The request ID is the visible correlation identifier. Scoped members cannot read workspace-wide research requests; their assigned existing dossiers remain available.
- Explicit confirmation atomically binds the candidate/location, records the authenticated confirmer and time, meters applicable business usage, and creates one deterministic job. Double-clicks, lost responses and interrupted transactions converge. Editing, selecting, rejecting, refreshing and another Discover/Scan click do not confirm or start research.
- Confirmation is allowed without an official website. Website candidates are classified as website, social or directory links with their own observed/suggested and unverified state. Unknown identity fields remain unknown; city/country search hints are not observations.
- Changing identity invalidates or cancels its previous work. Worker leases recover an interrupted job. A database constraint inside the evidence transaction rejects cancelled/stale worker writes, rather than merely hiding their results. Retrying a failed source uses the existing job. Existing Scan actions now use the confirmed persisted job instead of creating an independent research run.
- Research from this workflow is public collection only. Paid models/providers are disabled in this path; missing browser/provider evidence remains missing and produces an explicitly partial dossier. Existing server permissions, customer entitlements, usage accounting and owner exemptions are retained. No subscription/top-up feature was added.
- The existing Worker scheduled handler can pick up queued/expired jobs independently of an open page. Browser-triggered execution uses that same service. Production cron/deployment behavior has not been live-certified here.
- Scout captures/selects observations through the shared API and opens the same identity review workspace. Local Scout approval flags cannot authorize server research/imports. Existing historical observations remain readable. A second web interface/reload restores the same selection and job.
- Repaired Maps readiness/error handling: consent, network failure, verification requirements, actual interface readiness and an explicitly empty source result are distinct. Repaired observed review-count parsing: adjacent ratings no longer become part of review counts. Source IDs, URLs and observation timestamps survive capture and retries.
- Download, report, installation and external links preserve the current workspace. Removed the Lead Desk close-page behavior. Report preparation exposes a real file only after successful generation, with actionable errors on failure. JSON and HTML reports and both release ZIPs were actually delivered in browser checks. Async checkout/authorization paths reserve another tab and provide a fallback link. No checkout, authorization, outreach or sending was actually executed.
- Recovered missing public installation downloads by generating real Scout and full-platform ZIPs. The unified archive excludes browser profiles, credentials, local verification artifacts and this operator summary. Runtime checksum, source-provenance and archive validation remain enforced.
- Added only the additive `0068_research_requests.sql` migration. Earlier D1 migration repairs and upgrade behavior were preserved. No production migration or production data write was performed.

## How to use the shared product workflow

1. Open http://127.0.0.1:4174/research. Use Single business, Market / Google Maps or Website-only audit.
2. Discover candidates through the available adapter. Website-only discovery observes one public page for identity review; this does not approve identity or launch deeper research. When Maps is unavailable, existing records, manual source capture, confirmation, progress and dossiers remain usable.
3. Select a captured candidate. Review the observed name, address/city, category, public business phone, Maps/source anchor and classified website links. Unknown fields are labelled unknown. Editing is a separate action and resets selection.
4. Click **Confirm this business** or **Reject / choose another**. Rejecting creates no job. Confirmation shows the accepted job ID and authenticated actor/time. A missing website is not an identity-approval blocker.
5. Follow the persisted job stages and activity timeline. Refreshing/reconnecting restores the same state. A failed source can retry the same job; changing identity cancels/supersedes previous work. Partial evidence is shown as partial, not a completed comprehensive research claim.
6. Open the dossier/action plan or prepare/download the report in a separate destination. The original workspace stays open. A failed generation shows an actionable error and does not expose a stale download.
7. For Alma Chaab specifically, stop before confirmation until the actual candidate is reviewed. No deeper live research or paid enrichment is authorized before that confirmation.

## Actual verification results

All rows below describe executed local commands, not inferred historical results. Node v24.22.0; Playwright 1.64.1; bundled Chromium 156.0.8078.4 (build 1248); Scout manifest 9.67.1.0. Browser launch uses `chromium.launchPersistentContext`, `channel: "chromium"`, a dedicated disposable test profile and the absolute repository extension path. Everyday Chrome profiles are not used.

| Check | Current result | Classification / limit |
| --- | --- | --- |
| Main browser suite | **19/19 passed**, exit 0 | Existing 14 plus five shared-workflow checks; controlled sources and isolated D1 |
| Actual package delivery browser check | **1/1 passed**, exit 0 | Delivered real ZIP bytes, matched SHA-256 to the generated files, original workspace alive, zero research scans |
| Consent and bounded acquisition driver | **5/5 selected checks passed**, exit 0 | Explicit consent, manual-choice callback, original URL resume, actual Maps controls, network denial, real Scout acquisition against controlled HTML; stops before approval/jobs/scans |
| Consent state unit checks | **7/7 passed**, exit 0 | HTTP 200 alone rejected; consent and network denial distinguished; cancellation does not navigate/start discovery |
| Browser readiness | **8/8 stages passed**, exit 0 | Package, matching binary, control, extension loading, worker, extension pages, app origin and real readiness handshake |
| Focused discovery, identity, workflow and actual API regressions | **43/43 passed**, exit 0 | Atomic rollback/retry, branch races, deduplication, explicit confirmation, authenticated actor/permissions, edits, cancellation, leases, stale-write rejection, source retry |
| Broader existing platform checks | **32/32 suites passed**, exit 0 | Includes evidence/research, full platform bridge, security, outcomes and commercial UI; controlled/unit/simulation tests |
| Full TypeScript | **Passed**, exit 0 | `tsc --noEmit` |
| Lint of changed application/service/browser/harness files | **Passed**, exit 0, zero errors/warnings | ESLint emitted only its informational large-file code-generator note |
| Scout standalone/source sync | **4/4 passed**, exit 0 | Complete file set, byte-identical derived runtime and pinned provenance |
| Runtime checksums | **Passed**, exit 0 | One canonical Scout root |
| Real Wrangler local D1 rehearsal | **67/67 migrations applied**, exit 0 | Throwaway local D1 only, last migration 0068; no remote database |
| Combined D1 regression set | **25 passed, 2 fixture-blocked**, overall exit 1 | Includes passing migration chain and **5/5 upgrade checks**; the two failures are ENOENT for authentic historical fixtures listed below |

The three journeys are **browser-certified against controlled sources**: market/Maps discovery, single-business lookup/identity selection, and website-only collection following explicit confirmation. No-Scout confirmation/progress/dossier and Scout-to-shared-workspace reconnection also pass. This is not live Google/provider certification.

The selected consent run executed five tests from the six-test consent configuration. The separate native-cookie-across-browser-restarts check was not rerun or labelled passing. Its earlier agent-environment failure remains unresolved; see blockers. No test was marked skipped or made green by accepting an arbitrary body, extending timeouts, mocking readiness, or fabricating historical fixtures.

The broader platform scripts print labels such as "Alma", "network calls" and "live AI certification" for their controlled fixtures/runners. Those outputs are not actual live Alma acquisition or paid provider verification.

Earlier failing attempts are retained with screenshots, rendered DOM, page URLs, runtime events and traces where available. Repairs included hydration-safe form submission, transactional batch execution, actual report-download delivery, Scout restore-state rendering and specific source-error readiness classification. An additional browser startup timeout occurred during concurrent heavy checks; the complete serial rerun passed all 19 checks without timeout increases. The old commercial source-contract assertion expecting discovery-time extension import was replaced by capture-only/shared-confirmation assertions, rather than restoring an approval bypass.

## Alma Chaab live discovery: NOT EXECUTED in this implementation run

There are **no new actual live candidates awaiting confirmation**. Synthetic candidates from regression tests are not findings and are not offered for approval.

Known network evidence is separate from discovery evidence:

- The agent execution environment previously returned `ERR_NETWORK_ACCESS_DENIED`.
- The user's regular-PowerShell comparison succeeded with and without Scout, then Maps redirected to `consent.google.com`; `mapsLoaded=false`. Evidence supplied: `artifacts/verification/2026-10-19T09-48-09-201Z-network-regular-powershell`.
- That demonstrates an external agent-network restriction plus a Google consent requirement. Neither state proves Maps acquisition succeeded. No Windows security setting was changed and no dependency reinstall was attempted.

## One exact regular-PowerShell command for bounded live discovery

Run this in an ordinary interactive Windows PowerShell terminal, outside the agent process, while the development server remains running:

```powershell
$env:GROWTH_OS_TEST_URL='http://127.0.0.1:4174'; node 'C:\Users\multi billionaire\Desktop\GROWTHOSS\scripts\discover-alma-local.mjs'
```

The script opens bundled Chromium in headed mode with Scout, using only `.growth-os-browser-profile/local-discovery`. It prevents concurrent use of that profile. It never selects a Google consent preference. If Google requests consent, make your choice in the open browser and press Enter in PowerShell. The script then returns to the exact original Maps URL and verifies actual Maps interface controls before discovery. HTTP 200 or the URL alone is insufficient. The same dedicated profile is retained for subsequent runs.

Once Maps is ready, it uses the actual Growth OS `/research` page and Scout acquisition to search **Alma Chaab, Lithuania, city hint Kėdainiai**. Source results are not seeded or replaced by ordinary web search. Captured observations are persisted through the actual service in an isolated empty diagnostic workspace. Confirmation/research API writes are blocked. The script prints and appends the actual observed candidates, unknown fields, source identifiers/URLs, observation times, errors and state directly to **this Summarylive.md**. No other file needs to be opened to review findings.

The browser remains open for inspection until you press Enter to close it. Closing also closes the isolated diagnostic backend; observation artifacts remain. This is an ephemeral diagnostic database, not production or the owner's persistent workspace. Do not interpret its saved artifact IDs as records already imported into production. Review actual findings and explicitly confirm identity before any subsequent research or deliberate transfer into the main workspace.

This command is the narrow manual action required because live execution must occur outside the restricted agent environment. No installation or global security change is required.

## Remaining blocked / unverified checks

1. **Live Alma acquisition and identity confirmation:** requires the regular-PowerShell command and the operator's Google consent choice. No live candidates, approved identity, deeper research or paid enrichment have been claimed.
2. **Native consent-cookie persistence across browser restarts:** earlier agent execution recorded Chromium Windows encryption errors and did not retain the controlled cookie. The script reuses its dedicated profile, but persistence in ordinary PowerShell remains unverified. If consent is requested again, make the choice manually; do not weaken Windows security/encryption settings.
3. **Two historical D1 bootstrap compatibility checks:** authentic originals are missing at `../evidence/F-03/fixtures/bootstrap-statements-snapshot.json` and `../evidence/F-03/fixtures/bootstrap-fresh-schema-census.json`. Recover the original historical artifacts if available. They were not regenerated from current code or fabricated. The combined D1 command therefore exits 1 despite the current chain and upgrade passes.
4. **Production migration-history and deployment/cron certification:** not executed; no production credentials/data were used or modified. Local results do not establish production history equivalence.
5. **Alternative Maps provider:** no separately configured execution/provider alternative was introduced. The UI reports this adapter-specific limitation while preserving other platform functions.

## Commands and evidence receipts

Detailed receipts are optional diagnostics; this file contains the actionable outcome. Current run directory:

`artifacts/verification/2026-10-19T17-29-11-178Z-canonical-workflow`

The directory preserves `.before` source backups and failed attempts as well as final receipts. Every `workflow-*.json` receipt records the exact Node executable, command arguments, working directory, Node version, timestamps and exit code; matching `.log` files contain results. Browser failures automatically retain page URLs, HTML, screenshots, runtime/worker events and traces with controlled data where possible.

Key commands actually executed:

```text
node node_modules/@playwright/test/cli.js test --config=tests/browser/playwright.config.js --max-failures=1
node node_modules/@playwright/test/cli.js test --config=tests/browser/playwright.download.config.js --max-failures=1
node node_modules/@playwright/test/cli.js test --config=tests/browser/playwright.consent.config.js --grep "HTTP 200|operator choice|network-denied|post-consent driver" --max-failures=1
node --test tests/maps-consent-state.test.mjs
node scripts/browser-readiness.mjs
node --test --test-concurrency=1 tests/discovery-flow-regression.test.mjs tests/discovery-lookup-gate.test.mjs tests/business-lookup.test.mjs tests/business-identity-gateway-v9160.test.mjs tests/research-requests.test.mjs tests/research-request-api.test.mjs
node tests/run-platform-tests.mjs
node node_modules/typescript/bin/tsc --noEmit
node --test tests/scout-standalone-extension-sync.test.mjs
node scripts/verify-runtime-checksums.mjs
node scripts/rehearse-d1-migrations.mjs --keep --json-report <run-directory>/real-d1-report.json
node --test tests/d1-0056-0060-rewrite.test.mjs tests/d1-migration-chain.test.mjs tests/d1-upgrade-transition.test.mjs tests/d1-runtime-bootstrap.test.mjs
node scout/sync-extension.mjs
node scripts/package-unified-release.mjs
```

Browser commands used `GROWTH_OS_TEST_URL=http://127.0.0.1:4174`. TypeScript/lint used an explicit 3072 MB Node heap after earlier deliberately small process heaps were insufficient; this did not change OS settings. ESLint's full changed-file command is recorded in `workflow-lint-final.json` rather than duplicated here.

Starting state: this checkout has no usable Git metadata, so no starting commit can be quoted. Existing source/data and useful repairs were retained, with original edited-source backups in this run directory. Applicable architecture/repair documents were read; no broader re-audit was substituted for implementation. No everyday Chrome profile, production mutation, paid model call, outbound message or publication was used.

## Server and deliverables

The development server is retained at **http://127.0.0.1:4174**. Use **/research** for the canonical workflow. The separate 4173 checkout/server was not stopped or repurposed.

Real local downloads are served from:

- `/downloads/Growth-OS-Scout-v1.50.1.zip`
- `/downloads/Growth-OS-Unified-v1.0.0-rc.40.1-launch-verified.zip`

Both returned HTTP 200 with ZIP content and were actually downloaded and checked in Chromium. The full-platform archive is regenerated after the final source edits; the final download recheck passed (1/1, exit 0), confirming the regenerated bytes match. Scout runtime source fingerprint: `a0d795f1c298fd2e4ced0be803d7cd87be2d5f4460d0982702719ae825d93640`.


## Final close-out

The final regenerated Unified ZIP passed archive validation, and the final browser download recheck passed **1/1**, exit 0. Both actual ZIP downloads matched their current local SHA-256 and left the original workspace open; the isolated workspace created zero research scans. Packaging-script lint also passed, exit 0. Receipts: `workflow-unified-package-current`, `workflow-package-browser-final`, `workflow-package-lint-final`, and `final-workspace-status.json` in the run directory above.

The final server health check returned **HTTP 200** for `http://127.0.0.1:4174/research`; the server has been left running. No remaining local implementation test failure is being presented as a pass. The two unavailable historical fixture checks, native cross-restart cookie verification, live discovery and production-only checks remain explicitly blocked/unverified as described above.

Next action: use the single regular-PowerShell command above. Actual findings or errors from that live run will append here automatically. No candidate has been approved, and no deeper live research or paid enrichment has been started.

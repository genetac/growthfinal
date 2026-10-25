# Growth OS — Build Verification: COMMERCIAL CONVERGENCE-2

**Date:** 2026-09-15  
**Status:** SOURCE / PLATFORM CERTIFIED  
**Platform regression:** **32 / 32 PASS**

## What this release converged

### Canonical Research Facade

- Added `scout-research-facade.js` as the canonical entrypoint for agent/server canonical research.
- `businessResearchJobV3` remains durable Scout/business research-job authority.
- RC37 `ResearchMission` is now delegated only missing/stale/forced facets when the durable job adapter is present.
- Fresh facet coverage is reused instead of creating ritual missions.
- Immediate fully-fresh repeat creates **0** new source requests and **0** new ResearchMissions.
- Legacy direct-load RC40 tests retain an explicitly labelled `ANALYTICAL_FALLBACK`; it does not claim durable-job persistence.

### Sales / campaign convergence

- Added canonical D1/Drizzle tables for campaigns, targets, contacts, attempts and suppressions.
- Added `scout-sales-convergence.js`.
- Added `sales.prepare_call` and `campaign.next_action` controlled agent tools.
- `sales.prepare_call` refuses to prepare contact guidance until suppression state has been checked.
- Re-import cannot clear an existing active suppression/opt-out.
- Call brief generation is preparation-only and cannot contact, send, publish or authorize GrowthAction execution.

## Certification executed

```text
node tests/run-platform-tests.mjs                         PASS — 32 / 32
canonical-research-facade-v2.test.mjs                    PASS
sales-convergence-v1.test.mjs                            PASS
node --check changed JS/CJS runtime files                PASS
node --experimental-strip-types --check db/schema.ts     PASS
0066 SQLite migration execution                          PASS
runtime prohibited specific reference scan               PASS — 0 hits
likely literal production credential scan                PASS — 0 hits
```

Research-facade fixture:

```text
18 relevant facets
10 fresh durable-job facets reused
8 delegated to RC37
0 repeated network requests
immediate second run: 0 new network calls / 0 new missions
```

## Exact source delta vs Convergence-1

See `docs/current/FINAL-CONVERGENCE-2-FILE-CHANGES.json`.

At release-doc exclusion boundary:

```text
added:    7
modified: 11
removed:  0
```

No product files were removed.

## Gate intentionally not claimed

A bounded `npm ci` attempt again failed to complete inside this execution environment. Partial `node_modules` and the isolated npm cache were removed. Therefore the clean dependency-installed sequence remains explicitly unclaimed:

```text
npm ci
npm run typecheck
npm run lint
npm run build
npm test
```

Live provider/D1/device certification also still requires real deployed credentials/runtime and is not promoted to PASS by this source-only release.

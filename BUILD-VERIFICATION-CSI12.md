# Growth OS Commercial — CSI-12 Build Verification

## Scope

CSI-12 exposes the canonical research / lead / dossier / website-remediation / Content & Sales Intelligence capabilities through the existing Growth OS agent policy and MCP runtime.

## Source/platform certification

```text
CSI-12 JavaScript syntax checks               PASS
CSI-12 deterministic certification            PASS
Merged Growth OS agent catalog                PASS · 11 CSI-12 tools
Merged MCP tools/list catalog                 PASS · 11 CSI-12 tools
Unified platform suite                        25 / 25 PASS
New database migration required               NO
```

## Agent policy gates

```text
read-only lead/dossier/readiness tools         PASS
research.run_canonical autonomy                L3
research below L3                              BLOCKED
research mutating call requires approval       PASS
content.generate autonomy                      L2
content.generate requires approval             PASS
content.finalize requires approval             PASS
website remediation preparation approval       PASS
cross-workspace business access                BLOCKED
missing application hook                      HOOK_UNAVAILABLE
```

## Truth / side-effect gates

```text
NOT_MEASURED remediation -> MEASURE_FIRST       PASS
missing hook fabricates substitute result       NO
content.generate external send/publish          BLOCKED
content.finalize external send/publish          BLOCKED
canonical dossier revision changes truth        NO
```

## Alma Chaab agent-level canonical research

```text
canonical relevant facets                      18
first-pass facet execution                     100%
canonical result reuses                        11
repeated network requests                      0
canonical homepage fetches                     1
ritual follow-up branches                      0
```

The CSI-12 fixture runs this flow through the agent approval boundary rather than calling the Research Orchestrator directly.

## Provenance / packaging hygiene

```text
Gauzy / Ever Gauzy specific references          0
@gauzy / ever-co/ever-gauzy references          0
no-ai-slop / petergyang source references       0
node_modules in source release                  ABSENT
```

## Full dependency-installed application gate

The complete production gate remains:

```text
npm ci
npm run typecheck
npm run lint
npm run build
npm test
```

A fresh CSI-12 `npm ci` attempt did not complete inside the execution window. The remaining npm process was terminated and partial `node_modules` / isolated npm-cache state was removed before release packaging.

Therefore CSI-12 is **platform/source certified**, but the complete dependency-installed application gate remains explicitly unclaimed.

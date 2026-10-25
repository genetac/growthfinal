# Growth OS Commercial — CSI-06 Build Verification

**Phase:** CSI-06 — Artifact Engine  
**Date:** 2026-09-14  
**Result:** platform-certified; full dependency-installed application gate remains environment-blocked.

## Implemented

CSI-06 adds the commercial Content & Sales Intelligence orchestration layer:

- normalized `ContentBrief` builder;
- adapter over the existing OIL provider-agnostic model router;
- generator/validator separation-of-duties routing;
- CSI-05 voice resolution;
- CSI-02 protected-span integrity enforcement;
- CSI-03 Claim Grounding;
- CSI-04 Copy Quality;
- independent-validator review/block propagation;
- immutable artifact revision orchestration;
- atomic artifact + claim references + quality bundle persistence;
- explicit `blocked` artifact state.

No new database migration is required. Existing CSI-01 tables already persist artifact revisions, claim references, quality runs, and voice profiles.

## Deterministic certification

```text
Targeted Content & Sales Intelligence TypeScript   PASS
D1 repository TypeScript syntax transpile          PASS
CSI-06 artifact-engine certification                PASS
Unified commercial platform suite                   19 / 19 PASS
Prohibited specific source/framework references     0
Prohibited package dependencies                     0
Removed product files vs CSI-05                     0
```

The 19-suite run includes all prior RC35–RC40/full-product suites plus CSI-01 through CSI-06.

## CSI-06 failure boundaries tested

```text
missing protected integrity report      BLOCK
empty/forged integrity coverage          BLOCK
incomplete claim extraction              BLOCK
unsupported/canonical claim rules        inherited from CSI-03
copy-quality blocks/reviews               inherited from CSI-04
validator outage                          REVIEW
non-independent validation                REVIEW
prohibited brief claim                    BLOCK
```

## Atomic persistence

`ContentArtifactBundleRepository` commits:

```text
ContentArtifact revision
+ ClaimReference[]
+ CopyQualityReport
```

The deterministic memory adapter preflights all IDs/scope before mutation. The D1 adapter uses one D1/Drizzle batch so production lineage is committed as one bundle.

## Full dependency-installed build gate

A fresh `npm ci --ignore-scripts` was attempted again in an isolated cache. It did not complete inside the execution environment and the child npm process remained hung beyond the command window.

The process was terminated and all partial `node_modules` / temporary cache state was removed before packaging.

Therefore these application-wide gates are **not claimed from this environment**:

```text
npm ci
npm run typecheck
npm run lint
npm run build
npm test
```

This is an environment limitation, not converted into a PASS.

## Next phase

CSI-07 will implement the first production artifact-specific generators:

1. Sales Pitch
2. Cold Email

They must call CSI-06 rather than bypassing it.

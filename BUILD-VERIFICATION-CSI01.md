# Growth OS Commercial — CSI-01 Build Verification

**Phase:** CSI-01 — Contracts + persistence  
**Status:** IMPLEMENTED / PLATFORM-CERTIFIED  
**Full dependency build:** NOT CLAIMED — registry access blocked dependency installation.

## Scope implemented

```text
lib/content-intelligence/types.ts
lib/content-intelligence/repositories.ts
lib/content-intelligence/memory-repositories.ts
lib/content-intelligence/d1-repositories.ts
lib/content-intelligence/index.ts

drizzle/0061_content_sales_intelligence.sql

db/schema.ts
db/bootstrap.ts

tests/content-intelligence/csi01-contracts.test.mjs
tests/content-intelligence-csi01.test.mjs
```

## Persistence schema

Migration 0061 creates:

```text
voice_profiles
content_intelligence_artifacts
content_claim_references
content_quality_runs
content_performance_observations
```

The migration was executed against an in-memory SQLite database using Node's SQLite runtime. All five tables were created successfully.

PostgreSQL-only tokens were explicitly rejected from Migration 0061:

```text
JSONB
TIMESTAMPTZ
CREATE OR REPLACE VIEW
LATERAL
```

## Revision guarantees

Verified:

```text
voice: profileKey + version is unique
content: artifactKey + revision is unique
repository reads return clones in deterministic memory adapter
quality runs bind exact artifact revision row IDs
claim references bind exact artifact revision row IDs
performance observations bind exact artifact revision row IDs
```

## Tenant guarantees

Verified:

```text
known cross-workspace ID lookup -> rejected
known cross-business ID lookup in locked business scope -> rejected
workspace list -> does not leak another tenant's rows
```

## Unknown-value guarantee

Verified:

```text
measured = false
valueNumeric = null
```

No zero coercion is introduced for an unmeasured metric.

## Platform certification

Command:

```text
npm run test:platform
```

Result:

```text
14 / 14 suites PASS
```

This includes all pre-existing commercial platform suites plus CSI-01.

## Syntax checks

Passed with Node 22 type stripping parser:

```text
lib/content-intelligence/types.ts
lib/content-intelligence/repositories.ts
lib/content-intelligence/memory-repositories.ts
lib/content-intelligence/d1-repositories.ts
db/schema.ts
db/bootstrap.ts
```

This is a syntax check, not a substitute for the full TypeScript compiler.

## Full dependency build attempt

`npm ci` was attempted. Registry tarball fetches failed with `EAI_AGAIN` in the execution environment. The incomplete install was removed and its transient project-local npm cache changes were restored from the commercial baseline.

Therefore these gates are intentionally **not claimed** here:

```text
npm run typecheck
npm run lint
npm run build
npm test
```

They remain mandatory before production release.

## Commercial source boundary scan

Scanned the commercial tree for specific historical/reference framework identifiers and the external copy-editing reference package name used during design.

Result:

```text
0 hits
```

No new external framework source was vendored into CSI-01.

## Baseline preservation

Compared against `growth-os-commercial-clean`:

```text
added files:   10
removed files: 0
changed files: 7
```

Functional changes are additive and limited to the new Content & Sales Intelligence foundation, database schema/bootstrap, platform test registry, and documentation/manifests.

## Next gate

```text
CSI-02 — Protected Span Engine
```

CSI-02 must build on these repository contracts without bypassing the immutable artifact lineage or tenant boundary.

# Build Verification — CSI-03 Claim Grounding

## Release state

`IMPLEMENTED / PLATFORM-CERTIFIED`

CSI-03 was implemented on top of the CSI-02 commercial baseline without removing existing product behavior.

## New runtime implementation

```text
lib/content-intelligence/claim-grounding.ts
```

Public export:

```text
lib/content-intelligence/index.ts
```

## Canonical truth integration

CSI-03 reuses the existing RC38 truth graph collections:

```text
sourceObservations
evidence
claims
claimRelations
digitalTwins
```

It does not introduce a parallel Evidence/Claim truth store.

## Standalone TypeScript compilation

Executed:

```bash
tsc --noEmit \
  --allowImportingTsExtensions \
  --moduleResolution bundler \
  --module esnext \
  --target es2022 \
  --skipLibCheck \
  lib/content-intelligence/types.ts \
  lib/content-intelligence/repositories.ts \
  lib/content-intelligence/memory-repositories.ts \
  lib/content-intelligence/protected-spans.ts \
  lib/content-intelligence/claim-grounding.ts
```

Result:

```text
PASS
```

## Platform certification

Executed:

```bash
node tests/run-platform-tests.mjs
```

Result:

```text
16 / 16 suites PASS
```

CSI-03 specifically proves:

```text
factual Claim + Evidence grounding
measured Claim grounding
metric without canonical Claim blocks
unsupported factual claims block
recommendations remain recommendations
inference remains inference
unhedged inference requires review
conflicted claims block
stale claims require review
fake ids block
cross-tenant references block
unsupported CTA outcome promises block
ClaimReference records bind to exact artifact revision ids
historical artifact revisions retain independent lineage
```

## Commercial source scan

Scanned for the project-specific prohibited historical framework/package reference set maintained by the commercial release policy.

Result:

```text
0 hits
```

## Full dependency-installed build gate

A fresh `npm ci` attempt was made with an isolated cache. It did not complete inside the execution environment and was terminated. Partial `node_modules` / temporary cache state was removed before packaging.

Therefore CSI-03 does **not** claim:

```text
npm ci PASS
npm run typecheck PASS for the whole application
npm run lint PASS for the whole application
npm run build PASS for the whole application
npm test PASS for the whole application
```

Those remain required for final production certification on a networked development/CI machine.

## Next phase

```text
CSI-04 — Copy Quality Engine
```

CSI-04 must consume CSI-03 decisions and must never convert an `unsupported` factual claim into a passing artifact because the wording appears polished.

# Growth OS Commercial — CSI-02 Build Verification

## Phase

CSI-02 — Protected Span Engine

## Result

`PLATFORM CERTIFICATION: PASS`

## New implementation

```text
lib/content-intelligence/protected-spans.ts
tests/content-intelligence/csi02-protected-spans.test.mjs
tests/content-intelligence-csi02.test.mjs
docs/current/CSI-02-PROTECTED-SPAN-ENGINE.md
docs/current/CSI-02-VERIFICATION.json
```

Updated integration files:

```text
lib/content-intelligence/index.ts
tests/run-platform-tests.mjs
docs/current/CONTENT-SALES-INTELLIGENCE-STATUS.json
README.md
CONTRACT_CHANGELOG.md
```

## Preservation / change scope

Compared with the exact CSI-01 commercial ZIP:

```text
6 implementation/certification files added
0 files removed
5 existing files modified for exports, status, changelog, and platform-test registration
```

No Scout/SEO/authority/outreach production implementation file was removed or replaced in CSI-02.

See `docs/current/CSI-02-FILE-CHANGES.json`.

## Deterministic CSI-02 verification

PASS:

```text
exact keyword preservation
Unicode/Lithuanian diacritics
business name
metric
phone
URL
repeated occurrence multiplicity
missing token rejection
duplicate token rejection
unknown token rejection
required canonical value rejection when absent
optional absent canonical value handling
ambiguous semantic literal rejection
duplicate candidate deduplication
nested literal longest-first masking
post-restore extra canonical literal rejection
canonical protected-source collection
```

## Type validation

The CSI-02 module and its CSI-01 type dependency pass standalone TypeScript compilation with the installed TypeScript compiler.

## Platform suite

```text
15 / 15 suites PASS
```

Includes RC35–RC40/full-product integration, CSI-01, and CSI-02.

## Full npm dependency build

Not claimed in this environment. CSI-01 observed registry `EAI_AGAIN`. CSI-02 retried `npm ci --prefer-offline --no-audit --no-fund` with an isolated npm cache; the install did not complete within the execution window and was terminated. The temporary cache and partial `node_modules` were removed, so no partial dependency installation is packaged.

The required external/full environment gate remains:

```bash
npm ci
npm run typecheck
npm run lint
npm run build
npm run test:platform
npm test
```

## Commercial/provenance boundary

CSI-02 is a native Growth OS implementation. No external writing-framework source was copied into the commercial codebase.

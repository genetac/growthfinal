# Growth OS Commercial — CSI-04 Build Verification

## Phase

`CSI-04 — Copy Quality Engine`

## Result

```text
IMPLEMENTED / PLATFORM-CERTIFIED
```

## Deterministic certification

```text
Standalone Content & Sales Intelligence TypeScript check: PASS
Unified platform suite: 17 / 17 PASS
Commercial prohibited-reference scan: 0 hits
Removed existing product files: 0
```

## CSI-04 behavior certified

```text
artifact-specific policy thresholds
business-specificity scoring
generic/portable marketing language findings
unsupported certainty and superiority findings
unnamed source-attribution findings
mechanical/rhetorical pattern findings
exact/repeated sentence and opening-pattern findings
short-form formatting policy
exact-keyword density safety
local-name repetition safety
outreach fake-familiarity / invented-praise / pressure checks
earned-authority hard blocks for manipulative backlink acquisition
English deterministic patterns
Lithuanian deterministic patterns
negated risk/guarantee language is not falsely treated as a positive promise
CSI-03 claim-grounding BLOCK/REVIEW state propagates into quality
CSI-02 protected-span integrity failure propagates into BLOCK
CopyQualityReport persists against one exact immutable artifact revision
cross-tenant persistence remains blocked
```

## Release-state hierarchy

```text
BLOCK findings always dominate aggregate scoring.
REVIEW findings cannot override a truth/integrity BLOCK.
PASS requires all artifact-specific thresholds and no release-blocking finding.
```

The engine deliberately returns named findings rather than one opaque AI-quality score.

## Persistence

CSI-04 uses the CSI-01 `content_quality_runs` persistence contract. The complete report is stored in `report_json`; CSI-04-specific counts such as SEO-risk and format findings are reconstructed from that immutable snapshot. No database migration was required for CSI-04.

## Full dependency-installed application build

The fresh dependency install was retried during CSI-04 certification but did not complete inside this execution environment. Partial `node_modules` and temporary npm cache state were removed before packaging.

Therefore these gates remain explicitly **unclaimed in this environment**:

```text
npm ci
npm run typecheck
npm run lint
npm run build
npm test
```

This does not change the deterministic 17/17 platform certification result.

## Next phase

```text
CSI-05 — Voice Profile Engine
```

CSI-05 will make `voiceMatchScore` operational and version voice profiles from approved copy only.

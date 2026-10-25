# Growth OS Commercial — CSI-07 Build Verification

## Scope

CSI-07 adds the first production-oriented Content & Sales Intelligence generators:

```text
Sales Pitch
Cold Email
```

They run through the existing CSI-06 artifact lifecycle and do not replace the existing outreach send/history system.

## Source certification

```text
Targeted Content Intelligence TypeScript: PASS
CSI-07 deterministic certification: PASS
Unified platform suite: 20 / 20 PASS
Migration 0062 SQLite execution: PASS
Specific prohibited-reference scan: 0 hits
Product files removed from CSI-06 baseline: 0
```

## Safety / truth gates verified

```text
>= 2 grounded observations required for Sales Pitch           PASS
>= 1 grounded observation required for Cold Email             PASS
factual segments are locked                                   PASS
locked factual rewrite                                        BLOCKS
model-added/deleted/duplicated segment ids                     BLOCKS
new unsupported numeric literal in unlocked copy               BLOCKS
CSI-02 protected values restore exactly                        PASS
CSI-03 factual grounding remains authoritative                 PASS
CSI-04 quality remains authoritative                           PASS
CSI-05 voice resolution remains authoritative                  PASS
CSI-06 immutable artifact bundle remains authoritative         PASS
blocked/rejected artifacts cannot enter outreach draft path    PASS
external send without artifact approval                        BLOCKS
contact-specific cold-email lineage                            PASS
```

## Persistence change

Migration:

```text
drizzle/0062_csi07_outreach_artifact_link.sql
```

Adds:

```text
outreach_drafts.content_artifact_id TEXT NULL
```

and index:

```text
outreach_content_artifact_idx
(workspace_id, business_id, content_artifact_id)
```

The same field exists in `db/schema.ts` and fresh-database `db/bootstrap.ts`.

This is additive. CSI-07 does not migrate, overwrite, approve, or send existing outreach drafts.

## Full dependency-installed application build

A fresh dependency install was attempted, but `npm ci` did not complete inside this execution environment. The attempt was terminated and partial `node_modules` / temporary npm cache state was removed.

Therefore the following full gate remains explicitly **UNCLAIMED** here:

```text
npm ci
npm run typecheck
npm run lint
npm run build
npm test
```

This does not change the 20/20 deterministic platform certification, but the full dependency-installed build must still be run on a normal development/CI machine before production release.

## Next phase

```text
CSI-08 — SEO + Keyword Plans
```

CSI-08 should adapt the existing canonical SEO master plan and keyword intelligence into ContentArtifact outputs without allowing the writing layer to invent keyword/search metrics.

# Growth OS Unified — Commercial Converged Master

> **Current release: rc.40.2 engine integrity.** Start with [the launch and audit guide](docs/current/ENGINE-INTEGRITY-RELEASE.md). Growth OS is the primary platform; Scout is a derived interface.

Growth OS Unified is the **single canonical project root** for the complete product: the Scout Chromium extension, Growth OS application, Cloudflare runtime, competitive-intelligence engine, Source Reach, Research Orchestrator, Evidence/Claim Graph, Business Digital Twin bridge, Operational Intelligence Layer (OIL), experiments, verification, outcomes, and learning.

> **Current-state precedence:** read `docs/current/CANONICAL-STATE.md` before older RC30/RC40/CSI handoff documents. The source tree has progressed through CSI-15 plus post-CSI15 convergence fixes; older release labels remain historical compatibility references.

## Canonical rule

There is one editable master: **this root folder**. Do not maintain separate `rc34/`, `rc35/`, `rc36/`, … runtime trees. Release numbers belong in Git tags, release notes, migrations, and changelogs—not parallel source directories.

The project intentionally remains modular. “One unified project” means one package/root/build/test/runtime, **not one enormous JavaScript file**.

## Why this package is larger than the earlier kernel-only merge

RC34 contained the mature product shell: extension runtime, app UI, worker/runtime, provider integrations, database/migrations, hundreds of tests, launch/deploy tooling, dossier/site-studio flows, competitive-intelligence logic, and historical product contracts. The RC35–RC40 work added a newer intelligence kernel.

This master keeps **both**:

- the full RC34 product/runtime surface;
- the RC35 segment implementation layer;
- RC36 OIL and controlled agent foundations;
- RC37 Source Reach + Research Orchestrator;
- RC38 Evidence/Claim Graph + Market Memory;
- RC39 Growth Experiments + Learning;
- RC40 unified facade, deterministic lifecycle certification, and the RC34→RC40 compatibility bridge.

## Unified runtime flow

```text
Scout discovery / canonical RC34 research
          ↓
RC34→RC40 compatibility bridge
          ↓
Source Reach
          ↓
Canonical Research Facade
          ↓
Research Orchestrator (missing/stale facets only)
          ↓
SourceObservation
          ↓
Evidence / Claims
          ↓
Business Digital Twin
          ↓
Findings / Opportunities
          ↓
OIL / Objectives / Actions
          ↓
Approval / Agent Runtime
          ↓
Execution / Verification
          ↓
Outcome / Experiments / Learning
          ↓
Market Memory / next research mission
```

The compatibility bridge is intentionally one-way at the truth boundary: mature RC34 observations are converted into normalized observations/evidence. New AI output does not overwrite the canonical Scout facts without evidence validation.

## Main product areas

- `manifest.json`, `background.js`, `sidepanel.*`, `launcher.*` — Scout extension/runtime.
- `app/` — Growth OS web application and internal UI.
- `worker/` — hosted/Cloudflare runtime.
- `lib/` — mature application services and competitive/business intelligence.
- `growth-os-core/` — shared contracts/engine modules from the pre-RC35 product.
- `db/`, `drizzle/` — persistence schema and migrations.
- `scout-*.js` at root — Scout runtime plus RC35–RC40 intelligence modules.
- `scout-research-facade.js` — canonical research entrypoint that reuses fresh `businessResearchJobV3` facets and delegates only missing/stale work to RC37.
- `scout-sales-convergence.js` — suppression-safe sales preparation/call-brief and next-action compiler.
- `scout-legacy-rc34-bridge.js` — bridge between mature canonical Scout research and the newer intelligence kernel.
- `platform-runtime-files.json` / `scout-platform-loader.js` — canonical RC35–RC40 browser load order.
- `platform-runtime.cjs` — Node-side platform kernel loader for tests/tooling.
- `tests/` — legacy/full-product tests plus platform lifecycle, failure-injection, tenant/security, research-quality, and bridge integration suites.
- `docs/current/` — current architecture and blueprint alignment material.
- `docs/provenance/` — source/dependency provenance and proprietary-core engineering scans.

## Quick launch

### Windows

Extract to a normal local path such as:

```text
C:\dev\Growth-OS-Unified
```

Then double-click:

```text
START_GROWTH_OS.bat
```

Requirements: Node.js **22.13+** and npm.

### VS Code

Open **this root folder** and run the existing full-stack task, or use:

```text
OPEN_IN_VSCODE.bat
```

### Scout extension

Load **this same root directory** as an unpacked Chromium extension. `manifest.json` is at the project root.

## Validation commands

Platform/kernel certification that does not require the full npm dependency install:

```bash
npm run test:platform
npm run platform:smoke
npm run platform:bridge:test
npm run platform:rc34:integration
```

Full product validation after dependencies are installed:

```bash
npm ci
npm test
```

`npm test` retains the mature product gates: typecheck, lint, verified build, and the full legacy test runner.

## Blueprint status

Read:

```text
docs/current/BLUEPRINT-ALIGNMENT-AUDIT-RC40.md
```

The current build is **architecturally aligned**, but the audit deliberately distinguishes:

- implemented and production-wired;
- implemented but adapter/production integration still partial;
- specified but not yet live.

The most important remaining integration work is native live Source Reach social/channel adapters, a unified SQL repository adapter for the new kernel, new intelligence views in the Growth OS UI, and consolidation of scheduler/artifact/model-provider adapters behind the new contracts.

## Provenance / proprietary-core boundary

This repository contains engineering provenance checks and does not claim that a string scan alone establishes legal ownership. The target is:

```text
FORBIDDEN_THIRD_PARTY_RUNTIME_REFERENCES == 0
FORBIDDEN_THIRD_PARTY_RUNTIME_DEPENDENCIES == 0
UNKNOWN_PROVENANCE == 0
```

The current engineering scan reports no prohibited reference implementation in the production runtime. Internal provenance and licensing records are maintained separately from the commercial distribution. Human/legal review is still required before making a commercial IP representation about the codebase.

## Current version

```text
Growth OS Unified 1.0.0-rc.40.1-launch-verified
Scout extension runtime 9.67.1.0
```

## Content & Sales Intelligence implementation

The commercial platform is now implementing a native evidence-grounded Content & Sales Intelligence subsystem in controlled phases.

Current status:

```text
CSI-01 — Contracts + persistence        IMPLEMENTED / PLATFORM-CERTIFIED
CSI-02 — Protected Span Engine          IMPLEMENTED / PLATFORM-CERTIFIED
CSI-03 — Claim Grounding                IMPLEMENTED / PLATFORM-CERTIFIED
CSI-04 — Copy Quality                   IMPLEMENTED / PLATFORM-CERTIFIED
CSI-05 — Voice Profiles                 IMPLEMENTED / PLATFORM-CERTIFIED
CSI-06 — Artifact Engine                 IMPLEMENTED / PLATFORM-CERTIFIED
CSI-07 — Sales Pitch + Cold Email        IMPLEMENTED / PLATFORM-CERTIFIED
CSI-08 — SEO + Keyword Plans              IMPLEMENTED / PLATFORM-CERTIFIED
CSI-09 — Backlink Plan + Outreach           IMPLEMENTED / PLATFORM-CERTIFIED
CSI-10 — Proposal + Client Report            IMPLEMENTED / PLATFORM-CERTIFIED
CSI-11 — Lead + Website Intelligence APIs     IMPLEMENTED / PLATFORM-CERTIFIED
CSI-12 — Controlled Agent Tools                  IMPLEMENTED / PLATFORM-CERTIFIED
CSI-13 — Commercial Lead Intelligence UI         IMPLEMENTED / PLATFORM-CERTIFIED
```

CSI-01 adds immutable voice/content revision identities, tenant-scoped repository contracts, deterministic memory repositories, and production D1 persistence.

CSI-02 adds a deterministic Protected Span Engine that masks canonical keywords, metrics, business/contact values, URLs, schema values, quotes, evidence IDs, Claim IDs and action IDs before later rewriting. Restoration fails closed if a token is removed, duplicated, altered, invented, or if an extra canonical protected literal is introduced.

CSI-03 adds deterministic Claim Grounding that classifies artifact claims, validates Evidence/Claim references against the canonical RC38 truth graph, blocks unsupported/conflicted/cross-tenant facts, keeps inference explicitly uncertain, and persists ClaimReference lineage to exact immutable artifact revisions.

CSI-04 adds deterministic Copy Quality with artifact-specific release policy, business specificity checks, generic marketing detection, unsupported emphasis/source-attribution review, mechanical/repetition findings, SEO keyword-density safety, outreach authenticity checks, earned-authority safeguards, English/Lithuanian pattern coverage, and exact artifact-revision quality persistence. Truth and protected-span failures feed directly into BLOCK state.

CSI-05 adds immutable, versioned Voice Profiles learned only from approved copy, sent outreach, published content, or explicitly approved operator edits. Rejected/generated/competitor/scraped material is forbidden as a learning source; business voice overrides workspace defaults; language mismatch is explicit; native EN/LT presets provide controlled fallback; and the resulting `voiceMatchScore` now feeds CSI-04 review policy.

These phases do not change the existing Scout, SEO, authority, outreach, approval, or verification behavior.

See `docs/current/CSI-01-CONTENT-SALES-INTELLIGENCE-FOUNDATION.md`, `docs/current/CSI-02-PROTECTED-SPAN-ENGINE.md`, `docs/current/CSI-03-CLAIM-GROUNDING-ENGINE.md`, `docs/current/CSI-04-COPY-QUALITY-ENGINE.md`, `docs/current/CSI-05-VOICE-PROFILE-ENGINE.md`, `docs/current/CSI-06-ARTIFACT-ENGINE.md`, `docs/current/CSI-07-SALES-PITCH-COLD-EMAIL.md`, and `docs/current/CONTENT-SALES-INTELLIGENCE-STATUS.json`.

### CSI-06 Artifact Engine

CSI-06 now provides the native Content & Sales Intelligence orchestration boundary:

```text
ContentBrief
→ model route
→ voice profile
→ generation adapter
→ protected-span integrity
→ claim grounding
→ copy quality
→ independent validation
→ immutable artifact bundle
```

The engine preserves PASS / REVIEW / BLOCK state, creates immutable `artifactKey + revision` history, and atomically commits the artifact revision with its claim references and quality report.

### CSI-07 Sales Pitch + Cold Email

CSI-07 adds the first artifact-specific generators on top of CSI-06. Sales pitches require at least two grounded business observations; cold emails require at least one. Canonical factual observations are locked verbatim and protected through CSI-02, optional model executors may rewrite only unlocked segments, and novel numeric/URL/email literals are rejected before persistence. Cold-email lineage is contact-aware, and migration `0062_csi07_outreach_artifact_link.sql` lets the existing outreach lifecycle point back to the exact immutable ContentArtifact revision. The adapter creates unsent snapshots only; external send still requires explicit artifact approval.


### CSI-08 SEO + Keyword Plans

CSI-08 adapts the existing canonical `SeoGeoMasterPlan` and `GrowthBlueprintKeywordEntry` data into immutable Content & Sales Intelligence artifacts. The writing layer does not discover or invent keyword/SEO measurements. Exact keywords, numeric metrics, `NOT_MEASURED`, full URLs, schema types, canonical Claim IDs and GrowthAction IDs are protected; measured keyword values require canonical Claim + Evidence support. SEO/keyword rows are locked against model mutation, while only non-canonical narrative may be rewritten. No new D1 migration is required.

### CSI-09 Backlink Plan + Outreach

CSI-09 adapts the existing canonical authority-target qualification workflow into Backlink Plan and Backlink Outreach artifacts. Authority candidates remain candidates; only fully qualified, low-risk targets with every qualification check complete may enter outreach. Publisher names/URLs and `NOT_MEASURED` authority boundaries are protected, qualification and placement are kept separate, manipulative link-acquisition language is release-blocking, and outreach artifacts remain unsent until the existing approval boundary is satisfied. No new D1 migration is required because `authority_target_id` and `content_artifact_id` lineage already exist on the outreach lifecycle.

### CSI-10 Proposal + Client Report

CSI-10 adds evidence-grounded Proposal and Client Report artifacts. Proposal scope/pricing remain explicit commercial inputs, factual opportunity statements retain Claim/Evidence lineage, numeric outcome ranges require explicit assumptions and are labeled scenarios rather than guarantees, and proposal acceptance remains separate from Growth Action approval/execution/payment. Client Reports preserve OBSERVED / CALCULATED / INFERRED / NOT_MEASURED states, require formulas for calculated values, forbid hidden numbers inside NOT_MEASURED rows, and explicitly prevent before/after observations from being represented as causal proof without an experiment. CSI-10 also strengthens the Research Orchestrator so identical canonical source requests reuse normalized observations across facets instead of starving later facets and triggering repetitive follow-up loops. The Alma Chaab, Kėdainiai certification fixture plans all relevant canonical facets in one mission and fetches the canonical homepage once while reusing it across website/SEO/content/offers/conversion facets. No new database migration is required.


### CSI-11 Lead + Website Intelligence APIs

CSI-11 establishes the simplified commercial entry path: canonical scan → evidence-bounded lead priority → service-demand map → 20-point website readiness → competitors/findings → opportunity graph → dossier tools. It adds `/api/lead-intelligence`, `/api/business-intelligence`, and a controlled `/api/business-intelligence/revise` route that uses the existing provider-neutral AI router (including a verified DeepSeek connection) only after the server selects canonical dossier evidence. The revision validator rejects novel numeric/URL/email claims and outcome certainty. Scout lead records now carry an eight-area `serviceDemand` enrichment, while unknown data remains NOT_MEASURED.

See `docs/current/CSI-11-MVP-LEAD-WEBSITE-INTELLIGENCE.md`.

### CSI-12 Controlled Agent Tools

CSI-12 exposes canonical research, lead ranking, dossier/readiness/remediation and Content & Sales Intelligence preparation through the existing Growth OS agent policy + MCP surface. Canonical research is L3 and approval-gated; internal content generation/finalization is L2 and approval-gated; lead/dossier/readiness tools are read/recommendation operations. Missing application hooks fail closed rather than fabricating data, `MEASURE_FIRST` website tasks cannot become guessed AI fixes, and content tools cannot send or publish externally. The Alma Chaab agent fixture again executes all 18 canonical research facets with 11 same-mission result reuses and one homepage fetch.

See `docs/current/CSI-12-CONTROLLED-AGENT-TOOLS.md`.

### CSI-13 Commercial Lead Intelligence UI

CSI-13 makes `/app` the simple sellable product surface: market/website scan → ranked leads → first analysis → 8-area service-demand graph → website gaps/remediation → deeper dossier tools. The existing complete Growth OS console is preserved at `/app/advanced`. Unknown lead/service measurements remain unknown rather than becoming zero, `MEASURE_FIRST` website gaps cannot be represented as AI-ready fixes, and AI explanations continue to use server-selected canonical dossier evidence.

See `docs/current/CSI-13-COMMERCIAL-UI.md`.

## CSI-13.5 — Live AI / DeepSeek V4 bridge

The commercial `/app` dossier can now validate a verified server-side AI route against canonical business evidence before the operator relies on generated client copy.

- DeepSeek defaults to `deepseek-v4-flash`; `deepseek-v4-pro` is the stronger reasoning option.
- Retired `deepseek-chat` / `deepseek-reasoner` aliases are rejected when saving new DeepSeek routes.
- `/api/ai-live-certification` validates one service explanation and one website-remediation task without sending or publishing anything.
- CSI-07/08/09 structured commercial generators now have an application-router executor bridge with JSON segment validation.
- The platform suite is 27/27 green.
- CSI-14 remains the Outcome Learning phase.

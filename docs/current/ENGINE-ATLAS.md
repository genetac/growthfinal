# Engine, Atlas and Business Case

Updated: 30 November 2026. Branch `feature/engine-atlas`, built on `codex/connected-module-workspace`.

This guide covers the plan to turn Growth OS into one connected engine:

- **Discover → Confirm → Research → Assess → Propose → Build**
- one **Business Case** record;
- one generated **Atlas graph** for every map, recommendation and build preview;
- one **Engine command layer**, shared by the UI, `/api/v1` and a read-only MCP endpoint.

The website builder and the AI receptionist will later plug into the same graph and command layer.

**M1 (Atlas graph)**, **M2 (shared Atlas workspace)** and **M3 (Business Case)** are implemented. M4–M7 below are proposed work. Do not describe them as existing functionality.

## Atlas graph (implemented, M1)

`scripts/build-atlas.mjs` writes `lib/atlas.generated.ts`. Do not edit that file by hand.

- **Regenerate** with `npm run atlas:build`.
- **Check freshness** with `npm run verify:atlas`. It also runs in `npm run verify:all` and in CI Gate 5.
- **Staleness.** The source digest covers every input file, so any change to a catalog, scope, pack or label source makes the committed graph stale. It must then be regenerated and reviewed.

### Sources

- Capabilities: `lib/solution-catalog.ts`, `lib/module-delivery-scopes.ts`, `lib/module-contract.ts`, `lib/alma-kit-capabilities.ts`.
- Packs and kit modules: `lib/client-module-packs-meta.generated.ts`, `lib/client-backbone.ts`.
- Bindings: `lib/module-native-bindings.generated.ts`.
- Relations: the merged graph in `lib/module-connections.ts`.
- Proposed prices: `lib/module-pricing.ts`.
- Journeys: `businessJourneys` in `lib/business-growth-plan.ts`.
- Drafting aids: `lib/internal-ai-job-registry.ts`.
- Designs: `lib/client-designs.ts`.

Wording and the reviewed AI-skill mapping are the only hand-maintained inputs. They live in `lib/atlas-labels.ts`. The build fails for a connection key, pack group or AI job without a label or mapping.

### Nodes

Counts as generated:

| Kind | Count | Prefix | Source |
|---|---|---|---|
| capability | 61 | `cap:` | Catalog area with status, delivery, proposed price, unit, inputs, checks, gates |
| pack | 60 | `pack:` | Node/PHP module pack with story, support, schedule, data classes |
| core-module | 23 | `mod:` | Kit module from the Broader kit (`restaurantOnly`, `core`) |
| connection | 13 | `conn:` | Runtime configuration key such as `email.smtp` |
| provider | 8 | `prov:` | Provider with checked status and cost wording |
| journey | 6 | `journey:` | Business journey such as enquiry → CRM → follow-up |
| skill | 10 | `skill:` | Internal AI drafting recipe; human approval before external use |
| design | 3 | `design:` | Starting visual direction for generated sites |

**Capability status**, as in the prototype atlas:

- `kit` — in the Broader kit.
- `pack` — a pack fully covers the capability.
- `partial` — a partial pack slice exists, or the kit covers part of it.
- `service` — a delivery service.
- `none` — not built.

Deferred AI/automation areas (`deferredModuleIds` in `lib/module-contract.ts`) are gated capabilities (`gate.deferred`). They are not separate node kinds.

### Edges

| Kind | Meaning |
|---|---|
| `requires` | Catalog prerequisite; added automatically. Closure equals `compileSolutionScope` |
| `needs-unless-existing` | Scoped requirement that a compatible existing system can satisfy |
| `included` | Bundled inside the source capability's scope; never charged again |
| `recommends`, `conditional` | Suggested partners; never added automatically |
| `built-from` | Capability → pack or kit module (`partial` marks a slice) |
| `depends-on` | Pack/kit module dependency from the backbone registry |
| `needs-connection` | Module → runtime connection key |
| `uses-provider` | Capability → provider |
| `binding` | Literal read-model binding between packs (source reference, not live integration) |
| `journey-step` | Journey → capability, ordered |
| `skill-for` | Drafting aid or design → capability |

The 141 capability-to-capability edges are exactly the relations in `lib/module-connections.ts`.

### Query API (`lib/atlas.ts`)

**Lookups and search**

- `atlasNode(id)` and `atlasCapability(key)` look up a node.
- `atlasEdges` and `atlasNeighbourhood` return relationships.
- `atlasSearch` searches nodes.
- `atlasClosure(selected)` returns the required prerequisites.

**Build and recommendation**

- `atlasBuildPreview(selected, {runtime, vertical})` is a dry run on `compileClientBackbone`.
- `atlasRecommend({selected, existing, runtime, vertical})` returns the full kit. It covers:
  - automatic prerequisites, with their reason;
  - needs, and needs already covered by existing systems;
  - included scope and suggestions;
  - connections, providers and client inputs;
  - journeys;
  - proposed EUR totals;
  - build blockers.

**Customer view and errors**

- `atlasClientView(node)` removes the internal `admin` facts (source paths, notes, endpoints).
- Unknown ids throw `AtlasError`.

All results are proposals. Nothing installs code, activates a provider, changes a price, or approves or certifies scope.

## Atlas workspace (implemented, M2)

`lib/atlas-workspace.ts` turns the graph into view models. `app/atlas/` renders them. Both read only the generated graph, so the same area, relationship and kit read the same on every screen.

| Function | Used by |
|---|---|
| `atlasSelection`, `atlasKnownKeys` | Explicit and automatic areas; retired draft keys are dropped, not guessed |
| `atlasMapModel`, `atlasMapLayout` | `AtlasMap`: groups, status, selection, evidence, labelled edges of the active area, journey steps |
| `atlasConnectModel` | `AtlasConnect`: needs, includes/suggests, used by, built from, connections, providers, journeys, designs (Admin also sees drafting aids) |
| `atlasPacksModel` | `AtlasPacks`: packs by family with the areas they serve; internal notes for Admin only |
| `atlasKitModel`, `atlasIntakeFit` | `AtlasKit`: the full kit and the twelve-line intake fit |
| `atlasBuildModel` | `AtlasCompiledPackage` (Admin) |
| `atlasViews`, `atlasPresets`, `atlasJourney` | View tabs per audience, industry starters, journey overlay |

**Where it appears**

- `ModuleSystemWorkspace` (User `/app`, Admin `?view=modules`): `AtlasExplorer` in step 01, beside the existing inspector; `AtlasKit` (and, for Admin, `AtlasCompiledPackage`) in step 03.
- `ArchitectureMap` (Admin project map, example map, customer scope map in My plan): `AtlasMap` limited to the project's areas, plus the full kit.

The selection is owned by the workspace, not by the Atlas. Map, Connect, inspector, build review and the `fromMap` handoff to priced intake share one session draft (`moduleDraftStorageKey`). "Already in place" marks use the same key with `:existing`.

**Plan view.** `docs/current/ENGINE-ROADMAP.json` lists the milestones. `scripts/build-engine-roadmap.mjs` writes `lib/engine-roadmap.generated.ts`. A milestone is `verified` only when its pair has a receipt whose result passed with no failures; otherwise it is `proposed`, or `open-gate` when no test can tick it. `npm run atlas:build` regenerates both files, and `npm run verify:atlas` fails when either is stale, including after a new receipt.

**Styling.** `app/atlas/atlas.css` builds on the connected-workspace map classes (`mn-*`, `ms-*`), so existing screens keep their look. Below 1000px the Connect view stacks; the map keeps its List mode.

**Known limits**

- The client bundle includes the generated graph (about 370 KB before compression).
- Pack notes were already shipped through pack metadata and are hidden in the customer view, but not removed from the bundle.
- In User `/app`, without a saved business, selections and "already in place" marks stay in session storage. In Admin with a business they are saved to the Business Case (M3).

## Business Case (implemented, M3)

One persisted case per business per workspace (migration `0080_business_cases`). It is the record the engine steps write to; the Atlas reads its selection.

**Records**

- `business_cases`: selection `{explicit, existing}`, runtime, direction (`visibility`, `rebuild`, `details-only` or empty), the assessment and proposal artifact ids, and for each the evidence hash and identity reference (`<research request id>@<confirmed at>`) it was recorded from. The proposal also keeps a selection fingerprint. `revision` counts accepted commands.
- `business_case_events`: one append-only receipt per accepted command (revision, command, actor, attribution `owner`/`creator`/`worker`, payload hash and payload).

**Commands** (`lib/business-case.ts`, `POST /api/business-cases`)

| Command | Needs | Writes |
|---|---|---|
| `open` | operate role, business in workspace and scope | the case at revision 1 (no-op if it exists) |
| `save-selection` | current revision; known areas only | selection, runtime, direction |
| `record-assessment` | current revision; confirmed identity | a `website-assessment` artifact against the current evidence hash |
| `record-proposal` | current revision; confirmed identity; at least one chosen area | a `module-proposal` artifact holding the Atlas full kit, price, intake fit and build preview |

The revision check and the receipt run in one atomic batch (`INSERT … WHERE changes()=1`), so a refused change leaves no receipt. Unknown fields, unknown areas, oversized input and bad attribution are refused.

**Stages** (`deriveCaseStages` in `lib/business-case-model.ts`)

| Stage | Done when | Otherwise |
|---|---|---|
| Discover | the business is saved | needs you |
| Confirm | a confirmed research request names it | needs you |
| Research | evidence claims exist | running (job queued/running) · needs you |
| Assess | a current assessment is recorded, or direction is details only | stale · needs you |
| Propose | a current proposal is recorded | stale · needs you |
| Build | never in M3 | needs you once the proposal is current |

The current stage is the first one that is not done. Recorded results turn stale on new evidence, a re-confirmed identity or (for proposals) a changed selection, runtime or "already in place" mark.

**UI**

- The Case bar shows the stages, revision and Next step for the business in focus under the Admin growth stages. Its buttons open the existing screens (research, dossier, assess, map, build review). It can open the case and choose details only.
- In Admin with a business, the module workspace opens the case, adopts its selection, autosaves through a queue, records assessments and saves proposals.
- Both surfaces refresh from one `growth-case-changed` browser event. Each ignores its own changes.

## Roadmap (proposed unless marked)

| Milestone | Scope | Test pair | State |
|---|---|---|---|
| M0 | Merge `codex/connected-module-workspace` into `main` on GitHub; baseline checks | — | Local baseline passed; the GitHub merge is still open |
| M1 | Atlas graph, query API, freshness check | `atlas-graph` | Implemented, locally verified |
| M2 | Shared Atlas workspace (Map / Connect / Packs / build kit / Plan) replacing `ModuleNodeMap` in `/app`, `/admin`, project maps and the customer scope map | `atlas-workspace` | Implemented, locally verified |
| M3 | Business Case record (migration `0080`), Case bar stepper, persisted proposals | `business-case` | Implemented, locally verified |
| M4 | Resumable category sweep in the collector, with honest coverage and a batch confirmation queue | `discovery-sweep` | Proposed |
| M5 | Evidence-cited proposals (observed / supplied / inferred / unavailable) | `evidence-proposal` | Proposed |
| M6 | Engine command registry, plus a read-only MCP at `/api/mcp` with scopes `atlas:read`/`cases:read` | `engine-mcp-read` | Proposed |
| M7 | `BuildSpec` contract for the website builder; receptionist readiness | `build-spec` | Proposed |

**Rules for M4–M7:**

- **Discovery coverage** is always "accessible listings", never "all businesses".
- **MCP write tools** need a later plan with policy approvals.
- **Priced intake** keeps its 12-selection limit.
- **Validation:** real hosts, providers and client acceptance remain separate gates.

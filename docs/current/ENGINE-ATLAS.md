# Engine, Atlas and Business Case

Updated: 30 November 2026. Branch `feature/engine-atlas`, built on `codex/connected-module-workspace`.

This guide covers the plan to turn Growth OS into one connected engine:

- **Discover → Confirm → Research → Assess → Propose → Build**
- one **Business Case** record;
- one generated **Atlas graph** for every map, recommendation and build preview;
- one **Engine command layer**, shared by the UI, `/api/v1` and a read-only MCP endpoint.

The website builder and the AI receptionist will later plug into the same graph and command layer.

Only **M1 (Atlas graph)** is implemented. M2–M7 below are proposed work. Do not describe them as existing functionality.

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

## Roadmap (proposed unless marked)

| Milestone | Scope | Test pair | State |
|---|---|---|---|
| M0 | Merge `codex/connected-module-workspace` into `main` on GitHub; baseline checks | — | Local baseline passed; the GitHub merge is still open |
| M1 | Atlas graph, query API, freshness check | `atlas-graph` | Implemented, locally verified |
| M2 | Shared Atlas UI (Map / Connect / Packs / Build / Plan) replacing `ModuleNodeMap` in `/app` and `/admin` | `atlas-workspace` | Proposed |
| M3 | Business Case record (migration `0080`), Case bar stepper, persisted proposals | `business-case` | Proposed |
| M4 | Resumable category sweep in the collector, with honest coverage and a batch confirmation queue | `discovery-sweep` | Proposed |
| M5 | Evidence-cited proposals (observed / supplied / inferred / unavailable) | `evidence-proposal` | Proposed |
| M6 | Engine command registry, plus a read-only MCP at `/api/mcp` with scopes `atlas:read`/`cases:read` | `engine-mcp-read` | Proposed |
| M7 | `BuildSpec` contract for the website builder; receptionist readiness | `build-spec` | Proposed |

**Rules for M2–M7:**

- **Discovery coverage** is always "accessible listings", never "all businesses".
- **MCP write tools** need a later plan with policy approvals.
- **Priced intake** keeps its 12-selection limit.
- **Validation:** real hosts, providers and client acceptance remain separate gates.

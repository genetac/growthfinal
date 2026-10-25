/* RC40 — Growth OS unified runtime: the facade that wires RC36 (OIL) + RC37
   (Source Reach, Research Orchestrator) + RC38 (Evidence Graph, Market Memory)
   + RC39 (Experiments, Learning) into ONE closed loop, plus the RC40-only
   pieces: workspaces (tenant boundary), the artifact store, and the merged
   agent tool surface with MCP.

   Agent policy (blueprint §31–§34):
   - new tool namespaces: source.*, research.*, evidence.*, market.*,
     experiment.*, learning.*, artifact.*, workspace.*, growthos.*;
   - every mutating tool goes through the approval gate; external mutations and
     canonical-state mutations require L3;
   - new-tool approvals EXPIRE and can only be granted by an operator actor —
     approvals cannot be forged by agents (§66);
   - PERMANENTLY_BLOCKED list is checked before anything else, so destructive
     operations are unreachable at every autonomy level;
   - MCP transport routes through the same policy — the wire format can never
     bypass it (§66).

   Secrets (§51/§66): the runtime exposes a secrets vault ONLY when loaded in a
   Node-like environment; a browser runtime gets null, so a page-context
   compromise cannot read server-side credential material. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();
  const arr = v => Array.isArray(v) ? v : [];
  const iso = now => new Date(now()).toISOString();

  const REQUIRED = {
    store: 'ScoutGrowthStoreV3700', ledger: 'ScoutGrowthLedgerV3700',
    reach: 'ScoutSourceReachV3700', research: 'ScoutResearchV3700',
    evidence: 'ScoutEvidenceGraphV3800', market: 'ScoutMarketMemoryV3800',
    experiments: 'ScoutExperimentV3900', learning: 'ScoutLearningV3900',
    oilAgent: 'ScoutOilAgentV3600', oilCore: 'ScoutOilCoreV3600',
    oilAnalytics: 'ScoutOilAnalyticsV3600', oilCrm: 'ScoutOilCrmV3600',
    oilScheduler: 'ScoutOilSchedulerV3600', oilOutreach: 'ScoutOilOutreachV3600'
  };

  const LEVEL_RANK = Object.freeze({ L0: 0, L1: 1, L2: 2, L3: 3, L4: 4, L5: 5 });
  const AUTONOMY_LEVELS = Object.freeze({
    L0: 'OBSERVE', L1: 'RECOMMEND', L2: 'PREPARE', L3: 'EXECUTE_WITH_APPROVAL', L4: 'POLICY_AUTONOMOUS', L5: 'AUTONOMOUS'
  });

  const PERMANENTLY_BLOCKED = Object.freeze([
    'evidence.rewrite', 'experiment.rewrite_frozen_node', 'market.forget', 'ledger.rewrite'
  ]);

  const DEFAULT_POLICY = Object.freeze({
    maxAutonomyLevel: 'L3',
    blockedTools: [],
    autoApproveTools: [],
    requireApprovalForMutations: true,
    approvalTtlMs: 15 * 60 * 1000
  });

  const isNodeLike = () => typeof process === 'object' && !!(process && process.versions && process.versions.node);

  /* =========================== workspaces =========================== */

  function createWorkspaceService({ store, ledger, now = () => Date.now(), idFactory }) {
    let nextId = idFactory || ((p) => p + '_' + Date.now().toString(36));
    function createWorkspace(input = {}) {
      const name = t(input.name);
      if (!name) throw new Error('createWorkspace: name is required');
      const id = input.id || nextId('ws');
      if (store.get('workspaces', id)) throw new Error(`createWorkspace: workspace ${id} already exists`);
      const workspace = { id, name, businessIds: [], createdAt: iso(now), settings: input.settings || {} };
      store.put('workspaces', workspace);
      ledger.append({
        type: 'workspace_created', entityType: 'workspace', entityId: id,
        reason: `Workspace created: ${name}.`, payload: { name }
      });
      return store.get('workspaces', id);
    }
    function attachBusiness(workspaceId, businessId, input = {}) {
      const ws = store.get('workspaces', t(workspaceId));
      if (!ws) throw new Error(`attachBusiness: workspace ${workspaceId} not found`);
      const b = store.get('businesses', t(businessId));
      if (!b) throw new Error(`attachBusiness: business ${businessId} not found`);
      const other = store.list('workspaces', w => w.businessIds.includes(businessId) && w.id !== ws.id)[0];
      if (other) throw new Error(`attachBusiness: business ${businessId} already belongs to workspace ${other.id}`);
      if (!ws.businessIds.includes(businessId)) ws.businessIds.push(businessId);
      store.put('workspaces', ws);
      ledger.append({
        type: 'workspace_business_attached', entityType: 'workspace', entityId: ws.id, businessId,
        actor: input.actor, reason: t(input.reason) || `Business ${businessId} attached to workspace ${ws.name}.`,
        payload: { businessId }
      });
      return store.get('workspaces', ws.id);
    }
    /* The tenant guard used by every tool that touches business data (§50). */
    function assertBusiness(workspaceId, businessId) {
      const ws = store.get('workspaces', t(workspaceId));
      if (!ws) throw new Error(`TENANT_VIOLATION: workspace ${t(workspaceId)} not found`);
      if (!ws.businessIds.includes(t(businessId))) {
        throw new Error(`TENANT_VIOLATION: business ${t(businessId)} does not belong to workspace ${ws.id}`);
      }
      return true;
    }
    function assertEntity(workspaceId, entity) {
      if (!entity || entity.workspaceId !== t(workspaceId)) {
        throw new Error(`TENANT_VIOLATION: entity ${entity ? entity.id : '(missing)'} does not belong to workspace ${t(workspaceId)}`);
      }
      return true;
    }
    return Object.freeze({ createWorkspace, attachBusiness, assertBusiness, assertEntity });
  }

  /* =========================== artifacts (§47) =========================== */

  function createArtifactService({ store, ledger, now = () => Date.now(), idFactory, workspaces }) {
    let nextId = idFactory || ((p) => p + '_' + Date.now().toString(36));
    const CATEGORIES = Object.freeze(['snapshots', 'evidence', 'research', 'competitors', 'opportunities', 'plans', 'experiments', 'reports', 'implementation', 'verification']);
    function store2(input = {}) {
      const workspaceId = t(input.workspaceId);
      const businessId = t(input.businessId);
      workspaces.assertBusiness(workspaceId, businessId);
      const category = CATEGORIES.includes(input.category) ? input.category : null;
      if (!category) throw new Error(`store: category must be one of ${CATEGORIES.join('|')}`);
      const name = t(input.name) || 'artifact';
      const path = input.path && t(input.path).startsWith('/business/')
        ? t(input.path)
        : `/business/${businessId}/${category}/${name}`;
      const id = input.id || nextId('art');
      const artifact = {
        id, workspaceId, businessId, path, category,
        contentType: t(input.contentType) || 'application/json',
        content: input.content === undefined ? null : input.content,
        createdAt: iso(now), createdBy: input.actor || { type: 'engine', id: 'scout' }
      };
      store.put('artifacts', artifact);
      ledger.append({
        type: 'artifact_stored', entityType: 'artifact', entityId: id, businessId,
        actor: artifact.createdBy, evidenceRefs: arr(input.evidenceRefs).map(t),
        reason: `Artifact stored at ${path}.`, payload: { path, contentType: artifact.contentType }
      });
      return store.get('artifacts', id);
    }
    function get(pathOrId, { workspaceId } = {}) {
      let artifact = store.get('artifacts', t(pathOrId));
      if (!artifact) artifact = store.list('artifacts', a => a.path === t(pathOrId))[0] || null;
      if (!artifact) return null;
      if (workspaceId) workspaces.assertEntity(workspaceId, artifact);
      return artifact;
    }
    return Object.freeze({ CATEGORIES, store: store2, get });
  }

  /* =========================== the merged agent =========================== */

  function buildGrowthOsTools() {
    const TOOLS = [];
    const tool = (def) => TOOLS.push(def);

    /* --- workspace --- */
    tool({
      name: 'workspace.create', description: 'Create a workspace (tenant boundary).',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      handler: (i, env) => ({ status: 'OK', workspace: env.workspaces.createWorkspace(i) })
    });
    tool({
      name: 'workspace.attach_business', description: 'Attach a registered business to a workspace.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, reason: { type: 'string' } }, required: ['workspaceId', 'businessId'] },
      handler: (i, env) => ({ status: 'OK', workspace: env.workspaces.attachBusiness(i.workspaceId, i.businessId, { actor: i.actor, reason: i.reason }) })
    });

    /* --- source --- */
    tool({
      name: 'source.health', description: 'Real probe of every registered source adapter (registered != healthy).',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: {} },
      handler: (i, env) => ({ status: 'OK', health: env.sourceReach.probeAll({}) })
    });
    tool({
      name: 'source.fetch', description: 'One capability-routed source request through Source Reach (records normalized observations only).',
      autonomyLevel: 'L3', mutates: true,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, capability: { type: 'string' }, source: { type: 'string' }, query: { type: 'string' }, url: { type: 'string' } }, required: ['workspaceId', 'capability'] },
      handler: (i, env) => {
        const res = env.sourceReach.fetch(i, {});
        const summary = res.status === 'OK'
          ? { status: 'OK', adapterId: res.adapterId, observationCount: res.observations.length, duplicates: res.duplicates || 0, degradedProvenance: !!res.degradedProvenance, observationIds: res.observations.map(o => o.id) }
          : res;
        return summary;
      }
    });

    /* --- research --- */
    tool({
      name: 'research.create_mission', description: 'Create a bounded research mission for a business.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, goal: { type: 'string' }, difficulty: { type: 'number' }, businessContext: { type: 'object' } }, required: ['workspaceId', 'businessId', 'goal'] },
      handler: (i, env) => {
        env.workspaces.assertBusiness(i.workspaceId, i.businessId);
        return { status: 'OK', mission: env.research.createMission(i) };
      }
    });
    tool({
      name: 'research.plan_mission', description: 'Plan relevant facets and branches for a mission.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { missionId: { type: 'string' }, facets: { type: 'array' }, businessContext: { type: 'object' } }, required: ['missionId'] },
      handler: (i, env) => {
        const mission = env.store.get('researchMissions', t(i.missionId));
        if (!mission) return { status: 'NOT_FOUND', reason: 'mission not found' };
        return { status: 'OK', plan: env.research.planMission(mission.id, { facets: i.facets, businessContext: i.businessContext }) };
      }
    });
    tool({
      name: 'research.run_mission', description: 'Run all planned branches (bounded rounds, follow-ups target gaps).',
      autonomyLevel: 'L3', mutates: true,
      inputSchema: { type: 'object', properties: { missionId: { type: 'string' } }, required: ['missionId'] },
      handler: (i, env) => {
        const mission = env.store.get('researchMissions', t(i.missionId));
        if (!mission) return { status: 'NOT_FOUND', reason: 'mission not found' };
        const result = env.research.runMission(mission.id, {});
        for (const b of env.store.list('researchBranches', br => br.missionId === mission.id)) {
          env.learning.recordResearchRoute({ facet: b.facet, sources: b.allowedSources, answered: b.status === 'COMPLETE', businessId: mission.businessId, workspaceId: mission.workspaceId });
        }
        return { status: 'OK', ...result };
      }
    });
    tool({
      name: 'research.record_finding', description: 'Record an evidence-mapped finding (or an explicitly labeled inference).',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { missionId: { type: 'string' }, branchId: { type: 'string' }, statement: { type: 'string' }, evidenceRefs: { type: 'array' }, inference: { type: 'boolean' }, confidence: { type: 'number' } }, required: ['missionId', 'branchId', 'statement'] },
      handler: (i, env) => ({ status: 'OK', finding: env.research.recordFinding(i) })
    });
    tool({
      name: 'research.synthesize', description: 'Produce the structured synthesis for a mission.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { missionId: { type: 'string' }, acceptConflicts: { type: 'boolean' } }, required: ['missionId'] },
      handler: (i, env) => ({ status: 'OK', synthesis: env.research.synthesize(t(i.missionId), { acceptConflicts: i.acceptConflicts }) })
    });

    /* --- evidence + twin --- */
    tool({
      name: 'evidence.ingest_observation', description: 'Turn a source observation into evidence (idempotent, freshness computed).',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { observationId: { type: 'string' } }, required: ['observationId'] },
      handler: (i, env) => {
        const observation = env.store.get('sourceObservations', t(i.observationId));
        if (!observation) return { status: 'NOT_FOUND', reason: 'observation not found' };
        const res = env.evidenceGraph.ingestObservation({ id: observation.id });
        return { status: 'OK', evidenceId: res.evidence.id, duplicate: res.duplicate, freshness: res.evidence.freshness };
      }
    });
    tool({
      name: 'evidence.add_claim', description: 'Create a claim (origin OBSERVED or INFERRED — inference is labeled, never fact).',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, subject: { type: 'string' }, predicate: { type: 'string' }, value: {}, origin: { type: 'string' }, confidence: { type: 'number' }, reason: { type: 'string' } }, required: ['workspaceId', 'businessId', 'subject', 'predicate'] },
      handler: (i, env) => {
        env.workspaces.assertBusiness(i.workspaceId, i.businessId);
        return { status: 'OK', claim: env.evidenceGraph.addClaim(i) };
      }
    });
    tool({
      name: 'evidence.link', description: 'Link evidence to a claim (SUPPORTS | CONTRADICTS | CONTEXT).',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { claimId: { type: 'string' }, evidenceId: { type: 'string' }, relation: { type: 'string' } }, required: ['claimId', 'evidenceId', 'relation'] },
      handler: (i, env) => {
        const res = env.evidenceGraph.link(i);
        return { status: 'OK', claimState: res.claim?.state ?? null, duplicate: res.duplicate === true };
      }
    });
    tool({
      name: 'evidence.promote_to_twin', description: 'Promote a validated claim into the Business Digital Twin (guarded: support, conflict, freshness; tenant checked).',
      autonomyLevel: 'L3', mutates: true,
      inputSchema: { type: 'object', properties: { claimId: { type: 'string' }, workspaceId: { type: 'string' } }, required: ['claimId'] },
      handler: (i, env) => {
        const claim = env.store.get('claims', t(i.claimId));
        if (!claim) return { status: 'NOT_FOUND', reason: 'claim not found' };
        if (i.workspaceId) env.workspaces.assertEntity(t(i.workspaceId), claim);
        return env.evidenceGraph.promoteToTwin({ claimId: t(i.claimId), actor: i.actor });
      }
    });
    tool({
      name: 'evidence.query', description: 'Query evidence by business/subject/predicate/freshness.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, subject: { type: 'string' }, predicate: { type: 'string' }, freshness: { type: 'string' } } },
      handler: (i, env) => ({ status: 'OK', evidence: env.evidenceGraph.queryEvidence(i) })
    });
    tool({
      name: 'evidence.get_claim_support', description: 'Claim with its supports/contradicts/context evidence.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { claimId: { type: 'string' } }, required: ['claimId'] },
      handler: (i, env) => ({ status: 'OK', ...env.evidenceGraph.getClaimSupport(t(i.claimId)) })
    });
    tool({
      name: 'business.get_digital_twin', description: 'The evidence-backed Digital Twin with per-field provenance.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' } }, required: ['workspaceId', 'businessId'] },
      handler: (i, env) => {
        env.workspaces.assertBusiness(i.workspaceId, i.businessId);
        return { status: 'OK', twin: env.evidenceGraph.getTwin(t(i.businessId), { workspaceId: t(i.workspaceId) }) };
      }
    });

    /* --- market --- */
    tool({
      name: 'market.register_competitor', description: 'Register a competitor with evidence (never invented).',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, name: { type: 'string' }, domain: { type: 'string' }, evidenceRefs: { type: 'array' } }, required: ['workspaceId', 'businessId', 'name', 'evidenceRefs'] },
      handler: (i, env) => {
        env.workspaces.assertBusiness(i.workspaceId, i.businessId);
        return { status: 'OK', competitor: env.marketMemory.registerCompetitor(i) };
      }
    });
    tool({
      name: 'market.snapshot', description: 'Record a measured market snapshot for a business.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, metrics: { type: 'object' }, competitorIds: { type: 'array' }, evidenceRefs: { type: 'array' } }, required: ['workspaceId', 'businessId', 'metrics'] },
      handler: (i, env) => {
        env.workspaces.assertBusiness(i.workspaceId, i.businessId);
        return { status: 'OK', snapshot: env.marketMemory.snapshotMarket(i) };
      }
    });
    tool({
      name: 'market.detect_deltas', description: 'Pure delta detection between two market snapshots.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { fromSnapshotId: { type: 'string' }, toSnapshotId: { type: 'string' } }, required: ['fromSnapshotId', 'toSnapshotId'] },
      handler: (i, env) => {
        const from = env.store.get('marketSnapshots', t(i.fromSnapshotId));
        const to = env.store.get('marketSnapshots', t(i.toSnapshotId));
        if (!from || !to) return { status: 'NOT_FOUND', reason: 'both snapshots must exist' };
        return { status: 'OK', deltas: env.marketMemory.detectMarketDeltas(from, to) };
      }
    });
    tool({
      name: 'market.record_events', description: 'Persist detected market events into Market Memory.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { events: { type: 'array' }, workspaceId: { type: 'string' }, evidenceRefs: { type: 'array' } }, required: ['events'] },
      handler: (i, env) => ({ status: 'OK', recorded: env.marketMemory.recordMarketEvents(i.events || [], { workspaceId: i.workspaceId, evidenceRefs: i.evidenceRefs }).length })
    });
    tool({
      name: 'market.get_memory', description: 'Query Market Memory for a business.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, types: { type: 'array' } }, required: ['workspaceId', 'businessId'] },
      handler: (i, env) => {
        env.workspaces.assertBusiness(i.workspaceId, i.businessId);
        return { status: 'OK', memory: env.marketMemory.queryMarketMemory({ businessId: t(i.businessId), types: i.types }) };
      }
    });

    /* --- experiments --- */
    tool({
      name: 'experiment.create', description: 'Create a growth experiment with its measurement contract.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, name: { type: 'string' }, hypothesis: { type: 'string' }, metrics: { type: 'array' }, successCriteria: { type: 'array' }, missingDataPolicy: { type: 'string' }, measurementWindow: { type: 'object' }, dataSources: { type: 'array' } }, required: ['workspaceId', 'businessId', 'name', 'metrics'] },
      handler: (i, env) => {
        env.workspaces.assertBusiness(i.workspaceId, i.businessId);
        return { status: 'OK', experiment: env.experiments.createExperiment(i) };
      }
    });
    tool({
      name: 'experiment.add_node', description: 'Add a variant node (optionally branching from a frozen parent).',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { experimentId: { type: 'string' }, parentId: { type: 'string' }, hypothesis: { type: 'string' }, changeSet: { type: 'object' } }, required: ['experimentId', 'hypothesis'] },
      handler: (i, env) => {
        const res = env.experiments.addNode(i);
        return { status: 'OK', node: res.node, warnings: res.warnings };
      }
    });
    tool({
      name: 'experiment.start_node', description: 'Start a node and capture its baseline.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { nodeId: { type: 'string' }, baseline: { type: 'object' } }, required: ['nodeId'] },
      handler: (i, env) => ({ status: 'OK', node: env.experiments.startNode(t(i.nodeId), { baseline: i.baseline }) })
    });
    tool({
      name: 'experiment.record_result', description: 'Record measured results for a node per its measurement contract.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { nodeId: { type: 'string' }, values: { type: 'object' }, evidenceRefs: { type: 'array' } }, required: ['nodeId', 'values'] },
      handler: (i, env) => ({ status: 'OK', result: env.experiments.recordNodeResult(t(i.nodeId), { values: i.values, evidenceRefs: i.evidenceRefs }) })
    });
    tool({
      name: 'experiment.promote_winner', description: 'Promote a frozen node to winner (operator decision, reason required).',
      autonomyLevel: 'L3', mutates: true,
      inputSchema: { type: 'object', properties: { nodeId: { type: 'string' }, reason: { type: 'string' }, override: { type: 'boolean' } }, required: ['nodeId', 'reason'] },
      handler: (i, env) => ({ status: 'OK', experiment: env.experiments.promoteWinner(t(i.nodeId), i) })
    });
    tool({
      name: 'experiment.get_tree', description: 'Full experiment tree with lineage and winners.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { experimentId: { type: 'string' } }, required: ['experimentId'] },
      handler: (i, env) => ({ status: 'OK', tree: env.experiments.getTree(t(i.experimentId)) })
    });

    /* --- learning --- */
    tool({
      name: 'learning.get_priors', description: 'What was learned (rates stay null until sampled).',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { kind: { type: 'string' }, key: { type: 'string' } }, required: ['kind', 'key'] },
      handler: (i, env) => ({ status: 'OK', prior: env.learning.getPrior(t(i.kind), t(i.key)) })
    });
    tool({
      name: 'learning.suggest_next_research', description: 'Propose the next research mission from real uncertainty.',
      autonomyLevel: 'L1', mutates: false,
      inputSchema: { type: 'object', properties: { businessId: { type: 'string' } }, required: ['businessId'] },
      handler: (i, env) => ({ status: 'OK', ...env.learning.suggestNextResearch(t(i.businessId)) })
    });
    tool({
      name: 'learning.record_source_outcome', description: 'Feed a source adapter success/failure into learning.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { adapterId: { type: 'string' }, success: { type: 'boolean' }, requestOutcome: { type: 'string' }, workspaceId: { type: 'string' } }, required: ['adapterId', 'success'] },
      handler: (i, env) => ({ status: 'OK', record: env.learning.recordSourceOutcome(i) })
    });

    /* --- artifacts --- */
    tool({
      name: 'artifact.store', description: 'Store an artifact under /business/{id}/{category}/.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, category: { type: 'string' }, name: { type: 'string' }, content: {}, contentType: { type: 'string' }, evidenceRefs: { type: 'array' } }, required: ['workspaceId', 'businessId', 'category'] },
      handler: (i, env) => ({ status: 'OK', artifact: env.artifacts.store(i) })
    });
    tool({
      name: 'artifact.get', description: 'Read an artifact (tenant checked).',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { pathOrId: { type: 'string' }, workspaceId: { type: 'string' } }, required: ['pathOrId'] },
      handler: (i, env) => {
        const artifact = env.artifacts.get(t(i.pathOrId), { workspaceId: t(i.workspaceId) });
        return artifact ? { status: 'OK', artifact } : { status: 'NOT_FOUND' };
      }
    });

    /* --- CSI-12 agent-tool extension --- */
    /* --- CSI-12 Content & Sales Intelligence agent tools --- */
    const csi12 = globalThis.ScoutContentIntelligenceV4120;
    if (csi12 && Array.isArray(csi12.TOOLS)) for (const extensionTool of csi12.TOOLS) tool(extensionTool);

    /* --- system --- */
    tool({
      name: 'growthos.status', description: 'Runtime composition and honesty snapshot.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: {} },
      handler: (i, env) => ({
        status: 'OK',
        version: 'rc40-growth-os-v1',
        services: ['store', 'ledger', 'core', 'crm', 'analytics', 'scheduler', 'outreach', 'sourceReach', 'research', 'evidenceGraph', 'marketMemory', 'experiments', 'learning', 'workspaces', 'artifacts', ...(globalThis.ScoutContentIntelligenceV4120 ? ['contentIntelligenceAgentTools'] : []), 'agent'],
        collections: env.store.collections.length,
        ledgerEvents: env.store.count('ledgerEvents'),
        secretsAvailableInThisRuntime: !!env.secrets
      })
    });

    return Object.freeze(TOOLS.map(x => Object.freeze({ ...x })));
  }

  const GROWTH_OS_TOOLS = buildGrowthOsTools();

  /* The merged agent: routes new-namespace tools through the RC40 policy
     pipeline (permanent blocklist first), delegates everything else to the
     RC36 agent unchanged. */
  function createGrowthOsAgent(deps) {
    const {
      rc36Agent, store, ledger, core, workspaces, artifacts,
      sourceReach, research, researchFacade, evidenceGraph, marketMemory, experiments, learning, hooks = {},
      now = () => Date.now(), idFactory, policy: givenPolicy = {}
    } = deps || {};
    if (!rc36Agent || !store || !ledger) throw new Error('createGrowthOsAgent: rc36Agent, store and ledger are required');
    let policy = { ...DEFAULT_POLICY, ...givenPolicy };
    const byName = new Map(GROWTH_OS_TOOLS.map(x => [x.name, x]));
    /* Routing rule: the RC40 catalog takes precedence; every other name
       (including all RC36 tools) delegates to the frozen RC36 agent unchanged. */
    const isNew = (name) => byName.has(String(name));
    let nextToolCallId = 0;

    const env = () => ({
      store, ledger, core, workspaces, artifacts,
      sourceReach, research, researchFacade, evidenceGraph, marketMemory, experiments, learning, hooks,
      policy, secrets: deps.secrets || null
    });

    function recordToolCall(entry) { store.put('toolCalls', entry); return entry; }

    function invoke(name, input = {}, opts = {}) {
      /* The permanent blocklist is checked BEFORE everything else (§66). */
      if (PERMANENTLY_BLOCKED.includes(name) || rc36Agent.PERMANENTLY_BLOCKED.includes(name)) {
        ledger.append({ type: 'tool_blocked', entityType: 'agent_tool', entityId: name, reason: 'PERMANENTLY_BLOCKED: destructive operations are blocked at every autonomy level.', payload: { name } });
        return { status: 'BLOCKED', reason: `${name} is permanently blocked — destructive production operations never run autonomously` };
      }
      if (!isNew(name)) return rc36Agent.invoke(name, input, opts);
      const tl = byName.get(name);
      if (!tl) return { status: 'UNKNOWN_TOOL', reason: `no tool named ${name}` };
      if (policy.blockedTools.includes(name)) {
        ledger.append({ type: 'tool_blocked', entityType: 'agent_tool', entityId: name, reason: 'OPERATOR_BLOCKED by policy.', payload: { name } });
        return { status: 'BLOCKED', reason: `${name} is blocked by operator policy` };
      }
      if (LEVEL_RANK[tl.autonomyLevel] > LEVEL_RANK[policy.maxAutonomyLevel]) {
        ledger.append({ type: 'tool_blocked', entityType: 'agent_tool', entityId: name, reason: `AUTONOMY_EXCEEDED: tool requires ${tl.autonomyLevel}, policy allows ${policy.maxAutonomyLevel}.`, payload: { name, required: tl.autonomyLevel, allowed: policy.maxAutonomyLevel } });
        return { status: 'BLOCKED', reason: `tool requires ${tl.autonomyLevel} but policy allows ${policy.maxAutonomyLevel}` };
      }
      const needsApproval = tl.mutates && policy.requireApprovalForMutations
        && !policy.autoApproveTools.includes(name) && !opts.preApprovalId;
      if (needsApproval) {
        const approval = core.requestApproval({
          kind: 'agent_tool_call', refType: 'agent_tool', refId: name,
          summary: `Approve ${name} (autonomy ${tl.autonomyLevel}, mutating)`,
          payload: { toolName: name, input, expiresAt: new Date(now() + (policy.approvalTtlMs || DEFAULT_POLICY.approvalTtlMs)).toISOString() },
          requestedBy: opts.actor || { type: 'agent', id: 'growth-agent' }
        });
        recordToolCall({ id: 'gtc_' + (++nextToolCallId), toolName: name, input, at: iso(now), status: 'PENDING_APPROVAL', approvalId: approval.id });
        ledger.append({ type: 'tool_blocked', entityType: 'agent_tool', entityId: name, reason: `Awaiting human approval for mutating tool ${name}.`, payload: { name, approvalId: approval.id } });
        return { status: 'PENDING_APPROVAL', approvalId: approval.id, tool: name, wouldDo: { description: tl.description, autonomyLevel: tl.autonomyLevel, input } };
      }
      let result;
      try {
        result = tl.handler(input, env());
      } catch (e) {
        recordToolCall({ id: 'gtc_' + (++nextToolCallId), toolName: name, input, at: iso(now), status: 'ERROR', error: String(e?.message || e) });
        ledger.append({ type: 'tool_failed', entityType: 'agent_tool', entityId: name, reason: String(e?.message || e), payload: { name } });
        return { status: 'ERROR', reason: String(e?.message || e) };
      }
      recordToolCall({ id: 'gtc_' + (++nextToolCallId), toolName: name, input, at: iso(now), status: result?.status || 'OK', result });
      ledger.append({
        type: 'tool_invoked', entityType: 'agent_tool_call', entityId: name,
        reason: `${name} -> ${result?.status || 'OK'}`, payload: { name, status: result?.status || 'OK' }
      });
      return result;
    }

    /* New-tool approvals: operator-only, expiring, single-use (§34/§66). */
    function approveToolCall(approvalId, input = {}) {
      const approval = store.get('approvals', approvalId);
      if (!approval || approval.kind !== 'agent_tool_call') return rc36Agent.approveToolCall(approvalId, input);
      if (approval.status !== 'PENDING') return { status: 'ERROR', reason: `approval is ${approval.status}` };
      const actor = input.actor || { type: 'operator', id: 'operator' };
      if (actor.type !== 'operator') {
        ledger.append({ type: 'tool_blocked', entityType: 'approval', entityId: approvalId, actor, reason: 'FORGED_APPROVAL_ATTEMPT: only an operator actor may grant approvals.', payload: { approvalId } });
        return { status: 'BLOCKED', reason: 'approvals cannot be forged — only operator actors grant them' };
      }
      const expiresAt = approval.payload?.expiresAt ? Date.parse(approval.payload.expiresAt) : null;
      if (expiresAt != null && isFinite(expiresAt) && now() > expiresAt) {
        approval.status = 'EXPIRED';
        approval.decidedAt = iso(now);
        store.put('approvals', approval);
        ledger.append({ type: 'tool_blocked', entityType: 'approval', entityId: approvalId, reason: 'Approval expired before it was granted.', payload: { approvalId, expiredAt: approval.payload.expiresAt } });
        return { status: 'EXPIRED', approvalId, reason: 'approval window elapsed — request a fresh approval' };
      }
      const { toolName, input: toolInput } = approval.payload || {};
      core.grantApproval(approvalId, { actor, note: input.note });
      ledger.append({ type: 'tool_approved', entityType: 'agent_tool', entityId: toolName, actor, reason: input.note || `Operator approved ${toolName}.`, payload: { name: toolName, approvalId } });
      const result = invoke(toolName, toolInput, { actor, preApprovalId: approvalId });
      return { status: 'EXECUTED', tool: toolName, approvalId, result };
    }

    function rejectToolCall(approvalId, input = {}) {
      const approval = store.get('approvals', approvalId);
      if (!approval || approval.kind !== 'agent_tool_call') return rc36Agent.rejectToolCall(approvalId, input);
      if (!t(input.reason)) return { status: 'ERROR', reason: 'a rejection reason is required' };
      core.rejectApproval(approvalId, { actor: input.actor || { type: 'operator', id: 'operator' }, reason: input.reason });
      return { status: 'REJECTED', approvalId };
    }

    function setPolicy(input = {}) {
      const actor = input.actor || {};
      if (actor.type !== 'operator') return { status: 'BLOCKED', reason: 'only an operator may change the autonomy policy' };
      if (!t(input.reason)) return { status: 'BLOCKED', reason: 'a policy change requires a reason' };
      const patch = {};
      if (input.patch?.maxAutonomyLevel && LEVEL_RANK[input.patch.maxAutonomyLevel] !== undefined) patch.maxAutonomyLevel = input.patch.maxAutonomyLevel;
      if (Array.isArray(input.patch?.blockedTools)) patch.blockedTools = input.patch.blockedTools.map(String);
      if (Array.isArray(input.patch?.autoApproveTools)) patch.autoApproveTools = input.patch.autoApproveTools.map(String);
      if (typeof input.patch?.requireApprovalForMutations === 'boolean') patch.requireApprovalForMutations = input.patch.requireApprovalForMutations;
      if (Number.isFinite(input.patch?.approvalTtlMs)) patch.approvalTtlMs = input.patch.approvalTtlMs;
      if (!Object.keys(patch).length) return { status: 'ERROR', reason: 'no recognized policy fields in patch' };
      policy = { ...policy, ...patch };
      ledger.append({ type: 'policy_changed', entityType: 'policy', entityId: 'agent-policy', actor, reason: t(input.reason), payload: patch });
      return { status: 'OK', policy: { ...policy } };
    }

    /* MCP over the MERGED catalog; the wire cannot bypass policy (§66). */
    const mcp = {
      protocolVersion: '2024-11-05',
      listTools() {
        const rc36 = rc36Agent.mcp.listTools();
        return {
          protocolVersion: mcp.protocolVersion,
          capabilities: { tools: {} },
          tools: [...rc36.tools, ...GROWTH_OS_TOOLS.map(tl => ({ name: tl.name, description: tl.description, inputSchema: tl.inputSchema }))]
        };
      },
      call(name, args, opts) { return invoke(name, args || {}, opts); },
      handle(message) {
        let msg = message;
        if (typeof message === 'string') {
          try { msg = JSON.parse(message); } catch { return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }; }
        }
        const reply = (result) => ({ jsonrpc: '2.0', id: msg?.id ?? null, result });
        const fail = (code, message) => ({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code, message } });
        if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'Invalid Request');
        if (msg.method === 'initialize') {
          return reply({ protocolVersion: mcp.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'growth-os', version: 'rc40' } });
        }
        if (msg.method === 'tools/list') return reply(mcp.listTools());
        if (msg.method === 'tools/call') {
          const name = msg.params?.name;
          const args = msg.params?.arguments || {};
          if (typeof name !== 'string') return fail(-32602, 'Invalid params: name required');
          const result = invoke(name, args, { actor: { type: 'agent', id: 'mcp-client' } });
          const isError = ['ERROR', 'BLOCKED', 'UNKNOWN_TOOL', 'NOT_FOUND'].includes(result?.status);
          return reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], isError: isError === true });
        }
        return fail(-32601, `Method not found: ${msg.method}`);
      }
    };

    return Object.freeze({
      kind: 'scout-growth-os-agent',
      version: 'rc40-growth-os-agent-v1',
      AUTONOMY_LEVELS, LEVEL_RANK, PERMANENTLY_BLOCKED,
      invoke, approveToolCall, rejectToolCall, setPolicy,
      getPolicy: () => ({ ...policy }),
      toolNames: Object.freeze([...rc36Agent.toolNames, ...GROWTH_OS_TOOLS.map(x => x.name)]),
      toolByName: (name) => (byName.has(name) ? { ...byName.get(name), handler: undefined } : rc36Agent.toolByName(name)),
      mcp
    });
  }

  /* =========================== the unified runtime =========================== */

  function createRuntime(deps = {}) {
    for (const [label, globalName] of Object.entries(REQUIRED)) {
      if (!globalThis[globalName]) throw new Error(`createRuntime: ${label} (${globalName}) is not loaded`);
    }
    const GStore = globalThis.ScoutGrowthStoreV3700;
    const GLedger = globalThis.ScoutGrowthLedgerV3700;
    const { now = () => Date.now(), idFactory, initialState, policy, hooks, registry } = deps || {};

    const store = GStore.createStore(initialState);
    const ledger = GLedger.createLedger({ store, now, idFactory });

    const analytics = globalThis.ScoutOilAnalyticsV3600.createAnalytics({ store, ledger, now });
    const core = globalThis.ScoutOilCoreV3600.createCore({ store, ledger, now, idFactory, metricRegistry: globalThis.ScoutOilAnalyticsV3600.METRICS });
    const crm = globalThis.ScoutOilCrmV3600.createCrm({ core, store, ledger, now });
    const scheduler = globalThis.ScoutOilSchedulerV3600.createScheduler({ store, ledger, now, analytics });
    const outreach = globalThis.ScoutOilOutreachV3600.createOutreach({ store, ledger, now });

    const learning = globalThis.ScoutLearningV3900.createLearning({ store, ledger, now, idFactory });
    /* Learning feeds routing: the router sees live adapter success history. */
    const liveHistoricalSuccess = (typeof Proxy === 'function')
      ? new Proxy({}, { get: (_target, key) => learning.routerHistoricalSuccess()[key] })
      : {};
    const sourceReach = globalThis.ScoutSourceReachV3700.createSourceReach({
      registry: registry || globalThis.ScoutSourceReachV3700.createRegistry(),
      store, ledger, now, idFactory, policy: deps.sourcePolicy || {}, historicalSuccess: liveHistoricalSuccess
    });
    const research = globalThis.ScoutResearchV3700.createResearch({ store, ledger, sourceReach, now, idFactory });
    const researchLifecycleHooks = hooks?.researchLifecycle || {};
    const researchFacade = globalThis.ScoutResearchFacadeV4130?.createFacade
      ? globalThis.ScoutResearchFacadeV4130.createFacade({
          research, store, ledger, now,
          getCanonicalJob: typeof researchLifecycleHooks.getCanonicalJob === 'function' ? researchLifecycleHooks.getCanonicalJob : null,
          saveCanonicalJob: typeof researchLifecycleHooks.saveCanonicalJob === 'function' ? researchLifecycleHooks.saveCanonicalJob : null,
          policy: deps.researchFacadePolicy || {}
        })
      : Object.freeze({
          kind: 'canonical-research-facade-legacy-fallback',
          version: 'legacy-direct-load-fallback',
          plan: (input = {}) => {
            const businessContext = {
              name: String(input.name || input.businessId || '').trim(),
              locality: String(input.locality || '').trim(),
              primaryUrl: String(input.primaryUrl || '').trim() || null,
              isLocalBusiness: input.isLocalBusiness !== false, wantContacts: input.wantContacts !== false,
              checkRegistry: input.checkRegistry !== false, analyzeCompetition: input.analyzeCompetition !== false,
              analyzeReputation: input.analyzeReputation !== false, analyzeCustomerLanguage: input.analyzeCustomerLanguage !== false,
              ...(input.businessContext || {})
            };
            const relevant = globalThis.ScoutResearchV3700.selectFacets(businessContext, input.facets).map(x => x.id);
            return { authority: 'ANALYTICAL_FALLBACK', relevantFacets: relevant, freshFacets: [], runFacets: relevant, canSkipMission: false, businessContext };
          },
          runCanonicalBusinessResearch: (input = {}) => {
            const out = research.runCanonicalBusinessResearch(input);
            return { ...out, authority: 'ANALYTICAL_FALLBACK', delegatedFacets: out.plannedFacets || [], skippedFreshFacets: [], boundary: 'Legacy direct-load runtime: RC37 analytical fallback; canonical platform loader should load scout-research-facade.js.' };
          },
          missionReport: (missionId) => research.missionReport(missionId)
        });
    const evidenceGraph = globalThis.ScoutEvidenceGraphV3800.createEvidenceGraph({ store, ledger, now, idFactory });
    const marketMemory = globalThis.ScoutMarketMemoryV3800.createMarketMemory({ store, ledger, now, idFactory });
    const experiments = globalThis.ScoutExperimentV3900.createExperimentEngine({ store, ledger, now, idFactory });
    const workspaces = createWorkspaceService({ store, ledger, now, idFactory });
    const artifacts = createArtifactService({ store, ledger, now, idFactory, workspaces });

    const rc36Agent = globalThis.ScoutOilAgentV3600.createAgent({ store, ledger, core, crm, analytics, scheduler, outreach, policy, hooks, now, idFactory });
    const agent = createGrowthOsAgent({
      rc36Agent, store, ledger, core, workspaces, artifacts,
      sourceReach, research, researchFacade, evidenceGraph, marketMemory, experiments, learning, hooks,
      now, idFactory, policy
    });

    const secrets = isNodeLike() ? (() => {
      const vault = Object.create(null);
      return Object.freeze({
        set: (k, v) => { vault[t(k)] = String(v); return true; },
        get: (k) => (k in vault ? vault[t(k)] : null),
        has: (k) => t(k) in vault,
        list: () => Object.keys(vault),
        environment: 'node'
      });
    })() : null;

    return Object.freeze({
      kind: 'scout-growth-os-runtime',
      version: 'rc40-growth-os-v1',
      store, ledger, core, crm, analytics, scheduler, outreach,
      sourceReach, research, researchFacade, evidenceGraph, marketMemory, experiments, learning,
      workspaces, artifacts, agent, rc36Agent, secrets,
      modelRouter: globalThis.ScoutOilModelRouterV3600,
      verifier: globalThis.ScoutOilVerifierV3600,
      verifyChain: () => ledger.verifyChain(),
      snapshot: () => store.snapshot(),
      restore: (snap) => store.restore(snap)
    });
  }

  globalThis.ScoutGrowthOsV4000 = Object.freeze({
    version: 'rc40-growth-os-v1',
    REQUIRED, AUTONOMY_LEVELS, LEVEL_RANK, PERMANENTLY_BLOCKED, DEFAULT_POLICY,
    GROWTH_OS_TOOLS,
    createWorkspaceService, createArtifactService, createGrowthOsAgent, createRuntime
  });
})();

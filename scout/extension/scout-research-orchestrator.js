/* RC37 — Research Orchestrator: the Growth OS-native structured investigation
   layer. Clean-room reimplementation of the useful discipline observed in
   OpenResearch (MIT): bounded, parallel, evidence-linked exploration where each
   direction gets its own isolated branch, every round is budgeted, and the
   synthesis is structured instead of a wall of prose. No OpenResearch source
   is copied.

   Blueprint sections implemented here:
   - §15 mission lifecycle: mission -> questions -> facets -> source plan ->
     bounded branches -> observations -> evidence -> findings -> synthesis;
   - §16 planner: run only RELEVANT facets, never ritualistically query every source;
   - §17 bounded research: difficulty-bounded follow-up rounds that must target a
     concrete information gap; identical queries are refused; silent widening refused;
   - §18 branch model with allowed sources/capabilities and request budgets;
   - §19 multi-agent policy: MAX_DELEGATION_DEPTH = 1, workers may never spawn
     workers; each worker receives mission/question/scope/allowed tools/budgets/
     definition of done/result schema;
   - §25 structured synthesis with coverage, unresolved questions and conflicts;
     every substantive finding maps to evidence or is labeled inference;
   - §37 idempotent branch execution and event emission (request-hash dedupe). */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();
  const iso = now => new Date(now()).toISOString();
  const arr = v => Array.isArray(v) ? v : [];

  const MISSION_STATUS = Object.freeze(['PLANNED', 'RUNNING', 'PARTIAL', 'EVIDENCE_READY', 'INSUFFICIENT_EVIDENCE', 'CONFLICTED', 'SYNTHESIZED', 'FAILED']);
  const BRANCH_STATUS = Object.freeze(['QUEUED', 'RUNNING', 'COMPLETE', 'PARTIAL', 'BLOCKED', 'FAILED']);
  const FOLLOWUP_ROUNDS = Object.freeze({ MIN_DIFFICULTY: 1, MAX_DIFFICULTY: 10 });

  /* §19 multi-agent topology. */
  const MAX_DELEGATION_DEPTH = 1;
  const WORKER_ROLES = Object.freeze(['researcher', 'competitor_analyst', 'technical_analyst', 'customer_intelligence_analyst']);

  /* §17 bounded follow-ups by difficulty. */
  function roundsForDifficulty(difficulty) {
    const d = Math.round(Number(difficulty) || 1);
    if (d < 1 || d > 10) throw new Error(`roundsForDifficulty: difficulty must be 1..10, got ${difficulty}`);
    if (d <= 3) return 1;       /* initial round only */
    if (d <= 7) return 2;       /* initial + 1 focused follow-up */
    return 3;                   /* initial + up to 2 focused follow-ups */
  }

  /* §16 facet catalog. relevantWhen gates which facets actually run —
     irrelevant sources are never queried (§65). */
  const FACETS = Object.freeze([
    { id: 'identity', question: 'What is the confirmed identity of this business?', capabilities: ['BUSINESS_PROFILE', 'PROFILE'], sources: ['registry', 'google-maps', 'web'], workerRole: 'researcher', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: () => true },
    { id: 'legal_registry', question: 'What legal/registry facts exist for this business?', capabilities: ['BUSINESS_PROFILE', 'HISTORICAL'], sources: ['registry'], workerRole: 'researcher', minObservations: 1, freshnessNeed: 'RECENT', relevantWhen: ctx => ctx.checkRegistry !== false },
    { id: 'decision_makers', question: 'Who are the decision makers?', capabilities: ['PEOPLE'], sources: ['linkedin', 'registry', 'web'], workerRole: 'researcher', minObservations: 1, freshnessNeed: 'RECENT', relevantWhen: ctx => !!ctx.wantContacts },
    { id: 'website', question: 'What does the business website expose and how does it perform?', capabilities: ['READ'], sources: ['web'], workerRole: 'technical_analyst', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: ctx => !!ctx.primaryUrl },
    { id: 'local_search', question: 'How does the business appear in local search?', capabilities: ['SEARCH'], sources: ['search', 'google-maps'], workerRole: 'researcher', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: ctx => ctx.isLocalBusiness !== false },
    { id: 'technical_seo', question: 'What technical SEO state does the site show?', capabilities: ['READ'], sources: ['web'], workerRole: 'technical_analyst', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: ctx => !!ctx.primaryUrl },
    { id: 'content', question: 'What content exists and what quality is it?', capabilities: ['READ'], sources: ['web'], workerRole: 'technical_analyst', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: ctx => !!ctx.primaryUrl },
    { id: 'keywords', question: 'Which keywords is the business visible for?', capabilities: ['SEARCH'], sources: ['search', 'search-console'], workerRole: 'researcher', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: ctx => !!ctx.primaryUrl || ctx.isLocalBusiness !== false },
    { id: 'competitors', question: 'Who are the visible local competitors?', capabilities: ['SEARCH', 'DISCOVER'], sources: ['search', 'google-maps', 'web'], workerRole: 'competitor_analyst', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: ctx => ctx.analyzeCompetition !== false },
    { id: 'reviews', question: 'What review volume and rating does the business have?', capabilities: ['REVIEWS'], sources: ['google-maps', 'web'], workerRole: 'researcher', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: () => true },
    { id: 'reputation', question: 'What is the business reputation across sources?', capabilities: ['REVIEWS', 'COMMENTS'], sources: ['web', 'reddit'], workerRole: 'customer_intelligence_analyst', minObservations: 1, freshnessNeed: 'RECENT', relevantWhen: ctx => ctx.analyzeReputation !== false },
    { id: 'customer_language', question: 'How do customers describe the business?', capabilities: ['COMMENTS', 'REVIEWS'], sources: ['reddit', 'web'], workerRole: 'customer_intelligence_analyst', minObservations: 1, freshnessNeed: 'RECENT', relevantWhen: ctx => ctx.analyzeCustomerLanguage !== false },
    { id: 'social_presence', question: 'Where does the business appear socially?', capabilities: ['PROFILE', 'SEARCH'], sources: ['web', 'search'], workerRole: 'researcher', minObservations: 1, freshnessNeed: 'RECENT', relevantWhen: ctx => !!ctx.primaryUrl },
    { id: 'offers', question: 'What offers and pricing are public?', capabilities: ['READ', 'PROFILE'], sources: ['web'], workerRole: 'researcher', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: ctx => !!ctx.primaryUrl },
    { id: 'conversion_path', question: 'How many interactions does a conversion take?', capabilities: ['READ'], sources: ['web'], workerRole: 'technical_analyst', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: ctx => !!ctx.primaryUrl },
    { id: 'authority', question: 'What authority signals exist (links, citations)?', capabilities: ['SEARCH', 'HISTORICAL'], sources: ['search', 'web'], workerRole: 'competitor_analyst', minObservations: 1, freshnessNeed: 'RECENT', relevantWhen: ctx => !!ctx.primaryUrl },
    { id: 'market_positioning', question: 'How is the business positioned against alternatives?', capabilities: ['SEARCH', 'READ'], sources: ['search', 'web'], workerRole: 'competitor_analyst', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: ctx => ctx.analyzeCompetition !== false },
    { id: 'commercial_opportunity', question: 'Where is the clearest commercial upside?', capabilities: ['SEARCH', 'READ'], sources: ['search', 'web'], workerRole: 'competitor_analyst', minObservations: 1, freshnessNeed: 'CURRENT', relevantWhen: ctx => ctx.analyzeCompetition !== false }
  ]);

  const facetById = (id) => FACETS.find(f => f.id === id) || null;

  /* §65: search snippets are never treated as deep-read evidence. */
  function weakestReadDepth(observations) {
    const ranks = { DISCOVER: 0, SNIPPET: 1, READ: 2 };
    let min = null;
    for (const o of observations) {
      if (!(o?.readDepth in ranks)) continue;
      if (min == null || ranks[o.readDepth] < ranks[min]) min = o.readDepth;
    }
    return min;
  }

  /* Pure conflict detection over observations (used by synthesis, §25). */
  function detectObservationConflicts(observations) {
    const groups = new Map();
    for (const o of observations) {
      const key = `${o.subject}::${o.predicate}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
    }
    const hashes = globalThis.ScoutGrowthLedgerV3700 || globalThis.ScoutOilLedgerV3600;
    const conflicts = [];
    for (const [key, group] of groups) {
      const values = new Set(group.map(o => hashes.canonicalize(o.value ?? null)));
      if (values.size > 1) {
        conflicts.push({
          subject: group[0].subject, predicate: group[0].predicate,
          values: [...values].map(v => JSON.parse(v)),
          observationIds: group.map(o => o.id),
          resolved: false
        });
      }
    }
    return conflicts;
  }

  /* Pure facet selection. */
  function selectFacets(businessContext = {}, allowedFacetIds = null) {
    const allowed = Array.isArray(allowedFacetIds) ? allowedFacetIds.map(t) : null;
    return FACETS.filter(f => (allowed == null || allowed.includes(f.id)) && (f.relevantWhen(businessContext) === true));
  }

  function createResearch(deps = {}) {
    const { store, ledger, sourceReach, now = () => Date.now(), idFactory, modelRouter } = deps || {};
    if (!store) throw new Error('createResearch: store is required');
    if (!ledger) throw new Error('createResearch: ledger is required');
    if (!sourceReach) throw new Error('createResearch: sourceReach is required — the orchestrator retrieves through Source Reach, never around it');
    const router = modelRouter || globalThis.ScoutOilModelRouterV3600;
    if (!router) throw new Error('createResearch: a model router is required — every worker session declares its model budget');
    let nextId = idFactory || ((p) => p + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7));
    const stamp = () => iso(now);
    const hashes = globalThis.ScoutGrowthLedgerV3700 || globalThis.ScoutOilLedgerV3600;
    const requestHash = (r) => hashes.hashString(hashes.canonicalize({
      source: r.source || null, capability: r.capability, query: r.query || null, url: r.url || null
    }));

    const need = (entity, type, id) => {
      const e = store.get(type, id);
      if (!e) throw new Error(`${entity} not found: ${id}`);
      return e;
    };

    const assertTenant = (workspaceId, entity) => {
      if (entity && entity.workspaceId && entity.workspaceId !== workspaceId) {
        throw new Error(`TENANT_VIOLATION: ${entity.id} belongs to workspace ${entity.workspaceId}, not ${workspaceId}`);
      }
    };

    /* ---------- §19 worker sessions (MAX_DELEGATION_DEPTH = 1) ---------- */

    function openWorkerSession(input) {
      const role = t(input.role);
      if (!WORKER_ROLES.includes(role)) throw new Error(`openWorkerSession: unknown worker role ${role}`);
      const session = {
        id: nextId('wkr'), role, depth: MAX_DELEGATION_DEPTH,
        missionId: t(input.missionId) || null, question: t(input.question),
        scope: { workspaceId: t(input.workspaceId), businessId: t(input.businessId) || null },
        allowedSources: arr(input.allowedSources).map(t),
        allowedTools: arr(input.allowedTools).map(t),
        requestBudget: Number(input.requestBudget) || 0,
        modelBudget: t(input.modelBudget) || null,
        definitionOfDone: t(input.definitionOfDone) || 'Branch question answered with at least one supporting observation.',
        resultSchema: input.resultSchema || null,
        openedAt: stamp(), requestsUsed: 0, closed: false
      };
      if (!session.question) throw new Error('openWorkerSession: question is required');
      /* A worker session structurally CANNOT delegate: no delegate field exists
         on it. Only the orchestrator (this closure) opens sessions, and it never
         opens a session from inside another session. */
      ledger.append({
        type: 'research_worker_delegated', entityType: 'research_worker', entityId: session.id,
        businessId: session.scope.businessId,
        reason: `Orchestrator delegated ${role} session for: ${session.question.slice(0, 140)}`,
        payload: { role, missionId: session.missionId, allowedSources: session.allowedSources, requestBudget: session.requestBudget }
      });
      return session;
    }

    /* ---------- §15 mission ---------- */

    function createMission(input) {
      const workspaceId = t(input?.workspaceId);
      const businessId = t(input?.businessId);
      const goal = t(input?.goal);
      if (!workspaceId) throw new Error('createMission: workspaceId is required');
      if (!businessId) throw new Error('createMission: businessId is required');
      if (!goal) throw new Error('createMission: goal is required');
      const b = store.get('businesses', businessId);
      if (!b) throw new Error(`createMission: business not found: ${businessId}`);
      const ws = store.get('workspaces', workspaceId);
      if (ws && !ws.businessIds.includes(businessId)) throw new Error(`createMission: TENANT_VIOLATION — business ${businessId} is not in workspace ${workspaceId}`);
      const difficulty = Math.round(Number(input?.difficulty) || 5);
      if (difficulty < 1 || difficulty > 10) throw new Error('createMission: difficulty must be 1..10');
      const id = input?.id || nextId('rmi');
      const rounds = roundsForDifficulty(difficulty);
      const mission = {
        id, workspaceId, businessId, goal,
        status: 'PLANNED', difficulty,
        roundBudget: input?.roundBudget != null ? Math.max(1, Math.round(Number(input.roundBudget) || 1)) : rounds,
        concurrencyBudget: Math.min(8, Math.max(1, Math.round(Number(input?.concurrencyBudget) || 3))),
        roundsUsed: 0, branchIds: [], findingIds: [], synthesisId: null,
        requestHashes: [], requestResultCache: {},
        createdAt: stamp(), completedAt: null,
        businessContext: input?.businessContext || {}
      };
      store.put('researchMissions', mission);
      ledger.append({
        type: 'research_mission_created', entityType: 'research_mission', entityId: id, businessId,
        actor: input?.actor, evidenceRefs: arr(input?.evidenceRefs).map(t),
        reason: t(input?.reason) || `Research mission created: ${goal.slice(0, 140)}`,
        payload: { difficulty, roundBudget: mission.roundBudget, concurrencyBudget: mission.concurrencyBudget }
      });
      return store.get('researchMissions', id);
    }

    /* ---------- §16 planner ---------- */

    function planMission(missionId, input = {}) {
      const mission = need('ResearchMission', 'researchMissions', missionId);
      if (mission.status !== 'PLANNED') throw new Error(`planMission: mission is ${mission.status}, planning happens only from PLANNED`);
      const ctx = { ...mission.businessContext, ...(input.businessContext || {}) };
      const facets = selectFacets(ctx, input.facets);
      if (!facets.length) throw new Error('planMission: no relevant facets for this business context — a mission without facets cannot run');
      const branchIds = [];
      for (const facet of facets) {
        const branch = {
          id: nextId('rbr'), missionId: mission.id, round: 1, facet: facet.id, question: facet.question,
          status: 'QUEUED',
          allowedSources: facet.sources.filter(s => !(input.disallowedSources || []).includes(s)),
          allowedCapabilities: facet.capabilities.slice(),
          budget: { requests: 2, followUpRounds: Math.max(0, mission.roundBudget - 1) },
          observationIds: [], requestLog: [], runs: [],
          targetGap: null, parentId: null,
          workerSessionId: null, gapDescription: null
        };
        store.put('researchBranches', branch);
        branchIds.push(branch.id);
      }
      mission.branchIds = branchIds;
      store.put('researchMissions', mission);
      return { missionId, plannedFacets: facets.map(f => f.id), branchIds };
    }

    /* ---------- branch execution ---------- */

    function buildRequests(branch, facet, ctx, mission) {
      const name = t(ctx.name) || 'the business';
      const locality = t(ctx.locality) || '';
      const requests = [];
      for (const source of branch.allowedSources) {
        if (source === 'web' && ctx.primaryUrl) {
          requests.push({ workspaceId: mission.workspaceId, businessId: mission.businessId, capability: 'READ', source: 'web', url: ctx.primaryUrl, freshnessNeed: facet.freshnessNeed });
        } else {
          const query = source === 'google-maps' || source === 'search'
            ? `${name}${locality ? ' ' + locality : ''} ${facet.id.replace(/_/g, ' ')}`
            : `${name} ${facet.question}`;
          requests.push({ workspaceId: mission.workspaceId, businessId: mission.businessId, capability: facet.capabilities[0], source, query, freshnessNeed: facet.freshnessNeed });
        }
      }
      return requests;
    }

    /* runBranch — idempotent: only QUEUED branches run (§37); every other
       status is terminal for that branch, and the remedy is a follow-up. */
    function runBranch(branchId, input = {}) {
      const branch = need('ResearchBranch', 'researchBranches', branchId);
      if (branch.status !== 'QUEUED') {
        return { status: 'ALREADY_RUN', branchId, reason: `branch is ${branch.status} — branch execution is idempotent (§37)`, observationCount: branch.observationIds.length };
      }
      const mission = need('ResearchMission', 'researchMissions', branch.missionId);
      const facet = facetById(branch.facet) || { minObservations: 1, workerRole: 'researcher', question: branch.question };
      const ctx = { ...mission.businessContext, ...(input.businessContext || {}) };

      /* Worker session for this branch (§19 bundle). */
      const session = openWorkerSession({
        role: facet.workerRole, missionId: mission.id, question: branch.question,
        workspaceId: mission.workspaceId, businessId: mission.businessId,
        allowedSources: branch.allowedSources, allowedTools: ['source.fetch', 'evidence.ingest'],
        requestBudget: Math.min(branch.budget.requests, 4),
        modelBudget: input.modelBudget || null,
        definitionOfDone: `At least ${facet.minObservations} supporting observation(s) for: ${facet.question}`,
        resultSchema: { observations: 'sourceObservation[]', gap: 'string|null' }
      });
      branch.workerSessionId = session.id;
      branch.status = 'RUNNING';
      store.put('researchBranches', branch);

      const runId = `run_${branch.id}_${branch.runs.length + 1}`;
      const requests = buildRequests(branch, facet, ctx, mission);
      const outcomes = [];
      let budgetLeft = branch.budget.requests;
      let skippedForBudget = false;

      for (const req of requests) {
        if (budgetLeft <= 0) {
          skippedForBudget = true;
          outcomes.push({ request: req, outcome: 'SKIPPED_BUDGET' });
          continue;
        }
        const h = requestHash(req);
        mission.requestResultCache = mission.requestResultCache || {};
        const cached = mission.requestResultCache[h];
        if (cached && cached.status === 'OK') {
          const reusableIds = arr(cached.observationIds).filter(id => store.get('sourceObservations', id));
          for (const id of reusableIds) if (!branch.observationIds.includes(id)) branch.observationIds.push(id);
          outcomes.push({
            request: req, outcome: 'SKIPPED_DUPLICATE', reusedCanonical: true, adapterId: cached.adapterId || null,
            observationCount: reusableIds.length, duplicates: 0,
            degradedProvenance: !!cached.degradedProvenance,
            reason: 'Canonical source request already completed in this mission; normalized observations were reused instead of refetching.'
          });
          continue;
        }
        if (mission.requestHashes.includes(h)) {
          outcomes.push({ request: req, outcome: 'SKIPPED_DUPLICATE', reason: 'Identical query already issued in this mission — identical queries are never repeated (§17).' });
          continue;
        }
        mission.requestHashes.push(h);
        budgetLeft -= 1;
        session.requestsUsed += 1;
        const result = sourceReach.fetch({ ...req, researchMissionId: mission.id, researchBranchId: branch.id, researchRunId: runId }, input.ctx || {});
        if (result.status === 'OK') {
          const observationIds = result.observations.map(o => o.id);
          for (const id of observationIds) if (!branch.observationIds.includes(id)) branch.observationIds.push(id);
          mission.requestResultCache[h] = {
            status: 'OK', adapterId: result.adapterId || null, observationIds,
            degradedProvenance: !!result.degradedProvenance, completedAt: stamp()
          };
          outcomes.push({
            request: req, outcome: 'OK', adapterId: result.adapterId,
            observationCount: result.observations.length, duplicates: result.duplicates || 0,
            degradedProvenance: !!result.degradedProvenance
          });
        } else {
          outcomes.push({ request: req, outcome: result.status, errorClass: result.errorClass || null, reason: result.reason || null });
        }
      }

      const got = branch.observationIds.length;
      /* Budget exhaustion only blocks a branch whose question stayed UNANSWERED;
         a branch with enough observations completes even if requests were skipped. */
      if (got >= facet.minObservations) {
        branch.status = 'COMPLETE';
      } else if (skippedForBudget) {
        branch.status = 'BLOCKED';
        branch.gapDescription = `Request budget exhausted after ${got} observation(s); facet needs ${facet.minObservations}.`;
      } else {
        branch.status = 'PARTIAL';
        branch.gapDescription = `Only ${got} observation(s) for a facet requiring ${facet.minObservations} — information gap remains.`;
      }
      branch.budget.requests = budgetLeft;
      branch.requestLog.push({ runId, at: stamp(), outcomes });
      branch.runs.push({ runId, at: stamp(), status: branch.status });
      store.put('researchBranches', branch);
      store.put('researchMissions', mission);
      ledger.append({
        type: 'research_branch_run', entityType: 'research_branch', entityId: branch.id, businessId: mission.businessId,
        evidenceRefs: branch.observationIds.slice(),
        reason: `Branch ${branch.facet} run ${runId}: ${branch.status} with ${got} observation(s) over ${outcomes.length} request(s).`,
        payload: { runId, facet: branch.facet, status: branch.status, observations: got, requests: outcomes.length }
      });
      return { status: branch.status, branchId, runId, observationCount: got, outcomes };
    }

    /* Follow-up branch creation (§17). A follow-up must target a concrete gap,
       never repeat an identical query (enforced by requestHash dedupe) and never
       silently widen the allowed sources. */
    function scheduleFollowUp(branchId, input) {
      const parent = need('ResearchBranch', 'researchBranches', branchId);
      const mission = need('ResearchMission', 'researchMissions', parent.missionId);
      if (!['PARTIAL', 'BLOCKED'].includes(parent.status)) {
        throw new Error(`scheduleFollowUp: parent branch is ${parent.status}, follow-ups target PARTIAL or BLOCKED branches only`);
      }
      const gap = t(input?.gap);
      if (!gap) throw new Error('scheduleFollowUp: gap is required — a follow-up must target a concrete information gap (§17)');
      if (parent.budget.followUpRounds <= 0) {
        throw new Error(`scheduleFollowUp: no follow-up rounds left for branch ${branchId} (difficulty-bounded)`);
      }
      const allowedSources = arr(input.allowedSources).length ? arr(input.allowedSources).map(t) : parent.allowedSources.slice();
      const widened = allowedSources.filter(s => !parent.allowedSources.includes(s));
      if (widened.length && !t(input.wideningReason)) {
        throw new Error(`scheduleFollowUp: widening allowed sources (${widened.join(', ')}) requires an explicit wideningReason — scope never expands silently (§17)`);
      }
      const branch = {
        id: nextId('rbr'), missionId: mission.id, round: parent.round + 1, facet: parent.facet,
        question: t(input.question) || parent.question,
        status: 'QUEUED',
        allowedSources, allowedCapabilities: parent.allowedCapabilities.slice(),
        budget: { requests: 2, followUpRounds: parent.budget.followUpRounds - 1 },
        observationIds: [], requestLog: [], runs: [],
        targetGap: { branchId: parent.id, gap }, parentId: parent.id,
        workerSessionId: null, gapDescription: gap
      };
      store.put('researchBranches', branch);
      mission.branchIds.push(branch.id);
      store.put('researchMissions', mission);
      ledger.append({
        type: 'research_followup_triggered', entityType: 'research_branch', entityId: branch.id, businessId: mission.businessId,
        reason: `Follow-up round ${branch.round} for facet ${branch.facet} targets gap: ${gap.slice(0, 140)}`,
        payload: { parentId: parent.id, round: branch.round, widened: widened.length ? widened : null }
      });
      return store.get('researchBranches', branch.id);
    }

    /* ---------- §15 mission execution ---------- */

    function runMission(missionId, input = {}) {
      const mission = need('ResearchMission', 'researchMissions', missionId);
      if (mission.status !== 'PLANNED') throw new Error(`runMission: mission is ${mission.status}, only PLANNED missions run`);
      if (!mission.branchIds.length) throw new Error('runMission: mission has no branches — call planMission first');
      mission.status = 'RUNNING';
      store.put('researchMissions', mission);

      /* Bounded parallelism: branches run in deterministic chunks of the
         concurrency budget; a failed branch never discards successful ones. */
      const lanes = Math.max(1, mission.concurrencyBudget);
      const queue = mission.branchIds.slice();
      const results = [];
      for (let i = 0; i < queue.length; i += lanes) {
        for (const branchId of queue.slice(i, i + lanes)) {
          try {
            results.push(runBranch(branchId, { businessContext: input.businessContext, ctx: input.ctx }));
          } catch (e) {
            const branch = store.get('researchBranches', branchId);
            if (branch) { branch.status = 'FAILED'; branch.gapDescription = String(e.message || e); store.put('researchBranches', branch); }
            results.push({ status: 'FAILED', branchId, reason: String(e.message || e) });
          }
        }
      }
      mission.roundsUsed = 1;

      /* Difficulty-bounded follow-up round targeting the concrete gaps. */
      const branches = () => mission.branchIds.map(id => store.get('researchBranches', id));
      const gapBranches = () => branches().filter(b => b && ['PARTIAL', 'BLOCKED'].includes(b.status));
      let followUps = 0;
      while (mission.roundsUsed < mission.roundBudget && gapBranches().length && followUps < 4) {
        const gap = gapBranches()[0];
        scheduleFollowUp(gap.id, { gap: t(gap.gapDescription) || 'unresolved facet question' });
        followUps += 1;
        try {
          results.push(runBranch(mission.branchIds[mission.branchIds.length - 1], { businessContext: input.businessContext, ctx: input.ctx }));
        } catch (e) {
          results.push({ status: 'FAILED', branchId: mission.branchIds[mission.branchIds.length - 1], reason: String(e.message || e) });
        }
        mission.roundsUsed += 1;
      }

      /* Final mission state (§15): honest even when partial. */
      const all = branches();
      const complete = all.filter(b => b.status === 'COMPLETE').length;
      const observations = all.reduce((n, b) => n + (b.observationIds?.length || 0), 0);
      if (observations === 0) {
        mission.status = all.every(b => b.status === 'FAILED') ? 'FAILED' : 'INSUFFICIENT_EVIDENCE';
      } else if (complete === all.length) {
        mission.status = 'EVIDENCE_READY';
      } else {
        mission.status = 'PARTIAL';
      }
      mission.completedAt = stamp();
      store.put('researchMissions', mission);
      ledger.append({
        type: 'research_mission_completed', entityType: 'research_mission', entityId: mission.id, businessId: mission.businessId,
        evidenceRefs: all.flatMap(b => b.observationIds || []),
        reason: `Mission finished ${mission.status}: ${complete}/${all.length} branches complete, ${observations} observation(s), ${followUps} follow-up(s), ${mission.roundsUsed}/${mission.roundBudget} round(s).`,
        payload: { status: mission.status, branches: all.length, complete, observations, followUps, roundsUsed: mission.roundsUsed }
      });
      return { missionId, status: mission.status, results, branches: all.length, complete, observations };
    }

    function abortMission(missionId, input) {
      const mission = need('ResearchMission', 'researchMissions', missionId);
      const reason = t(input?.reason);
      if (!reason) throw new Error('abortMission: a reason is required — aborts are decisions, never silent');
      if (['SYNTHESIZED', 'FAILED'].includes(mission.status)) throw new Error(`abortMission: mission already ${mission.status}`);
      for (const id of mission.branchIds) {
        const b = store.get('researchBranches', id);
        if (b && ['QUEUED', 'RUNNING'].includes(b.status)) { b.status = 'FAILED'; b.gapDescription = 'Mission aborted.'; store.put('researchBranches', b); }
      }
      mission.status = 'FAILED';
      mission.completedAt = stamp();
      store.put('researchMissions', mission);
      ledger.append({
        type: 'research_mission_aborted', entityType: 'research_mission', entityId: missionId, businessId: mission.businessId,
        reason, payload: { from: 'RUNNING' }
      });
      return store.get('researchMissions', missionId);
    }

    /* ---------- findings + §25 synthesis ---------- */

    function recordFinding(input) {
      const mission = need('ResearchMission', 'researchMissions', input?.missionId);
      const branch = need('ResearchBranch', 'researchBranches', input?.branchId);
      if (branch.missionId !== mission.id) throw new Error('recordFinding: branch does not belong to this mission');
      const statement = t(input?.statement);
      if (!statement) throw new Error('recordFinding: statement is required');
      const inference = input?.inference === true;
      const evidenceRefs = arr(input?.evidenceRefs).map(t).filter(Boolean);
      if (!inference && !evidenceRefs.length) {
        throw new Error('recordFinding: non-inference findings require evidenceRefs — every substantive finding maps to evidence or is labeled inference (§25)');
      }
      for (const ref of evidenceRefs) {
        if (!store.get('sourceObservations', ref)) throw new Error(`recordFinding: evidenceRef ${ref} is not a known source observation`);
      }
      const evidenceObservations = evidenceRefs.map(ref => store.get('sourceObservations', ref));
      const id = nextId('rfd');
      const finding = {
        id, missionId: mission.id, branchId: branch.id, statement,
        inference, confidence: typeof input?.confidence === 'number' ? Math.min(1, Math.max(0, input.confidence)) : (inference ? 0.5 : 0.8),
        evidenceRefs, facet: branch.facet,
        readDepthHint: weakestReadDepth(evidenceObservations),
        weakEvidence: !inference && weakestReadDepth(evidenceObservations) === 'SNIPPET',
        createdAt: stamp()
      };
      store.put('researchFindings', finding);
      mission.findingIds.push(id);
      store.put('researchMissions', mission);
      ledger.append({
        type: 'research_finding_recorded', entityType: 'research_finding', entityId: id, businessId: mission.businessId,
        evidenceRefs, model: input?.model || null, confidence: finding.confidence,
        reason: `Finding recorded (${inference ? 'INFERRED — model interpretation, not observation' : 'observation-backed'}): ${statement.slice(0, 140)}`,
        payload: { inference, weakEvidence: finding.weakEvidence, facet: branch.facet }
      });
      return store.get('researchFindings', id);
    }

    function synthesize(missionId, input = {}) {
      const mission = need('ResearchMission', 'researchMissions', missionId);
      if (!['EVIDENCE_READY', 'PARTIAL', 'CONFLICTED'].includes(mission.status)) {
        throw new Error(`synthesize: mission is ${mission.status}, synthesis needs evidence first`);
      }
      const findings = mission.findingIds.map(id => store.get('researchFindings', id)).filter(Boolean);
      const observations = mission.branchIds
        .flatMap(id => store.get('researchBranches', id)?.observationIds || [])
        .map(id => store.get('sourceObservations', id)).filter(Boolean);
      const conflicts = detectObservationConflicts(observations);
      const branches = mission.branchIds.map(id => store.get('researchBranches', id)).filter(Boolean);
      const complete = branches.filter(b => b.status === 'COMPLETE').length;
      const unresolvedQuestions = branches
        .filter(b => ['PARTIAL', 'BLOCKED', 'FAILED'].includes(b.status))
        .map(b => `${b.facet}: ${b.gapDescription || b.question}`);

      const routeDecision = router.route({
        taskClass: 'competitive_strategy',
        privacyRequirement: input.privacyRequirement || 'standard',
        contextTokens: 32000, latencyBudget: 'deep'
      });
      const mrdId = routeDecision?.selected ? 'mrd_' + hashes.hashString(hashes.canonicalize(routeDecision.selected)) : null;

      const id = nextId('rsy');
      const synthesis = {
        id, missionId: mission.id,
        findingIds: findings.map(f => f.id),
        unresolvedQuestions, conflicts,
        coverage: branches.length ? Math.round((complete / branches.length) * 1000) / 1000 : 0,
        evidenceIds: observations.map(o => o.id),
        generatedAt: stamp(),
        modelRouteDecisionId: mrdId,
        modelRouteDecision: routeDecision,
        narrative: t(input.narrative) || null
      };
      store.put('researchSyntheses', synthesis);
      mission.synthesisId = id;
      mission.status = conflicts.length && !input.acceptConflicts ? 'CONFLICTED' : 'SYNTHESIZED';
      mission.completedAt = mission.completedAt || stamp();
      store.put('researchMissions', mission);
      ledger.append({
        type: 'research_synthesis_created', entityType: 'research_synthesis', entityId: id, businessId: mission.businessId,
        evidenceRefs: synthesis.evidenceIds, model: routeDecision?.selected?.id || null,
        reason: `Synthesis: ${findings.length} finding(s), coverage ${synthesis.coverage}, ${conflicts.length} conflict(s), ${unresolvedQuestions.length} unresolved question(s).`,
        payload: { coverage: synthesis.coverage, conflicts: conflicts.length, unresolved: unresolvedQuestions.length, missionStatus: mission.status }
      });
      return store.get('researchSyntheses', id);
    }

    function runCanonicalBusinessResearch(input = {}) {
      const businessContext = {
        name: t(input.name),
        locality: t(input.locality),
        primaryUrl: t(input.primaryUrl) || null,
        isLocalBusiness: input.isLocalBusiness !== false,
        wantContacts: input.wantContacts !== false,
        checkRegistry: input.checkRegistry !== false,
        analyzeCompetition: input.analyzeCompetition !== false,
        analyzeReputation: input.analyzeReputation !== false,
        analyzeCustomerLanguage: input.analyzeCustomerLanguage !== false,
        ...(input.businessContext || {})
      };
      const mission = createMission({
        workspaceId: input.workspaceId, businessId: input.businessId,
        goal: t(input.goal) || `Run canonical full-business research for ${businessContext.name || input.businessId}.`,
        difficulty: input.difficulty == null ? 7 : input.difficulty,
        concurrencyBudget: input.concurrencyBudget == null ? 4 : input.concurrencyBudget,
        businessContext, actor: input.actor, reason: input.reason
      });
      const plan = planMission(mission.id, {
        businessContext, facets: input.facets, disallowedSources: input.disallowedSources || []
      });
      const run = runMission(mission.id, { businessContext, ctx: input.ctx });
      const report = missionReport(mission.id);
      const initialBranches = report.branches.filter(b => b.round === 1);
      const initialFacetStates = Object.fromEntries(initialBranches.map(b => [b.facet, b.status]));
      const requestOutcomes = report.branches.flatMap(b => arr(b.requestLog).flatMap(log => arr(log.outcomes)));
      const reusedCanonicalResults = requestOutcomes.filter(o => o.outcome === 'SKIPPED_DUPLICATE' && o.reusedCanonical === true).length;
      const repeatedNetworkRequests = requestOutcomes.filter(o => o.outcome === 'SKIPPED_DUPLICATE' && o.reusedCanonical !== true).length;
      return {
        missionId: mission.id, plannedFacets: plan.plannedFacets, initialFacetStates,
        initialFacetCoverage: plan.plannedFacets.length ? initialBranches.filter(b => ['COMPLETE','PARTIAL','BLOCKED','FAILED'].includes(b.status)).length / plan.plannedFacets.length : 0,
        reusedCanonicalResults, repeatedNetworkRequests, run, report
      };
    }

    function missionReport(missionId) {
      const mission = need('ResearchMission', 'researchMissions', missionId);
      assertTenant(mission.workspaceId, mission);
      const branches = mission.branchIds.map(id => store.get('researchBranches', id)).filter(Boolean);
      const observations = branches.flatMap(b => b.observationIds).map(id => store.get('sourceObservations', id)).filter(Boolean);
      return {
        mission: store.get('researchMissions', mission.id),
        branches, observations,
        findings: mission.findingIds.map(id => store.get('researchFindings', id)).filter(Boolean),
        synthesis: mission.synthesisId ? store.get('researchSyntheses', mission.synthesisId) : null
      };
    }

    return Object.freeze({
      kind: 'scout-research-orchestrator',
      version: 'rc37-research-v1',
      createMission, planMission, runMission, runCanonicalBusinessResearch, runBranch, scheduleFollowUp, abortMission,
      openWorkerSession, recordFinding, synthesize, missionReport
    });
  }

  globalThis.ScoutResearchV3700 = Object.freeze({
    version: 'rc37-research-v1',
    MISSION_STATUS, BRANCH_STATUS, WORKER_ROLES, MAX_DELEGATION_DEPTH, FACETS,
    roundsForDifficulty, selectFacets, detectObservationConflicts, weakestReadDepth,
    createResearch
  });
})();

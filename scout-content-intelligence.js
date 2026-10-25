/* CSI-12 — controlled Content & Sales Intelligence agent-tool extension.
   The catalog extends the existing RC40 Growth OS agent policy/MCP runtime.

   Design boundaries:
   - canonical research is executed by the native Research Orchestrator;
   - application/business intelligence and content-generation operations are
     supplied through explicit server/application hooks;
   - missing hooks fail closed with HOOK_UNAVAILABLE — no result is fabricated;
   - draft generation/preparation never implies external send/publish;
   - tenant/business scope is asserted before every business-scoped hook call;
   - mutating PREPARE/RESEARCH tools retain the existing agent approval policy. */
(() => {
  'use strict';

  const VERSION = 'csi12-content-intelligence-agent-tools-v1';
  const t = (value) => String(value ?? '').trim();
  const arr = (value) => Array.isArray(value) ? value : [];
  const obj = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const clampInt = (value, min, max, fallback) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  };

  const ALLOWED_ARTIFACT_TYPES = Object.freeze([
    'sales-pitch', 'cold-email', 'follow-up-email', 'proposal', 'client-report',
    'seo-plan', 'keyword-plan', 'backlink-plan', 'backlink-outreach',
    'content-brief', 'landing-page', 'article-draft', 'gbp-post', 'local-page'
  ]);

  const EXTERNALIZED_STATUSES = new Set(['sent', 'published']);

  function assertWorkspace(env, workspaceId) {
    const id = t(workspaceId);
    if (!id) throw new Error('workspaceId is required');
    const workspace = env.store?.get?.('workspaces', id);
    if (!workspace) throw new Error(`workspace ${id} not found`);
    return workspace;
  }

  function assertBusiness(env, workspaceId, businessId) {
    assertWorkspace(env, workspaceId);
    const id = t(businessId);
    if (!id) throw new Error('businessId is required');
    if (env.workspaces?.assertBusiness) return env.workspaces.assertBusiness(t(workspaceId), id);
    const business = env.store?.get?.('businesses', id);
    if (!business) throw new Error(`business ${id} not found`);
    const workspace = env.store?.get?.('workspaces', t(workspaceId));
    if (!arr(workspace?.businessIds).includes(id)) throw new Error(`business ${id} is outside workspace ${workspaceId}`);
    return business;
  }

  function hook(env, name) {
    const namespace = env.hooks?.contentIntelligence || {};
    const fn = namespace?.[name];
    return typeof fn === 'function' ? fn : null;
  }

  function invokeHook(env, name, input) {
    const fn = hook(env, name);
    if (!fn) {
      return {
        status: 'HOOK_UNAVAILABLE',
        reason: `content-intelligence hook ${name} is not wired in this runtime — no result was fabricated`,
        hook: name
      };
    }
    const result = fn(input, {
      store: env.store,
      ledger: env.ledger,
      core: env.core,
      workspaces: env.workspaces,
      artifacts: env.artifacts,
      research: env.research,
      sourceReach: env.sourceReach,
      evidenceGraph: env.evidenceGraph,
      marketMemory: env.marketMemory,
      learning: env.learning,
      policy: env.policy
    });
    if (result && typeof result.then === 'function') {
      throw new Error(`content-intelligence hook ${name} returned a Promise; the browser/kernel agent runtime requires a synchronous adapter`);
    }
    return result == null ? { status: 'ERROR', reason: `content-intelligence hook ${name} returned no result` } : result;
  }

  function ensureDraftOnly(result, operation) {
    const root = obj(result);
    const artifact = obj(root.artifact);
    const status = t(artifact.status || root.artifactStatus || root.status).toLowerCase();
    const external = root.externalSideEffect === true || root.sent === true || root.published === true || artifact.sent === true || artifact.published === true;
    if (external || EXTERNALIZED_STATUSES.has(status)) {
      return {
        status: 'BLOCKED',
        reason: `${operation} may prepare internal artifacts only; external send/publish requires its separate approval-gated execution tool`
      };
    }
    return result;
  }

  function canonicalResearch(input, env) {
    const business = assertBusiness(env, input.workspaceId, input.businessId);
    if (!env.researchFacade?.runCanonicalBusinessResearch) {
      return { status: 'HOOK_UNAVAILABLE', reason: 'Canonical Research Facade is not loaded in this runtime' };
    }
    const identity = obj(business.identity);
    const locality = t(input.locality || input.city || identity.city || identity.locality || identity.location);
    const primaryUrl = t(input.primaryUrl || identity.primaryUrl || identity.website || '');
    const name = t(input.name || identity.name || identity.displayName || input.businessId);
    const run = env.researchFacade.runCanonicalBusinessResearch({
      workspaceId: t(input.workspaceId),
      businessId: t(input.businessId),
      name,
      locality,
      primaryUrl: primaryUrl || null,
      goal: t(input.goal) || `Run canonical full-business research for ${name}.`,
      difficulty: clampInt(input.difficulty, 1, 10, 7),
      concurrencyBudget: clampInt(input.concurrencyBudget, 1, 8, 4),
      wantContacts: input.wantContacts !== false,
      checkRegistry: input.checkRegistry !== false,
      analyzeCompetition: input.analyzeCompetition !== false,
      analyzeReputation: input.analyzeReputation !== false,
      analyzeCustomerLanguage: input.analyzeCustomerLanguage !== false,
      actor: input.actor || { type: 'agent', id: 'research.run_canonical' },
      reason: t(input.reason) || 'CSI-12 canonical agent research request.'
    });
    const report = run.report || {};
    return {
      status: 'OK',
      missionId: run.missionId,
      businessId: t(input.businessId),
      plannedFacets: arr(run.plannedFacets),
      initialFacetStates: run.initialFacetStates || {},
      initialFacetCoverage: run.initialFacetCoverage,
      reusedCanonicalResults: run.reusedCanonicalResults || 0,
      repeatedNetworkRequests: run.repeatedNetworkRequests || 0,
      missionStatus: report.mission?.status || run.run?.status || null,
      branchCount: arr(report.branches).length,
      observationCount: arr(report.observations).length,
      findingCount: arr(report.findings).length,
      synthesisId: report.synthesis?.id || null,
      authority: run.authority || null,
      delegatedFacets: arr(run.delegatedFacets),
      skippedFreshFacets: arr(run.skippedFreshFacets),
      boundary: run.boundary || 'The Canonical Research Facade reuses fresh businessResearchJobV3 coverage and delegates only missing/stale facets to RC37.'
    };
  }

  function researchReport(input, env) {
    const missionId = t(input.missionId);
    if (!missionId) throw new Error('missionId is required');
    const mission = env.store?.get?.('researchMissions', missionId);
    if (!mission) return { status: 'NOT_FOUND', reason: 'mission not found' };
    if (input.workspaceId && mission.workspaceId !== t(input.workspaceId)) return { status: 'BLOCKED', reason: 'mission belongs to another workspace' };
    const report = env.research?.missionReport?.(missionId);
    if (!report) return { status: 'NOT_FOUND', reason: 'mission report unavailable' };
    return {
      status: 'OK',
      mission: report.mission,
      branches: arr(report.branches).map((row) => ({
        id: row.id, facet: row.facet, round: row.round, status: row.status,
        observationIds: arr(row.observationIds), findingIds: arr(row.findingIds),
        gapDescription: row.gapDescription || null
      })),
      observationIds: arr(report.observations).map((row) => row.id),
      findings: arr(report.findings),
      synthesis: report.synthesis || null
    };
  }

  function scopedHook(name, input, env, { businessRequired = true } = {}) {
    if (businessRequired) assertBusiness(env, input.workspaceId, input.businessId);
    else assertWorkspace(env, input.workspaceId);
    return invokeHook(env, name, input);
  }

  function contentGenerate(input, env) {
    assertBusiness(env, input.workspaceId, input.businessId);
    const artifactType = t(input.artifactType);
    if (!ALLOWED_ARTIFACT_TYPES.includes(artifactType)) {
      return { status: 'ERROR', reason: `unsupported artifactType ${artifactType || '(empty)'}` };
    }
    const result = invokeHook(env, 'contentGenerate', {
      ...input,
      artifactType,
      language: t(input.language || 'en').slice(0, 12),
      goal: t(input.goal).slice(0, 1200),
      audience: t(input.audience).slice(0, 600)
    });
    return ensureDraftOnly(result, 'content.generate');
  }

  function contentFinalize(input, env) {
    assertBusiness(env, input.workspaceId, input.businessId);
    const result = invokeHook(env, 'contentFinalize', input);
    return ensureDraftOnly(result, 'content.finalize');
  }

  function remediationPrepare(input, env) {
    assertBusiness(env, input.workspaceId, input.businessId);
    const result = invokeHook(env, 'websiteRemediationPrepare', input);
    if (t(result?.taskState).toLowerCase() === 'measure-first' || t(result?.status).toUpperCase() === 'MEASURE_FIRST') {
      return {
        status: 'MEASURE_FIRST',
        reason: result?.reason || 'This website readiness item is not sufficiently measured to prepare a final remediation.',
        task: result?.task || null
      };
    }
    return ensureDraftOnly(result, 'website.remediation.prepare');
  }


  function salesPrepareCall(input, env) {
    const business = assertBusiness(env, input.workspaceId, input.businessId);
    const compiler = globalThis.ScoutSalesConvergenceV4140;
    if (!compiler?.compileManualCallBrief) return { status: 'HOOK_UNAVAILABLE', reason: 'Sales convergence compiler is not loaded.' };
    const dossier = invokeHook(env, 'dossierGet', { workspaceId: input.workspaceId, businessId: input.businessId });
    if (!dossier || ['ERROR','BLOCKED','HOOK_UNAVAILABLE','NOT_FOUND'].includes(t(dossier.status).toUpperCase())) return dossier || { status: 'ERROR', reason: 'dossier unavailable' };
    const suppressionHook = hook(env, 'salesSuppressionGet');
    if (!suppressionHook) {
      return { status: 'HOOK_UNAVAILABLE', reason: 'sales suppression lookup is not wired; Growth OS will not prepare a contact brief without verifying do-not-contact state' };
    }
    const suppressionResult = suppressionHook({ workspaceId: input.workspaceId, businessId: input.businessId, contactId: input.contactId || null, channel: input.channel || 'phone' }, { store: env.store, workspaces: env.workspaces });
    if (suppressionResult && typeof suppressionResult.then === 'function') throw new Error('salesSuppressionGet must be synchronous in browser/kernel runtime');
    const suppression = suppressionResult?.suppression || null;
    return compiler.compileManualCallBrief({ business: { ...business.identity, id: input.businessId }, businessId: input.businessId, dossier, suppression });
  }

  function campaignNextAction(input, env) {
    assertBusiness(env, input.workspaceId, input.businessId);
    const compiler = globalThis.ScoutSalesConvergenceV4140;
    if (!compiler?.nextSalesAction) return { status: 'HOOK_UNAVAILABLE', reason: 'Sales convergence compiler is not loaded.' };
    const stateHook = hook(env, 'salesProspectState');
    if (!stateHook) return { status: 'HOOK_UNAVAILABLE', reason: 'sales prospect state hook is not wired; no next action was fabricated' };
    const state = stateHook({ workspaceId: input.workspaceId, businessId: input.businessId, prospectId: input.prospectId || null }, { store: env.store, workspaces: env.workspaces });
    if (state && typeof state.then === 'function') throw new Error('salesProspectState must be synchronous in browser/kernel runtime');
    return compiler.nextSalesAction({ ...obj(state), workspaceId: input.workspaceId, businessId: input.businessId });
  }

  const TOOLS = Object.freeze([
    Object.freeze({
      name: 'research.run_canonical',
      description: 'Run one complete canonical business-research mission: plan all relevant first-pass facets, reuse duplicate canonical reads, and return bounded mission coverage rather than restarting the same searches.',
      autonomyLevel: 'L3', mutates: true,
      inputSchema: { type: 'object', properties: {
        workspaceId: { type: 'string' }, businessId: { type: 'string' }, name: { type: 'string' }, locality: { type: 'string' }, primaryUrl: { type: 'string' }, goal: { type: 'string' }, difficulty: { type: 'number' }, concurrencyBudget: { type: 'number' }, wantContacts: { type: 'boolean' }, checkRegistry: { type: 'boolean' }, analyzeCompetition: { type: 'boolean' }, analyzeReputation: { type: 'boolean' }, analyzeCustomerLanguage: { type: 'boolean' }, reason: { type: 'string' }
      }, required: ['workspaceId', 'businessId'] },
      handler: canonicalResearch
    }),
    Object.freeze({
      name: 'research.get_report',
      description: 'Read a canonical research mission report without rerunning research.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, missionId: { type: 'string' } }, required: ['missionId'] },
      handler: researchReport
    }),
    Object.freeze({
      name: 'sales.prepare_call',
      description: 'Prepare a human call brief from the canonical dossier after suppression/do-not-contact state is verified. No call or external send occurs.',
      autonomyLevel: 'L1', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, contactId: { type: 'string' }, channel: { type: 'string' } }, required: ['workspaceId', 'businessId'] },
      handler: salesPrepareCall
    }),
    Object.freeze({
      name: 'campaign.next_action',
      description: 'Calculate the next prospect/campaign action from canonical research readiness, contact state, stage and suppression. It never sends outreach.',
      autonomyLevel: 'L1', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, prospectId: { type: 'string' } }, required: ['workspaceId', 'businessId'] },
      handler: campaignNextAction
    }),
    Object.freeze({
      name: 'lead.rank',
      description: 'Rank researched businesses by evidence-bounded service demand. Unknown areas remain unmeasured and cannot become artificial 100/100 sales needs.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, limit: { type: 'number' }, businessIds: { type: 'array', items: { type: 'string' } } }, required: ['workspaceId'] },
      handler: (input, env) => scopedHook('leadRank', { ...input, limit: clampInt(input.limit, 1, 250, 50) }, env, { businessRequired: false })
    }),
    Object.freeze({
      name: 'dossier.get',
      description: 'Get the evidence-backed first analysis/dossier projection for one business: service demand, research coverage, competitors, website readiness, remediation tasks, opportunity graph and connected-AI state.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' } }, required: ['workspaceId', 'businessId'] },
      handler: (input, env) => scopedHook('dossierGet', input, env)
    }),
    Object.freeze({
      name: 'website.audit_readiness',
      description: 'Read the canonical 20-point website-readiness assessment. NOT_MEASURED remains distinct from FAIL.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' } }, required: ['workspaceId', 'businessId'] },
      handler: (input, env) => scopedHook('websiteReadiness', input, env)
    }),
    Object.freeze({
      name: 'website.remediation_plan',
      description: 'Compile evidence-bounded website remediation tasks as MEASURE_FIRST, READY_TO_PREPARE or MANUAL_VERIFICATION.',
      autonomyLevel: 'L1', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, selectedItemIds: { type: 'array', items: { type: 'string' } } }, required: ['workspaceId', 'businessId'] },
      handler: (input, env) => scopedHook('websiteRemediationPlan', input, env)
    }),
    Object.freeze({
      name: 'website.remediation.prepare',
      description: 'Prepare (but never publish) an evidence-bounded remediation artifact for one website-readiness task. NOT_MEASURED tasks remain MEASURE_FIRST.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, readinessItemId: { type: 'string' }, language: { type: 'string' }, instruction: { type: 'string' } }, required: ['workspaceId', 'businessId', 'readinessItemId'] },
      handler: remediationPrepare
    }),
    Object.freeze({
      name: 'content.generate',
      description: 'Generate and persist an internal evidence-grounded Content & Sales Intelligence artifact revision. This tool cannot send or publish externally.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, artifactType: { type: 'string', enum: ALLOWED_ARTIFACT_TYPES }, goal: { type: 'string' }, audience: { type: 'string' }, language: { type: 'string' }, opportunityIds: { type: 'array', items: { type: 'string' } }, actionIds: { type: 'array', items: { type: 'string' } }, authorityTargetIds: { type: 'array', items: { type: 'string' } } }, required: ['workspaceId', 'businessId', 'artifactType'] },
      handler: contentGenerate
    }),
    Object.freeze({
      name: 'content.audit',
      description: 'Audit an existing artifact or operator draft for protected-data integrity, claim grounding, specificity, voice and copy-quality findings without changing canonical truth.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, artifactId: { type: 'string' }, text: { type: 'string' }, artifactType: { type: 'string' } }, required: ['workspaceId', 'businessId'] },
      handler: (input, env) => scopedHook('contentAudit', input, env)
    }),
    Object.freeze({
      name: 'content.finalize',
      description: 'Finalize an internal artifact revision after quality/review. It still cannot send, publish or execute an external mutation.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, artifactId: { type: 'string' }, revision: { type: 'number' }, note: { type: 'string' } }, required: ['workspaceId', 'businessId', 'artifactId'] },
      handler: contentFinalize
    }),
    Object.freeze({
      name: 'dossier.revise',
      description: 'Rewrite/explain one server-selected dossier point using only its canonical evidence. The output is explanatory copy, never a new fact.',
      autonomyLevel: 'L1', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, sectionType: { type: 'string' }, sectionId: { type: 'string' }, instruction: { type: 'string' }, language: { type: 'string' } }, required: ['workspaceId', 'businessId', 'sectionType', 'sectionId'] },
      handler: (input, env) => scopedHook('dossierRevise', input, env)
    }),
    Object.freeze({
      name: 'learning.content_state',
      description: 'Read advisory outcome-learning state for one business or exact content artifact revision. Observational associations remain distinct from controlled experiment evidence.',
      autonomyLevel: 'L0', mutates: false,
      inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' }, businessId: { type: 'string' }, artifactId: { type: 'string' } }, required: ['workspaceId', 'businessId'] },
      handler: (input, env) => scopedHook('contentLearningState', input, env)
    }),
    Object.freeze({
      name: 'experiment.content_prepare',
      description: 'Prepare an exact-revision content experiment contract. This tool does not execute outreach/publishing, record outcomes, or claim causality.',
      autonomyLevel: 'L2', mutates: true,
      inputSchema: { type: 'object', properties: {
        workspaceId: { type: 'string' }, businessId: { type: 'string' }, experimentId: { type: 'string' },
        controlArtifactId: { type: 'string' }, variantArtifactId: { type: 'string' }, primaryMetric: { type: 'string' },
        aggregation: { type: 'string' }, goalDirection: { type: 'string' }, minimumSamplePerWindow: { type: 'number' },
        windowDays: { type: 'number' }, sourceKind: { type: 'string' }
      }, required: ['workspaceId', 'businessId', 'controlArtifactId', 'variantArtifactId', 'primaryMetric'] },
      handler: (input, env) => {
        const result = scopedHook('contentExperimentPrepare', input, env);
        if (result?.externalSideEffect === true || result?.executed === true || result?.sent === true || result?.published === true) {
          return { status: 'BLOCKED', reason: 'experiment.content_prepare may prepare a measurement contract only; execution and outcome recording require separate trusted paths' };
        }
        return result;
      }
    })
  ]);

  globalThis.ScoutContentIntelligenceV4120 = Object.freeze({
    version: VERSION,
    ALLOWED_ARTIFACT_TYPES,
    TOOLS,
    toolNames: Object.freeze(TOOLS.map((row) => row.name))
  });
})();

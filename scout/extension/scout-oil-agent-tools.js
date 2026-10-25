/* RC36 — Growth Agent Runtime: typed tool registry + autonomy levels + human
   approval gates + MCP wire format + runtime assembler.
   The AI becomes an orchestrator over deterministic intelligence instead of a
   model reasoning over raw JSON. Safety architecture (reference-architecture
   inspired; see docs/provenance/ for the inspiration record):
   - Read tools run at L0 without approval.
   - Mutating tools require the operator policy's autonomy level and, at L3,
     an explicit human approval before the mutation happens.
   - website.delete_page is PERMANENTLY BLOCKED at every autonomy level.
   - Side effects (crawling, sending email) go through injectable hooks; with no
     hook wired the tool reports HOOK_UNAVAILABLE and never fabricates a result. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();
  const arr = v => Array.isArray(v) ? v : [];

  const AUTONOMY_LEVELS = Object.freeze({
    L0: 'OBSERVE', L1: 'RECOMMEND', L2: 'PREPARE',
    L3: 'EXECUTE_WITH_APPROVAL', L4: 'EXECUTE_WITHIN_POLICY', L5: 'FULLY_AUTONOMOUS'
  });
  const LEVEL_RANK = Object.freeze({ L0: 0, L1: 1, L2: 2, L3: 3, L4: 4, L5: 5 });

  const PERMANENTLY_BLOCKED = Object.freeze(['website.delete_page']);

  const DEFAULT_POLICY = Object.freeze({
    maxAutonomyLevel: 'L3',
    blockedTools: [],
    autoApproveTools: [],
    requireApprovalForMutations: true
  });

  const SEV_RANK = (globalThis.ScoutOilCoreV3600 && globalThis.ScoutOilCoreV3600.SEV_RANK) || { critical: 4, high: 3, medium: 2, low: 1 };
  const EFFORT_WEIGHT = (globalThis.ScoutOilCoreV3600 && globalThis.ScoutOilCoreV3600.EFFORT_WEIGHT) || { low: 1, medium: 1.5, high: 2.5 };
  const LAYER_TYPE = { crawl: 'technical-seo', content: 'content', local: 'local', ux: 'conversion', conversion: 'conversion', reputation: 'reputation', analytics: 'analytics', accessibility: 'other', legal: 'other', trust: 'other' };

  /* ---------- deterministic opportunity scoring ---------- */
  function scoreOpportunity(o) {
    const sev = o?.expectedImpact?.severity;
    const explicit = o?.expectedImpact?.impactScore;
    const impact = sev ? (SEV_RANK[sev] || 1) : (typeof explicit === 'number' && isFinite(explicit) ? explicit : null);
    if (impact == null) {
      return { score: null, reason: 'IMPACT_UNQUANTIFIED: no severity and no explicit impact score — rank manually.' };
    }
    const effortW = EFFORT_WEIGHT[o.effort] || 1.5;
    return {
      score: Math.round((impact * o.confidence / effortW) * 100) / 100,
      reason: `impact ${impact} x confidence ${o.confidence} / effort-weight ${effortW}`
    };
  }

  function rankOpportunities(opportunities) {
    const scored = [], unscored = [];
    for (const o of opportunities) {
      const s = scoreOpportunity(o);
      (s.score == null ? unscored : scored).push({ opportunity: o, score: s.score, scoringReason: s.reason });
    }
    scored.sort((a, b) => (b.score - a.score) || (a.opportunity.detectedAt < b.opportunity.detectedAt ? -1 : 1) || (a.opportunity.id < b.opportunity.id ? -1 : 1));
    return { ranked: scored, unranked: unscored };
  }

  /* ---------- tool handlers ---------- */

  const TOOLS = [];
  const tool = (def) => TOOLS.push(def);

  /* --- business (L0) --- */
  tool({
    name: 'business.find', description: 'Find businesses by query, segment class, category or pipeline stage.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, segmentClass: { type: 'string' }, category: { type: 'string' }, stage: { type: 'string' } } },
    handler: (input, env) => {
      const q = t(input.query).toLowerCase();
      const out = env.store.list('businesses', b =>
        (!q || b.identity.name.toLowerCase().includes(q) || (b.identity.displayName || '').toLowerCase().includes(q)) &&
        (!input.segmentClass || b.identity.segmentClass === input.segmentClass) &&
        (!input.category || b.identity.category === input.category) &&
        (!input.stage || b.pipeline.stage === input.stage))
        .map(b => ({ id: b.id, name: b.identity.name, category: b.identity.category, segmentClass: b.identity.segmentClass, stage: b.pipeline.stage, primaryUrl: b.identity.primaryUrl }));
      return { status: 'OK', count: out.length, businesses: out };
    }
  });

  tool({
    name: 'business.get_profile', description: 'Full business profile: identity, contacts, website, pipeline position and digital twin summary.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const b = env.store.get('businesses', input.businessId);
      if (!b) return { status: 'NOT_FOUND', reason: `business ${input.businessId} not registered` };
      return {
        status: 'OK', business: b,
        pipeline: env.crm.pipelineOverview(b.id),
        twin: env.scheduler.twin(b.id)
      };
    }
  });

  tool({
    name: 'business.get_evidence', description: 'Evidence chain for a business: ledger events, scan evidence refs, opportunity evidence.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const explain = env.ledger.explain('business', input.businessId);
      const scan = env.core.latestScan(input.businessId);
      return {
        status: 'OK', ledgerEvents: explain.events, chainValid: explain.chainValid,
        latestScan: scan ? { scanId: scan.id, capturedAt: scan.capturedAt, finalUrl: scan.finalUrl, evidenceRefs: [scan.id] } : null
      };
    }
  });

  tool({
    name: 'business.get_competitors', description: 'Competitors recorded for a business from scan evidence.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const b = env.store.get('businesses', input.businessId);
      if (!b) return { status: 'NOT_FOUND', reason: 'business not registered' };
      return { status: 'OK', competitorIds: b.competitorIds };
    }
  });

  /* --- website --- */
  tool({
    name: 'website.crawl', description: 'Trigger a crawl through the wired crawler hook, store it as a twin snapshot and (with audit data) compile the RC35 segment plan.',
    autonomyLevel: 'L3', mutates: true,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, url: { type: 'string' }, deep: { type: 'boolean' } }, required: ['url'] },
    handler: (input, env) => {
      if (typeof env.hooks?.crawl !== 'function') {
        return { status: 'HOOK_UNAVAILABLE', reason: 'no crawler hook wired in this runtime — a crawl result is never fabricated' };
      }
      const crawled = env.hooks.crawl(input);
      const observation = crawled?.observation;
      if (!observation || !observation.finalUrl) return { status: 'ERROR', reason: 'crawler hook returned no observation' };
      let segmentPlan = crawled.segmentPlan || null;
      if (!segmentPlan && crawled.audit && globalThis.ScoutSegmentCompilerV3500 && globalThis.ScoutSegmentPacksV3500) {
        segmentPlan = globalThis.ScoutSegmentCompilerV3500.compileSegments(observation, crawled.audit);
      }
      if (!input.businessId) {
        return { status: 'OK', observationStored: false, reason: 'observation returned but no businessId given; call registerScan or provide businessId', hasSegmentPlan: !!segmentPlan };
      }
      const reg = env.core.registerScan(input.businessId, observation, crawled.audit || null, segmentPlan, { actor: { type: 'agent', id: 'website.crawl' } });
      return {
        status: 'OK', scanId: reg.scanId,
        opportunitiesCreated: reg.opportunitiesCreated.length,
        instrumentationRequired: reg.instrumentationRequired.length,
        summaryHash: reg.summaryHash, hasSegmentPlan: !!segmentPlan
      };
    }
  });

  tool({
    name: 'website.audit', description: 'Read the compiled RC35 segment plan for a business scan: segment states, actionable list, fact requests, verification expectations.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, scanId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const scan = input.scanId ? env.store.get('observations', input.scanId) : env.core.latestScan(input.businessId);
      if (!scan) return { status: 'NOT_FOUND', reason: 'no scan recorded for this business' };
      if (!scan.segmentPlan) return { status: 'NOT_ANALYZED', reason: 'scan has observation but no compiled segmentPlan (audit data missing at crawl time)' };
      return {
        status: 'OK', scanId: scan.id, capturedAt: scan.capturedAt,
        summary: scan.segmentPlan.summary,
        actionable: scan.segmentPlan.actionable,
        segments: scan.segmentPlan.segments.map(s => ({ id: s.id, name: s.name, status: s.status, severity: s.severity, awaitingOwnerFacts: s.awaitingOwnerFacts })),
        verificationExpectationCount: (scan.segmentPlan.verificationExpectations || []).length
      };
    }
  });

  tool({
    name: 'website.compare', description: 'Diff two twin snapshots (default: the two latest scans): FIXED / REGRESSED / DETECTED / UNVERIFIED / metric deltas / market deltas.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, fromScanId: { type: 'string' }, toScanId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const twin = env.scheduler.twin(input.businessId);
      if (twin.snapshots.length < 2) return { status: 'NOT_FOUND', reason: 'at least two scans are required to compare' };
      const fromScanId = input.fromScanId || twin.snapshots[twin.snapshots.length - 2].scanId;
      const toScanId = input.toScanId || twin.snapshots[twin.snapshots.length - 1].scanId;
      return { status: 'OK', diff: env.scheduler.diffScans(input.businessId, fromScanId, toScanId) };
    }
  });

  tool({
    name: 'website.verify_fix', description: 'Re-check the previous scan acceptance expectations against a newer observation to see whether fixes landed.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, afterScanId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const twin = env.scheduler.twin(input.businessId);
      if (twin.snapshots.length < 2) return { status: 'NOT_FOUND', reason: 'a before and an after scan are required' };
      const after = input.afterScanId ? env.store.get('observations', input.afterScanId) : env.core.latestScan(input.businessId);
      const before = env.store.get('observations', twin.snapshots[twin.snapshots.length - 2].scanId);
      const expectations = arr(before?.segmentPlan?.verificationExpectations);
      if (!expectations.length) return { status: 'NOT_ANALYZED', reason: 'before-scan has no verification expectations' };
      const results = globalThis.ScoutOilVerifierV3600.verifyExpectations(expectations, after.observation);
      return { status: 'OK', beforeScanId: before.id, afterScanId: after.id, results, aggregate: globalThis.ScoutOilVerifierV3600.aggregateVerification(results) };
    }
  });

  /* --- seo (L0, read from measured observations only) --- */
  tool({
    name: 'seo.get_keywords', description: 'Keyword clusters from the latest measured scan (keyword engine). Reports NOT_COLLECTED when the scan did not measure them.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const scan = env.core.latestScan(input.businessId);
      const clusters = scan?.observation?.keywordEngine?.clusters;
      if (!Array.isArray(clusters)) return { status: 'NOT_COLLECTED', reason: 'keyword clusters were not measured in the latest scan' };
      return { status: 'OK', clusters: clusters.map(c => ({ displayName: c.displayName || c.headTerm, modifierClasses: c.modifierClasses, queries: arr(c.queries).map(q => q.query || q) })) };
    }
  });

  tool({
    name: 'seo.get_serp', description: 'SERP intelligence from the latest measured scan, optionally for one keyword.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, keyword: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const si = env.core.latestScan(input.businessId)?.observation?.searchIntelligence;
      if (!si) return { status: 'NOT_COLLECTED', reason: 'search intelligence was not measured in the latest scan' };
      const paa = arr(si.peopleAlsoAsk);
      const serps = arr(si.serps).filter(s => !input.keyword || String(s.keyword || '').includes(t(input.keyword)));
      return { status: 'OK', peopleAlsoAsk: paa.map(x => x.text || x.query), serps };
    }
  });

  tool({
    name: 'seo.get_content_gaps', description: 'Content gaps: keyword clusters with question/commercial modifiers that have no matching measured page.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const scan = env.core.latestScan(input.businessId);
      const clusters = scan?.observation?.keywordEngine?.clusters;
      const pages = scan?.observation?.pages;
      if (!Array.isArray(clusters) || !Array.isArray(pages)) return { status: 'NOT_COLLECTED', reason: 'content gap analysis needs measured clusters and measured pages' };
      const gaps = clusters
        .map(c => ({ cluster: c.displayName || c.headTerm, modifierClasses: arr(c.modifierClasses) }))
        .filter(c => !pages.some(p => t(p.role) === 'service' || t(p.role) === 'commercial'))
        .filter(c => c.modifierClasses.some(m => ['question', 'commercial', 'comparison'].includes(m)));
      return { status: 'OK', gaps, note: 'gap = cluster has question/commercial modifiers while no service/commercial page is measured' };
    }
  });

  tool({
    name: 'seo.get_local_opportunities', description: 'Local search signals: observed location terms, GBP facts, map-pack metric.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const b = env.store.get('businesses', input.businessId);
      if (!b) return { status: 'NOT_FOUND', reason: 'business not registered' };
      const scan = env.core.latestScan(input.businessId);
      const obs = scan?.observation || {};
      const mapPack = env.analytics.metric(input.businessId, 'map_pack_presence');
      return {
        status: 'OK',
        locationTerms: arr(obs.entity?.locationTermsObserved),
        gbp: b.gbp || null,
        mapPackPresence: mapPack.measured ? mapPack.value : 'NOT_MEASURED'
      };
    }
  });

  /* --- competitor --- */
  tool({
    name: 'competitor.discover', description: 'Register competitors observed in the latest scan as persistent competitor records.',
    autonomyLevel: 'L2', mutates: true,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, competitors: { type: 'array' } }, required: ['businessId'] },
    handler: (input, env) => {
      const b = env.store.get('businesses', input.businessId);
      if (!b) return { status: 'NOT_FOUND', reason: 'business not registered' };
      const scan = env.core.latestScan(input.businessId);
      const observed = arr(input.competitors).length ? arr(input.competitors) : arr(scan?.observation?.competitors);
      if (!observed.length) return { status: 'NOT_COLLECTED', reason: 'no competitor observations available (pass competitors or crawl with competitor collection on)' };
      const added = [];
      for (const c of observed) {
        const rec = { id: 'cmp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6), name: t(c.name), url: t(c.url), source: 'scan', evidenceRefs: [scan?.id].filter(Boolean) };
        if (!rec.name) continue;
        b.competitorIds.push(rec.id);
        added.push(rec);
      }
      b.updatedAt = new Date(env.now()).toISOString();
      env.store.put('businesses', b);
      return { status: 'OK', added: added.map(a => ({ id: a.id, name: a.name, url: a.url })) };
    }
  });

  tool({
    name: 'competitor.compare', description: 'Competition metrics for a business from measured facts (visibility share, SERP overlap).',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const share = env.analytics.metric(input.businessId, 'competitor_visibility_share');
      const overlap = env.analytics.metric(input.businessId, 'serp_overlap');
      if (!share.measured && !overlap.measured) {
        return { status: 'NOT_MEASURED', reason: 'no competition facts ingested yet — competitor tracking has not produced measurements' };
      }
      return {
        status: 'OK',
        competitorVisibilityShare: share.measured ? share.value : 'NOT_MEASURED',
        serpOverlap: overlap.measured ? overlap.value : 'NOT_MEASURED'
      };
    }
  });

  tool({
    name: 'competitor.track', description: 'Schedule weekly competitor monitoring for a business (continuous intelligence).',
    autonomyLevel: 'L4', mutates: true,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const run = env.scheduler.recordJobRun(input.businessId, 'competitor_scan', { outcome: 'SCHEDULED', details: { tracking: true } });
      return { status: 'OK', jobRunId: run.id, cadence: 'weekly', note: 'competitor_scan job state recorded; the runtime worker executes due jobs through competitor.compare' };
    }
  });

  /* --- growth --- */
  tool({
    name: 'growth.get_opportunities', description: 'List opportunities for a business, optionally by status.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, status: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const out = env.store.list('opportunities', o => o.businessId === input.businessId && (!input.status || o.status === input.status));
      return { status: 'OK', count: out.length, opportunities: out };
    }
  });

  tool({
    name: 'growth.rank_opportunities', description: 'Deterministically rank open opportunities: impact x confidence / effort-weight. Unscorable ones are listed, never guessed.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const open = env.store.list('opportunities', o => o.businessId === input.businessId && o.status === 'OPEN');
      const { ranked, unranked } = rankOpportunities(open);
      return {
        status: 'OK',
        ranking: ranked.map((r, i) => ({ position: i + 1, id: r.opportunity.id, title: r.opportunity.title, score: r.score, scoringReason: r.scoringReason, severity: r.opportunity.expectedImpact?.severity || null })),
        unranked: unranked.map(r => ({ id: r.opportunity.id, title: r.opportunity.title, reason: r.scoringReason }))
      };
    }
  });

  tool({
    name: 'growth.create_plan', description: 'Create an objective plus draft growth actions from the top-ranked evidenced opportunities. Acceptance criteria come from the RC35 segment verification expectations.',
    autonomyLevel: 'L2', mutates: true,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, objectiveTitle: { type: 'string' }, top: { type: 'number' } }, required: ['businessId', 'objectiveTitle'] },
    handler: (input, env) => {
      const objective = env.core.createObjective({ businessId: input.businessId, title: input.objectiveTitle, actor: { type: 'agent', id: 'growth.create_plan' } });
      const open = env.store.list('opportunities', o => o.businessId === input.businessId && o.status === 'OPEN');
      const { ranked, unranked } = rankOpportunities(open);
      const topN = input.top && Number.isFinite(input.top) ? Math.max(1, Math.floor(input.top)) : 5;
      const scan = env.core.latestScan(input.businessId);
      const segmentById = new Map(arr(scan?.segmentPlan?.segments).map(s => [s.id, s]));
      const created = [], skipped = [];
      for (const r of ranked.slice(0, topN)) {
        const o = r.opportunity;
        const seg = o.source?.segmentId ? segmentById.get(o.source.segmentId) : null;
        if (!seg) { skipped.push({ opportunityId: o.id, reason: 'no compiled segment contract available — provide implementation spec and acceptance criteria manually via execution.create_task' }); continue; }
        const expectations = arr(scan.segmentPlan.verificationExpectations).filter(v => v.segmentId === seg.id)
          .map(v => ({ id: v.findingId, statement: null, method: v.method, field: v.field, expect: v.expect }));
        const action = env.core.createAction({
          businessId: input.businessId, opportunityId: o.id,
          type: LAYER_TYPE[seg.layer] || 'other',
          priority: { critical: 1, high: 2, medium: 3, low: 4 }[seg.severity] || 3,
          title: `Implement ${seg.name}`,
          implementationSpec: { summary: seg.reason, steps: arr(seg.steps), segmentId: seg.id, promptRef: seg.id },
          requiredFacts: arr(seg.factRequests).map(f => ({ label: f.label, requiredFor: f.requiredFor, blocking: f.blocking })),
          acceptanceCriteria: expectations,
          expectedImpact: o.expectedImpact, effort: o.effort, confidence: o.confidence,
          actor: { type: 'agent', id: 'growth.create_plan' }
        });
        created.push({ actionId: action.id, opportunityId: o.id, score: r.score, title: action.title });
      }
      return { status: 'OK', objectiveId: objective.id, actions: created, skipped, unrankedCount: unranked.length };
    }
  });

  tool({
    name: 'growth.create_action', description: 'Create one draft growth action bound to an opportunity. Derives the implementation spec and acceptance criteria from the RC35 segment when the opportunity came from a scan.',
    autonomyLevel: 'L2', mutates: true,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, opportunityId: { type: 'string' } }, required: ['businessId', 'opportunityId'] },
    handler: (input, env) => {
      const o = env.store.get('opportunities', input.opportunityId);
      if (!o || o.businessId !== input.businessId) return { status: 'NOT_FOUND', reason: 'opportunity not found for this business' };
      const scan = env.core.latestScan(input.businessId);
      const seg = o.source?.segmentId ? arr(scan?.segmentPlan?.segments).find(s => s.id === o.source.segmentId) : null;
      if (!seg) return { status: 'NOT_ANALYZED', reason: 'opportunity has no compiled segment contract; use execution.create_task with explicit spec and acceptance criteria' };
      const expectations = arr(scan.segmentPlan.verificationExpectations).filter(v => v.segmentId === seg.id)
        .map(v => ({ id: v.findingId, statement: null, method: v.method, field: v.field, expect: v.expect }));
      const action = env.core.createAction({
        businessId: input.businessId, opportunityId: o.id,
        type: LAYER_TYPE[seg.layer] || 'other',
        priority: { critical: 1, high: 2, medium: 3, low: 4 }[seg.severity] || 3,
        title: `Implement ${seg.name}`,
        implementationSpec: { summary: seg.reason, steps: arr(seg.steps), segmentId: seg.id, promptRef: seg.id },
        requiredFacts: arr(seg.factRequests).map(f => ({ label: f.label, requiredFor: f.requiredFor, blocking: f.blocking })),
        acceptanceCriteria: expectations,
        actor: { type: 'agent', id: 'growth.create_action' }
      });
      return { status: 'OK', actionId: action.id, acceptanceCount: action.acceptanceCriteria.length, requiredFacts: action.requiredFacts };
    }
  });

  tool({
    name: 'growth.verify_action', description: 'Verify a growth action against a scan observation using its acceptance criteria, and record the verification result on the action.',
    autonomyLevel: 'L3', mutates: true,
    inputSchema: { type: 'object', properties: { actionId: { type: 'string' }, scanId: { type: 'string' } }, required: ['actionId'] },
    handler: (input, env) => verifyActionHandler(input, env)
  });

  /* --- analytics (L0) --- */
  tool({
    name: 'analytics.get_baseline', description: 'Latest measured value of a metric at or before a reference point. NOT_MEASURED when no facts exist.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, metricId: { type: 'string' }, at: { type: 'string' } }, required: ['businessId', 'metricId'] },
    handler: (input, env) => ({ status: 'OK', baseline: env.analytics.baseline(input.businessId, input.metricId, { at: input.at }) })
  });

  tool({
    name: 'analytics.compare_period', description: 'Compare a metric between two periods (e.g. last_30_days vs the previous window).',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, metricId: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } }, required: ['businessId', 'metricId'] },
    handler: (input, env) => ({ status: 'OK', comparison: env.analytics.comparePeriod(input.businessId, input.metricId, { from: input.from || 'last_60_days', to: input.to || 'last_30_days' }) })
  });

  tool({
    name: 'analytics.get_delta', description: 'Metric delta between two periods — identical engine to compare_period, kept as its own tool name for agent ergonomics.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, metricId: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } }, required: ['businessId', 'metricId'] },
    handler: (input, env) => ({ status: 'OK', delta: env.analytics.comparePeriod(input.businessId, input.metricId, { from: input.from || 'last_60_days', to: input.to || 'last_30_days' }) })
  });

  tool({
    name: 'analytics.get_roi', description: 'Return on a growth action: metric deltas always, currency ROI only when the operator configured a monetization map.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { actionId: { type: 'string' }, monetization: { type: 'object' }, cost: { type: 'number' } }, required: ['actionId'] },
    handler: (input, env) => ({ status: 'OK', roi: env.analytics.roi(input.actionId, { monetization: input.monetization, cost: input.cost }) })
  });

  /* --- client (L2) --- */
  tool({
    name: 'client.create_proposal', description: 'Assemble a proposal from evidenced opportunities. Pricing comes from the operator input; without it the pricing section stays PRICING_REQUIRED — never invented.',
    autonomyLevel: 'L2', mutates: true,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, name: { type: 'string' }, opportunityIds: { type: 'array' }, value: { type: 'number' }, currency: { type: 'string' } }, required: ['businessId', 'name'] },
    handler: (input, env) => {
      const b = env.store.get('businesses', input.businessId);
      if (!b) return { status: 'NOT_FOUND', reason: 'business not registered' };
      const opportunities = (arr(input.opportunityIds).length
        ? arr(input.opportunityIds).map(id => env.store.get('opportunities', id)).filter(Boolean)
        : env.store.list('opportunities', o => o.businessId === input.businessId && o.status === 'OPEN'));
      const id = 'prp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      const proposal = {
        id, businessId: input.businessId, name: t(input.name), status: 'DRAFT', createdAt: new Date(env.now()).toISOString(),
        opportunityIds: opportunities.map(o => o.id),
        sections: {
          summary: `Growth proposal for ${b.identity.name} based on ${opportunities.length} evidenced opportunit${opportunities.length === 1 ? 'y' : 'ies'}.`,
          opportunities: opportunities.map(o => ({
            title: o.title, evidenceRefs: o.evidenceRefs, hypothesis: o.hypothesis,
            expectedImpact: o.expectedImpact, impactBasis: o.expectedImpact?.basis || null
          })),
          projectedOutcomes: opportunities.map(o => ({
            title: o.title, estimate: o.expectedImpact || null,
            disclaimer: 'ESTIMATE — projections carry their stated basis and are not measurements'
          })),
          pricing: (typeof input.value === 'number' && isFinite(input.value))
            ? { status: 'OK', value: input.value, currency: t(input.currency) || 'EUR', source: 'operator' }
            : { status: 'PRICING_REQUIRED', reason: 'pricing is an operator fact; the engine never invents a price' }
        }
      };
      env.store.put('proposals', proposal);
      env.ledger.append({
        type: 'proposal_created', entityType: 'proposal', entityId: id, businessId: input.businessId,
        reason: `Proposal drafted from ${opportunities.length} evidenced opportunities.`,
        payload: { opportunityIds: proposal.opportunityIds, pricing: proposal.sections.pricing.status }
      });
      return { status: 'OK', proposalId: id, pricing: proposal.sections.pricing };
    }
  });

  tool({
    name: 'client.create_report', description: 'Performance report: measured KPIs per domain, action statuses, verification outcomes — every number carries its source.',
    autonomyLevel: 'L2', mutates: true,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, period: { type: 'string' } }, required: ['businessId'] },
    handler: (input, env) => {
      const b = env.store.get('businesses', input.businessId);
      if (!b) return { status: 'NOT_FOUND', reason: 'business not registered' };
      const domains = env.analytics.domainOverview(input.businessId);
      const actions = env.store.list('actions', a => a.businessId === input.businessId)
        .map(a => ({ id: a.id, title: a.title, status: a.status, verification: a.verificationResult?.state || null }));
      const id = 'rep_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      const report = {
        id, businessId: input.businessId, period: t(input.period) || 'last_30_days',
        createdAt: new Date(env.now()).toISOString(),
        domains, actions,
        pipeline: env.crm.pipelineOverview(input.businessId)
      };
      env.ledger.append({
        type: 'report_created', entityType: 'report', entityId: id, businessId: input.businessId,
        reason: `Performance report generated for period ${report.period}.`, payload: { actions: actions.length }
      });
      return { status: 'OK', reportId: id, actionCount: actions.length, measuredMetricCount: Object.values(domains).flat().filter(m => m.measured).length };
    }
  });

  /* --- execution --- */
  tool({
    name: 'execution.create_task', description: 'Create a growth action from an explicit operator/agent spec (for opportunities that did not come from a compiled segment).',
    autonomyLevel: 'L2', mutates: true,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' }, opportunityId: { type: 'string' }, title: { type: 'string' }, type: { type: 'string' }, priority: { type: 'number' }, implementationSpec: { type: 'object' }, acceptanceCriteria: { type: 'array' } }, required: ['businessId', 'title', 'implementationSpec', 'acceptanceCriteria'] },
    handler: (input, env) => {
      const action = env.core.createAction({
        businessId: input.businessId, opportunityId: input.opportunityId || null,
        type: input.type, priority: input.priority, title: input.title,
        implementationSpec: input.implementationSpec,
        acceptanceCriteria: input.acceptanceCriteria,
        actor: { type: 'agent', id: 'execution.create_task' }
      });
      return { status: 'OK', actionId: action.id, statusNow: action.status, acceptanceCount: action.acceptanceCriteria.length };
    }
  });

  tool({
    name: 'execution.run_action', description: 'Start an approved growth action and return its implementation package for the coding agent. Requests action approval first when still PROPOSED.',
    autonomyLevel: 'L3', mutates: true,
    inputSchema: { type: 'object', properties: { actionId: { type: 'string' } }, required: ['actionId'] },
    handler: (input, env) => {
      let a = env.store.get('actions', input.actionId);
      if (!a) return { status: 'NOT_FOUND', reason: 'action not found' };
      const actor = { type: 'agent', id: 'execution.run_action' };
      if (a.status === 'PROPOSED') {
        const approval = env.core.requestActionApproval(a.id, { actor });
        return { status: 'PENDING_APPROVAL', actionApprovalId: approval.id, reason: 'action is PROPOSED — an operator must grant approval before execution' };
      }
      if (a.status === 'AWAITING_APPROVAL') {
        const approval = env.store.get('approvals', a.approvalId);
        if (!approval || approval.status !== 'GRANTED') {
          return { status: 'PENDING_APPROVAL', actionApprovalId: a.approvalId, reason: 'operator approval still pending' };
        }
        a = env.core.transitionAction(a.id, 'APPROVED', { actor, reason: 'operator granted the action approval' });
      }
      if (a.status === 'BLOCKED') return { status: 'BLOCKED', reason: 'action is blocked on unconfirmed owner facts' };
      if (a.status !== 'APPROVED') return { status: 'ERROR', reason: `action is ${a.status}, expected APPROVED` };
      const started = env.core.transitionAction(a.id, 'RUNNING', { actor, reason: 'execution.run_action started the implementation.' });
      return {
        status: 'OK', actionId: a.id, statusNow: started.status,
        implementationPackage: {
          title: started.title, type: started.type,
          summary: started.implementationSpec.summary,
          steps: started.implementationSpec.steps,
          acceptanceCriteria: started.acceptanceCriteria,
          requiredFacts: started.requiredFacts,
          segmentPromptRef: started.implementationSpec.promptRef
        }
      };
    }
  });

  tool({
    name: 'execution.verify_action', description: 'Alias of growth.verify_action — verify an action acceptance criteria against a scan and record the result.',
    autonomyLevel: 'L3', mutates: true,
    inputSchema: { type: 'object', properties: { actionId: { type: 'string' }, scanId: { type: 'string' } }, required: ['actionId'] },
    handler: (input, env) => verifyActionHandler(input, env)
  });

  /* --- system (L0) --- */
  tool({
    name: 'system.get_status', description: 'Runtime status: entity counts, pipeline position, due continuous-intelligence jobs.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { businessId: { type: 'string' } } },
    handler: (input, env) => {
      const counts = {};
      for (const c of ['businesses', 'opportunities', 'actions', 'objectives', 'keyResults', 'outcomes', 'approvals', 'ledgerEvents']) counts[c] = env.store.count(c);
      let due = null, pipeline = null;
      if (input.businessId) {
        due = env.scheduler.dueJobs(input.businessId).map(j => j.jobId);
        pipeline = env.crm.pipelineOverview(input.businessId);
      }
      const chain = env.ledger.verifyChain();
      return { status: 'OK', counts, ledgerChainValid: chain.valid, dueJobs: due, pipeline };
    }
  });

  tool({
    name: 'system.explain', description: 'Answer "why did Growth OS recommend this?": the full evidence and decision chain for an entity.',
    autonomyLevel: 'L0', mutates: false,
    inputSchema: { type: 'object', properties: { entityType: { type: 'string' }, entityId: { type: 'string' } }, required: ['entityType', 'entityId'] },
    handler: (input, env) => ({ status: 'OK', explanation: env.ledger.explain(input.entityType, input.entityId) })
  });

  /* Shared verification handler for growth.verify_action / execution.verify_action. */
  function verifyActionHandler(input, env) {
    const a = env.store.get('actions', input.actionId);
    if (!a) return { status: 'NOT_FOUND', reason: 'action not found' };
    if (!['RUNNING', 'VERIFYING', 'COMPLETED', 'REGRESSED'].includes(a.status)) {
      return { status: 'ERROR', reason: `action is ${a.status}; verify after execution.start or on a completed action (for regression checks)` };
    }
    const scan = input.scanId ? env.store.get('observations', input.scanId) : env.core.latestScan(a.businessId);
    if (!scan) return { status: 'NOT_FOUND', reason: 'no scan observation available to verify against' };
    const results = globalThis.ScoutOilVerifierV3600.verifyExpectations(
      a.acceptanceCriteria.map(c => ({ findingId: c.id, statement: c.statement, method: c.method, field: c.field, expect: c.expect })),
      scan.observation
    );
    const aggregate = globalThis.ScoutOilVerifierV3600.aggregateVerification(results);
    const action = env.core.recordVerification(input.actionId, {
      state: aggregate.state,
      acceptance: results,
      verifiedAgainstScanId: scan.id,
      evidenceRefs: [scan.id]
    }, { actor: { type: 'agent', id: 'growth.verify_action' }, reason: `Verified against scan ${scan.id}: ${aggregate.reason}.` });
    return {
      status: 'OK', actionId: input.actionId, verificationState: aggregate.state, actionStatus: action.status,
      acceptance: results.map(r => ({ findingId: r.findingId, result: r.result, detail: r.detail || null }))
    };
  }

  /* ---------- agent: policy + invoke + approvals + MCP ---------- */

  function createAgent(deps) {
    const { store, ledger, core, crm, analytics, scheduler, outreach, hooks = {}, now = () => Date.now(), idFactory } = deps || {};
    if (!store || !ledger || !core || !crm || !analytics || !scheduler || !outreach) throw new Error('createAgent: all services are required');
    let policy = { ...DEFAULT_POLICY, ...(deps?.policy || {}) };

    const env = () => ({ store, ledger, core, crm, analytics, scheduler, outreach, hooks, policy, now });
    const byName = new Map(TOOLS.map(tl => [tl.name, tl]));

    function recordToolCall(entry) {
      store.put('toolCalls', entry);
      return entry;
    }

    /* invoke(name, input, { actor, preApprovalId }) */
    function invoke(name, input = {}, opts = {}) {
      /* The permanent blocklist is checked BEFORE anything else — before the registry,
         before the policy — so a destructive operation can never be reached by any path. */
      if (PERMANENTLY_BLOCKED.includes(name)) {
        ledger.append({ type: 'tool_blocked', entityType: 'agent_tool', entityId: name, reason: 'PERMANENTLY_BLOCKED: destructive operations are blocked at every autonomy level.', payload: { name } });
        return { status: 'BLOCKED', reason: `${name} is permanently blocked — destructive production operations never run autonomously` };
      }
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
          payload: { toolName: name, input },
          requestedBy: opts.actor || { type: 'agent', id: 'growth-agent' }
        });
        recordToolCall({ id: approval.payload ? 'tc_' + approval.id.slice(4) : 'tc_x', toolName: name, input, at: new Date(now()).toISOString(), status: 'PENDING_APPROVAL', approvalId: approval.id });
        ledger.append({ type: 'tool_blocked', entityType: 'agent_tool', entityId: name, reason: `Awaiting human approval for mutating tool ${name}.`, payload: { name, approvalId: approval.id } });
        return {
          status: 'PENDING_APPROVAL', approvalId: approval.id, tool: name,
          wouldDo: { description: tl.description, autonomyLevel: tl.autonomyLevel, input }
        };
      }
      let result;
      try {
        result = tl.handler(input, env());
      } catch (e) {
        recordToolCall({ id: 'tc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7), toolName: name, input, at: new Date(now()).toISOString(), status: 'ERROR', error: String(e.message || e) });
        ledger.append({ type: 'tool_failed', entityType: 'agent_tool', entityId: name, reason: String(e.message || e), payload: { name } });
        return { status: 'ERROR', reason: String(e.message || e) };
      }
      const callId = 'tc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      recordToolCall({ id: callId, toolName: name, input, at: new Date(now()).toISOString(), status: result?.status || 'OK', result });
      ledger.append({
        type: 'tool_invoked', entityType: 'agent_tool_call', entityId: callId,
        reason: `${name} -> ${result?.status || 'OK'}`, payload: { name, status: result?.status || 'OK' }
      });
      return result;
    }

    /* approveToolCall executes the stored payload after the human grants the approval. */
    function approveToolCall(approvalId, input = {}) {
      const approval = store.get('approvals', approvalId);
      if (!approval || approval.kind !== 'agent_tool_call') return { status: 'NOT_FOUND', reason: 'agent-tool approval not found' };
      if (approval.status !== 'PENDING') return { status: 'ERROR', reason: `approval is ${approval.status}` };
      const { toolName, input: toolInput } = approval.payload || {};
      const actor = input.actor || { type: 'operator', id: 'operator' };
      const granted = core.grantApproval(approvalId, { actor, note: input.note });
      if (!granted || granted.status !== 'GRANTED') return { status: 'ERROR', reason: 'approval could not be granted' };
      ledger.append({ type: 'tool_approved', entityType: 'agent_tool', entityId: toolName, actor, reason: input.note || `Operator approved ${toolName}.`, payload: { name: toolName, approvalId } });
      const result = invoke(toolName, toolInput, { actor, preApprovalId: approvalId });
      return { status: 'EXECUTED', tool: toolName, approvalId, result };
    }

    function rejectToolCall(approvalId, input = {}) {
      const approval = store.get('approvals', approvalId);
      if (!approval || approval.kind !== 'agent_tool_call') return { status: 'NOT_FOUND', reason: 'agent-tool approval not found' };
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
      if (!Object.keys(patch).length) return { status: 'ERROR', reason: 'no recognized policy fields in patch' };
      policy = { ...policy, ...patch };
      ledger.append({ type: 'policy_changed', entityType: 'policy', entityId: 'agent-policy', actor, reason: t(input.reason), payload: patch });
      return { status: 'OK', policy };
    }

    /* ---------- MCP wire format ---------- */
    const mcp = {
      protocolVersion: '2024-11-05',
      listTools() {
        return {
          protocolVersion: mcp.protocolVersion,
          capabilities: { tools: {} },
          tools: TOOLS.map(tl => ({ name: tl.name, description: tl.description, inputSchema: tl.inputSchema }))
        };
      },
      call(name, args, opts) { return invoke(name, args || {}, opts); },
      /* handle(rawJsonRpcMessageString) -> JSON-RPC response object */
      handle(message) {
        let msg = message;
        if (typeof message === 'string') {
          try { msg = JSON.parse(message); } catch { return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }; }
        }
        const reply = (result) => ({ jsonrpc: '2.0', id: msg?.id ?? null, result });
        const fail = (code, message) => ({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code, message } });
        if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'Invalid Request');
        if (msg.method === 'initialize') {
          return reply({ protocolVersion: mcp.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'growth-os-oil', version: 'rc36' } });
        }
        if (msg.method === 'tools/list') return reply(mcp.listTools());
        if (msg.method === 'tools/call') {
          const name = msg.params?.name;
          const args = msg.params?.arguments || {};
          if (typeof name !== 'string') return fail(-32602, 'Invalid params: name required');
          const result = invoke(name, args, { actor: { type: 'agent', id: 'mcp-client' } });
          const isError = ['ERROR', 'BLOCKED', 'UNKNOWN_TOOL', 'NOT_FOUND'].includes(result?.status);
          return reply({
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            isError: isError === true
          });
        }
        return fail(-32601, `Method not found: ${msg.method}`);
      }
    };

    return Object.freeze({
      kind: 'scout-oil-agent',
      version: 'rc36-oil-agent-v1',
      AUTONOMY_LEVELS, LEVEL_RANK, PERMANENTLY_BLOCKED,
      invoke, approveToolCall, rejectToolCall, setPolicy,
      getPolicy: () => ({ ...policy }),
      toolNames: Object.freeze(TOOLS.map(tl => tl.name)),
      toolByName: (name) => (byName.has(name) ? { ...byName.get(name), handler: undefined } : null),
      mcp
    });
  }

  /* ---------- runtime assembler: wires every OIL service consistently ---------- */
  function createRuntime(deps = {}) {
    const { now = () => Date.now(), idFactory, initialState, policy, hooks } = deps;
    const store = globalThis.ScoutOilStoreV3600.createStore(initialState);
    const ledger = globalThis.ScoutOilLedgerV3600.createLedger({ store, now, idFactory });
    const analytics = globalThis.ScoutOilAnalyticsV3600.createAnalytics({ store, ledger, now });
    const core = globalThis.ScoutOilCoreV3600.createCore({ store, ledger, now, idFactory, metricRegistry: globalThis.ScoutOilAnalyticsV3600.METRICS });
    const crm = globalThis.ScoutOilCrmV3600.createCrm({ core, store, ledger, now });
    const scheduler = globalThis.ScoutOilSchedulerV3600.createScheduler({ store, ledger, now, analytics });
    const outreach = globalThis.ScoutOilOutreachV3600.createOutreach({ store, ledger, now });
    const agent = createAgent({ store, ledger, core, crm, analytics, scheduler, outreach, policy, hooks, now, idFactory });
    return Object.freeze({
      version: 'rc36-oil-runtime-v1',
      store, ledger, core, crm, analytics, scheduler, outreach, agent,
      modelRouter: globalThis.ScoutOilModelRouterV3600,
      verifier: globalThis.ScoutOilVerifierV3600,
      verifyChain: () => ledger.verifyChain(),
      snapshot: () => store.snapshot(),
      restore: (snap) => store.restore(snap)
    });
  }

  globalThis.ScoutOilAgentV3600 = Object.freeze({
    version: 'rc36-oil-agent-v1',
    AUTONOMY_LEVELS, LEVEL_RANK, PERMANENTLY_BLOCKED, DEFAULT_POLICY,
    TOOLS: Object.freeze(TOOLS.map(tl => ({ ...tl, handler: undefined }))),
    scoreOpportunity, rankOpportunities,
    createAgent, createRuntime
  });
})();

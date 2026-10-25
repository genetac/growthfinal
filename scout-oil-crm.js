/* RC36 — Business Intelligence CRM: a 12-stage commercial pipeline that connects
   Scout discovery to agency operations. Every forward transition is guarded by
   evidence the system already holds (scans, opportunities, proposals, outreach,
   deals, actions, key results) — a stage is claimed, never assumed.
   Negative exits (DISQUALIFIED / CHURNED) are allowed with a mandatory reason. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();

  const STAGES = Object.freeze([
    'DISCOVERED', 'IDENTITY_CONFIRMED', 'RESEARCHING', 'ANALYZED', 'OPPORTUNITY_FOUND',
    'PROPOSAL_READY', 'CONTACTED', 'INTERESTED', 'CLIENT', 'IMPLEMENTING', 'MONITORING', 'GROWING'
  ]);
  const EXIT_STAGES = Object.freeze(['DISQUALIFIED', 'CHURNED']);

  function createCrm(deps) {
    const { core, store, ledger, now = () => Date.now() } = deps || {};
    if (!core || !store || !ledger) throw new Error('createCrm: core, store and ledger are required');

    const getBusiness = (id) => {
      const b = store.get('businesses', id);
      if (!b) throw new Error(`Business not found: ${id}`);
      return b;
    };

    /* Guard table: what must be TRUE in the system before a stage may be claimed. */
    const GUARDS = {
      IDENTITY_CONFIRMED: (b) => (b.legal || b.addresses.length > 0 || (b.website && b.website.url) || (b.gbp && b.gbp.verified === true))
        ? null : 'Confirm identity first: legal identity, an address, a website URL, or a verified GBP.',
      RESEARCHING: (b) => b.scanHistory.length >= 1 ? null : 'A scan must be recorded before research can be claimed.',
      ANALYZED: (b) => {
        const last = b.scanHistory[b.scanHistory.length - 1];
        return last && last.segmentPlan ? null : 'The latest scan needs a compiled segmentPlan (auditV2 + RC35 segment compiler) before analysis can be claimed.';
      },
      OPPORTUNITY_FOUND: (b) => b.opportunityIds.some(id => ['OPEN', 'PLANNED', 'IN_PROGRESS', 'ACTIONED', 'REALIZED'].includes(store.get('opportunities', id)?.status))
        ? null : 'At least one open opportunity with evidence must exist first.',
      PROPOSAL_READY: (b) => store.list('proposals', p => p.businessId === b.id).length > 0
        ? null : 'Create a proposal for this business first.',
      CONTACTED: (b) => store.list('outreachMessages', m => m.businessId === b.id && m.status !== 'BOUNCED' && m.proposalId).length > 0
        ? null : 'Outreach referencing a proposal must be sent before CONTACTED can be claimed.',
      INTERESTED: (b) => store.list('outreachMessages', m => m.businessId === b.id && m.response && m.response.class === 'POSITIVE').length > 0
        ? null : 'A POSITIVE response must be recorded before INTERESTED can be claimed.',
      CLIENT: (b) => store.list('deals', d => d.businessId === b.id && d.status === 'ACCEPTED').length > 0
        ? null : 'An accepted deal must exist before CLIENT can be claimed.',
      IMPLEMENTING: (b) => b.actionIds.some(id => ['APPROVED', 'RUNNING', 'VERIFYING'].includes(store.get('actions', id)?.status))
        ? null : 'At least one approved/running action is required for IMPLEMENTING.',
      MONITORING: (b) => b.actionIds.some(id => store.get('actions', id)?.status === 'COMPLETED')
        ? null : 'At least one verified-completed action is required for MONITORING.',
      GROWING: (b) => {
        const krAchieved = store.list('keyResults', k => k.businessId === b.id && k.status === 'ACHIEVED').length > 0;
        const positiveOutcome = store.list('outcomes', o => o.businessId === b.id && o.deltaVsActionBaseline != null && o.deltaVsActionBaseline > 0).length > 0;
        return (krAchieved || positiveOutcome) ? null : 'GROWING requires a measured key result achieved or a positive recorded outcome — growth is measured, not declared.';
      }
    };

    function moveStage(businessId, toStage, input = {}) {
      const b = getBusiness(businessId);
      const from = b.pipeline.stage;
      const reason = t(input.reason);

      if (EXIT_STAGES.includes(toStage)) {
        const minIndex = STAGES.indexOf('CLIENT');
        const at = STAGES.indexOf(from);
        if (toStage === 'CHURNED' && at < minIndex) throw new Error('moveStage: CHURNED is only reachable from CLIENT onward (use DISQUALIFIED before that).');
        if (toStage === 'DISQUALIFIED' && at >= minIndex) throw new Error('moveStage: DISQUALIFIED is only reachable before CLIENT (use CHURNED from CLIENT onward).');
        if (!reason) throw new Error(`moveStage: moving to ${toStage} requires a reason.`);
        b.pipeline.stage = toStage;
        b.pipeline.stageHistory.push({ stage: toStage, at: new Date(now()).toISOString(), reason });
        if (toStage === 'CHURNED') b.commercial.relationship = 'churned';
        store.put('businesses', b);
        ledger.append({
          type: 'pipeline_moved', entityType: 'business', entityId: businessId, businessId,
          actor: input.actor, evidenceRefs: [], reason: reason || `Pipeline ${from} -> ${toStage}.`,
          payload: { from, to: toStage }
        });
        return store.get('businesses', businessId);
      }

      if (!STAGES.includes(toStage)) throw new Error(`moveStage: unknown stage ${toStage}`);
      if (from === toStage) throw new Error(`moveStage: business is already at ${toStage}`);
      const fromIndex = STAGES.indexOf(from);
      const toIndex = STAGES.indexOf(toStage);
      /* Sequential forward moves only — this single rule prevents both skipping
         and any backward slide, including post-CLIENT. */
      if (toIndex !== fromIndex + 1) {
        throw new Error(`moveStage: stages are walked one at a time in order — ${from} -> ${toStage} skips ${toIndex - fromIndex - 1} guarded stage(s).`);
      }
      const guard = GUARDS[toStage];
      const block = guard ? guard(b) : null;
      if (block) throw new Error(`moveStage: cannot claim ${toStage}. ${block}`);

      b.pipeline.stage = toStage;
      b.pipeline.stageHistory.push({ stage: toStage, at: new Date(now()).toISOString(), reason: reason || null });
      if (toStage === 'CLIENT') {
        b.commercial.relationship = 'client';
        b.commercial.since = new Date(now()).toISOString();
      }
      store.put('businesses', b);
      ledger.append({
        type: 'pipeline_moved', entityType: 'business', entityId: businessId, businessId,
        actor: input.actor, evidenceRefs: [], reason: reason || `Guard satisfied for ${toStage}; moved from ${from}.`,
        payload: { from, to: toStage }
      });
      return store.get('businesses', businessId);
    }

    function pipelineOverview(businessId) {
      const b = getBusiness(businessId);
      const stage = b.pipeline.stage;
      const nextIndex = STAGES.indexOf(stage) + 1;
      const next = STAGES[nextIndex];
      return {
        businessId, stage,
        next: next || null,
        nextGuardSatisfied: next ? (GUARDS[next] ? !GUARDS[next](b) : true) : null,
        nextGuardRequirement: next ? (GUARDS[next] ? GUARDS[next](b) : null) : null,
        stageHistory: b.pipeline.stageHistory.slice()
      };
    }

    /* ---------- Deals ---------- */

    function createDeal(input) {
      const businessId = t(input?.businessId);
      getBusiness(businessId);
      const id = 'deal_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      const deal = {
        id, businessId,
        serviceTier: t(input?.serviceTier) || 'growth-os-core',
        value: typeof input?.value === 'number' && isFinite(input.value) ? input.value : null,
        currency: t(input?.currency) || 'EUR',
        status: 'DRAFT', proposalId: input?.proposalId || null,
        createdAt: new Date(now()).toISOString(), signedAt: null
      };
      store.put('deals', deal);
      const b = getBusiness(businessId);
      b.commercial.dealIds.push(id);
      store.put('businesses', b);
      ledger.append({
        type: 'deal_created', entityType: 'deal', entityId: id, businessId,
        reason: `Deal drafted: ${deal.serviceTier}.`, payload: { value: deal.value, currency: deal.currency }
      });
      return store.get('deals', id);
    }

    function decideDeal(dealId, decision, input = {}) {
      const d = store.get('deals', dealId);
      if (!d) throw new Error(`Deal not found: ${dealId}`);
      if (d.status !== 'DRAFT' && d.status !== 'PROPOSED') throw new Error(`decideDeal: deal is ${d.status}, decisions apply to DRAFT/PROPOSED`);
      const reason = t(input.reason);
      if (!reason) throw new Error('decideDeal: a reason is required — commercial decisions are recorded.');
      if (decision === 'accept') {
        d.status = 'ACCEPTED'; d.signedAt = new Date(now()).toISOString();
        store.put('deals', d);
        ledger.append({ type: 'deal_accepted', entityType: 'deal', entityId: dealId, businessId: d.businessId, reason, payload: { value: d.value } });
      } else if (decision === 'reject') {
        d.status = 'REJECTED';
        store.put('deals', d);
        ledger.append({ type: 'deal_rejected', entityType: 'deal', entityId: dealId, businessId: d.businessId, reason, payload: {} });
      } else if (decision === 'churn') {
        if (d.status !== 'ACCEPTED') throw new Error('decideDeal: churn applies to ACCEPTED deals');
        d.status = 'CHURNED';
        store.put('deals', d);
        ledger.append({ type: 'deal_churned', entityType: 'deal', entityId: dealId, businessId: d.businessId, reason, payload: {} });
      } else throw new Error(`decideDeal: unknown decision ${decision}`);
      return store.get('deals', dealId);
    }

    return Object.freeze({
      kind: 'scout-oil-crm',
      version: 'rc36-oil-crm-v1',
      STAGES, EXIT_STAGES,
      moveStage, pipelineOverview,
      createDeal, decideDeal
    });
  }

  globalThis.ScoutOilCrmV3600 = Object.freeze({
    version: 'rc36-oil-crm-v1',
    STAGES, EXIT_STAGES, createCrm
  });
})();

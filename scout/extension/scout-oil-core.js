/* RC36 — Core domain primitives: Business (persistent entity + digital twin),
   Opportunity, GrowthAction, Objective, KeyResult, Outcome, Approval.
   Honesty rules enforced here, mirroring RC35:
   - An opportunity never exists without evidence references.
   - An action never exists without an implementation spec and acceptance criteria.
   - An action blocked on owner facts cannot be approved until those facts are supplied.
   - A key result never reports progress without a measured update.
   - UNVERIFIED segments from RC35 become instrumentation requests, never opportunities. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();
  const num = v => (typeof v === 'number' && isFinite(v)) ? v : null;
  const iso = nowFn => new Date(nowFn()).toISOString();
  const arr = v => Array.isArray(v) ? v : [];
  const SEV_RANK = { critical: 4, high: 3, medium: 2, low: 1 };
  const EFFORT_WEIGHT = { low: 1, medium: 1.5, high: 2.5 };

  const OPPORTUNITY_STATUS = Object.freeze(['OPEN', 'PLANNED', 'IN_PROGRESS', 'ACTIONED', 'REALIZED', 'DISMISSED', 'INVALIDATED']);
  const ACTION_STATUS = Object.freeze(['PROPOSED', 'AWAITING_APPROVAL', 'APPROVED', 'BLOCKED', 'RUNNING', 'VERIFYING', 'COMPLETED', 'FAILED', 'REGRESSED', 'UNVERIFIABLE', 'CANCELLED']);
  const VERIFICATION_STATES = Object.freeze(['FIXED', 'PARTIAL', 'NOT_FIXED', 'REGRESSED', 'NEW', 'UNVERIFIABLE']);
  const OBJECTIVE_STATUS = Object.freeze(['DRAFT', 'ACTIVE', 'ACHIEVED', 'MISSED', 'RETIRED']);

  /* Guarded state machine for GrowthActions. */
  const ACTION_TRANSITIONS = Object.freeze({
    PROPOSED: ['AWAITING_APPROVAL', 'CANCELLED'],
    AWAITING_APPROVAL: ['APPROVED', 'PROPOSED', 'CANCELLED'],
    APPROVED: ['RUNNING', 'BLOCKED', 'CANCELLED'],
    BLOCKED: ['APPROVED', 'CANCELLED'],
    RUNNING: ['VERIFYING', 'BLOCKED', 'CANCELLED', 'COMPLETED', 'FAILED', 'REGRESSED', 'UNVERIFIABLE'],
    VERIFYING: ['COMPLETED', 'FAILED', 'REGRESSED', 'UNVERIFIABLE'],
    COMPLETED: ['REGRESSED'],
    FAILED: [], REGRESSED: [], UNVERIFIABLE: [], CANCELLED: []
  });

  function createCore(deps) {
    const { store, ledger, now = () => Date.now(), idFactory } = deps || {};
    if (!store || !ledger) throw new Error('createCore: store and ledger are required');
    const nextId = idFactory || ((p) => p + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7));
    const stamp = () => iso(now);
    const metricIds = () => (deps.metricRegistry ? Object.keys(deps.metricRegistry) : null);

    const need = (entity, type, id) => {
      const e = store.get(type, id);
      if (!e) throw new Error(`${entity} not found: ${id}`);
      return e;
    };
    const mustBeMeasured = (value, label) => {
      if (value === undefined || value === null) return null;
      return value;
    };

    /* ---------- Business ---------- */

    function registerBusiness(input) {
      const name = t(input?.identity?.name);
      if (!name) throw new Error('registerBusiness: identity.name is required');
      const evidenceRefs = arr(input?.evidenceRefs).map(t).filter(Boolean);
      if (!evidenceRefs.length) {
        throw new Error('registerBusiness: at least one evidenceRef is required — a business entity must be grounded in an observation, never invented.');
      }
      const id = input?.id || nextId('biz');
      const business = {
        id,
        createdAt: stamp(),
        updatedAt: stamp(),
        identity: {
          name,
          displayName: t(input?.identity?.displayName) || name,
          category: t(input?.identity?.category) || null,
          segmentClass: t(input?.identity?.segmentClass) || null,
          primaryUrl: t(input?.identity?.primaryUrl) || null,
          locale: t(input?.identity?.locale) || null
        },
        legal: input?.legal || null,
        addresses: arr(input?.addresses).slice(),
        owners: arr(input?.owners).slice(),
        contacts: [],
        website: input?.website || null,
        gbp: input?.gbp || null,
        social: arr(input?.social).slice(),
        competitorIds: [],
        keywords: arr(input?.keywords).slice(),
        scanHistory: [],
        opportunityIds: [],
        actionIds: [],
        objectiveIds: [],
        pipeline: { stage: 'DISCOVERED', stageHistory: [{ stage: 'DISCOVERED', at: stamp(), eventId: null }] },
        commercial: { relationship: 'none', since: null, dealIds: [] },
        evidenceRefs,
        tags: arr(input?.tags).slice()
      };
      store.put('businesses', business);
      ledger.append({
        type: 'business_registered', entityType: 'business', entityId: id, businessId: id,
        actor: input?.actor, evidenceRefs, reason: t(input?.reason) || 'Business identified from scan evidence.',
        payload: { name, category: business.identity.category }
      });
      return store.get('businesses', id);
    }

    function confirmIdentity(businessId, input) {
      const b = need('Business', 'businesses', businessId);
      const evidenceRefs = arr(input?.evidenceRefs).map(t).filter(Boolean);
      if (!evidenceRefs.length) throw new Error('confirmIdentity: evidenceRefs required');
      if (input?.legal) b.legal = input.legal;
      if (Array.isArray(input?.addresses)) b.addresses = input.addresses.slice();
      if (Array.isArray(input?.owners)) b.owners = input.owners.slice();
      b.updatedAt = stamp();
      store.put('businesses', b);
      ledger.append({
        type: 'identity_confirmed', entityType: 'business', entityId: businessId, businessId,
        actor: input?.actor, evidenceRefs, reason: t(input?.reason) || 'Identity facts confirmed against evidence.',
        payload: { legal: !!b.legal, addresses: b.addresses.length, owners: b.owners.length }
      });
      return store.get('businesses', businessId);
    }

    function addContact(businessId, contact) {
      const b = need('Business', 'businesses', businessId);
      const c = {
        id: nextId('con'), name: t(contact?.name) || null, role: t(contact?.role) || null,
        channel: t(contact?.channel), value: t(contact?.value),
        source: contact?.source === 'owner' ? 'owner' : 'observed',
        evidenceRefs: arr(contact?.evidenceRefs).map(t).filter(Boolean)
      };
      if (!c.channel || !c.value) throw new Error('addContact: channel and value are required');
      if (c.source === 'observed' && !c.evidenceRefs.length) {
        throw new Error('addContact: observed contacts require evidenceRefs — the engine never invents contact details.');
      }
      b.contacts.push(c);
      b.updatedAt = stamp();
      store.put('businesses', b);
      ledger.append({
        type: 'contact_added', entityType: 'business', entityId: businessId, businessId,
        evidenceRefs: c.evidenceRefs, reason: `Contact ${c.channel} added from ${c.source} source.`,
        payload: { contactId: c.id, source: c.source }
      });
      return c;
    }

    /* ---------- Digital twin: registerScan is THE RC35 integration point ---------- */

    /* registerScan(businessId, observation, audit, segmentPlan) —
       stores a twin snapshot and derives Opportunities from actionable RC35 segments.
       UNVERIFIED segments never become opportunities; they become instrumentation
       requests for the scheduler, because no defect has been established. */
    function registerScan(businessId, observation, audit, segmentPlan, opts = {}) {
      const b = need('Business', 'businesses', businessId);
      if (!observation || !t(observation.finalUrl)) throw new Error('registerScan: observation.finalUrl is required');
      const scanId = t(observation.runId) || nextId('scan');
      const capturedAt = t(observation.capturedAt) || stamp();

      store.put('observations', {
        id: scanId, businessId, capturedAt,
        finalUrl: t(observation.finalUrl),
        observation: JSON.parse(JSON.stringify(observation)),
        audit: audit ? JSON.parse(JSON.stringify(audit)) : null,
        segmentPlan: segmentPlan ? JSON.parse(JSON.stringify(segmentPlan)) : null
      });

      const summaryHash = ScoutOilLedgerV3600.hashString(ScoutOilLedgerV3600.canonicalize(
        (audit?.states || []).map(s => ({ id: s.id, state: s.state }))
      ));
      const stateCounts = {};
      for (const s of arr(audit?.states)) stateCounts[s.state] = (stateCounts[s.state] || 0) + 1;
      b.scanHistory.push({ scanId, capturedAt, finalUrl: t(observation.finalUrl), summaryHash, stateCounts, segmentPlan: !!segmentPlan });
      b.updatedAt = stamp();
      store.put('businesses', b);

      const created = [];
      const instrumentationRequired = [];
      const actionableStates = new Set(['REQUIRED', 'PARTIAL', 'PARTIAL_UNVERIFIED']);

      for (const seg of arr(segmentPlan?.segments)) {
        if (seg.status === 'UNVERIFIED') {
          instrumentationRequired.push({
            segmentId: seg.id, reason: seg.reason,
            missingObservationFields: arr(seg.missingObservationFields)
          });
          continue;
        }
        if (!actionableStates.has(seg.status)) continue;

        const severityRank = SEV_RANK[seg.severity] || 0;
        const confidence = Math.min(0.95, Math.max(0.3,
          0.5 + severityRank * 0.1 - (seg.status === 'PARTIAL_UNVERIFIED' ? 0.15 : 0) - (seg.status === 'PARTIAL' ? 0.05 : 0)
        ));
        const opp = createOpportunity({
          businessId,
          title: `${seg.name} — ${seg.status === 'REQUIRED' ? 'defect established' : 'partial defect established'}`,
          hypothesis: seg.reason,
          source: { type: 'segment', segmentId: seg.id, scanId, checkIds: arr(seg.checkStates).map(c => c.id) },
          evidenceRefs: [seg.id, ...arr(seg.checkStates).filter(c => c.state === 'FAIL').flatMap(c => c.id && [c.id] || [])],
          expectedImpact: {
            primaryMetric: null, direction: null,
            estimatedLiftLow: null, estimatedLiftHigh: null,
            basis: 'severity', severity: seg.severity || 'medium'
          },
          effort: severityRank >= 3 ? 'medium' : 'low',
          confidence,
          actor: opts.actor
        });
        created.push(opp);
      }

      ledger.append({
        type: 'scan_recorded', entityType: 'business', entityId: businessId, businessId,
        evidenceRefs: [scanId], reason: `Scan stored as twin snapshot ${scanId}.`,
        payload: { scanId, finalUrl: t(observation.finalUrl), opportunitiesCreated: created.length, instrumentationRequired: instrumentationRequired.length }
      });

      return { scanId, opportunitiesCreated: created, instrumentationRequired, summaryHash };
    }

    function latestScan(businessId) {
      const b = need('Business', 'businesses', businessId);
      const last = b.scanHistory[b.scanHistory.length - 1];
      return last ? store.get('observations', last.scanId) : null;
    }

    /* ---------- Opportunity ---------- */

    function createOpportunity(input) {
      const businessId = t(input?.businessId);
      need('Business', 'businesses', businessId);
      const evidenceRefs = arr(input?.evidenceRefs).map(t).filter(Boolean);
      if (!evidenceRefs.length) {
        throw new Error('createOpportunity: evidenceRefs are required — an opportunity without evidence is a guess, and guesses are not allowed.');
      }
      const source = input?.source || { type: 'manual', checkIds: [] };
      const id = nextId('opp');
      const opportunity = {
        id, businessId, detectedAt: stamp(), updatedAt: stamp(),
        source: { type: t(source.type) || 'manual', segmentId: source.segmentId || null, scanId: source.scanId || null, checkIds: arr(source.checkIds).slice() },
        title: t(input?.title) || 'Untitled opportunity',
        hypothesis: t(input?.hypothesis),
        evidenceRefs,
        expectedImpact: input?.expectedImpact || null,
        effort: ['low', 'medium', 'high'].includes(input?.effort) ? input.effort : 'medium',
        confidence: Math.min(1, Math.max(0, num(input?.confidence) ?? 0.5)),
        status: 'OPEN', dismissalReason: null, invalidationReason: null,
        actionIds: []
      };
      if (opportunity.expectedImpact && !['severity', 'evidence', 'operator', 'estimate'].includes(opportunity.expectedImpact.basis)) {
        throw new Error('createOpportunity: expectedImpact.basis must be one of severity|evidence|operator|estimate — impact claims need a stated basis.');
      }
      store.put('opportunities', opportunity);
      const b = need('Business', 'businesses', businessId);
      b.opportunityIds.push(id);
      b.updatedAt = stamp();
      store.put('businesses', b);
      ledger.append({
        type: 'opportunity_created', entityType: 'opportunity', entityId: id, businessId,
        actor: input?.actor, evidenceRefs,
        reason: t(input?.hypothesis) || 'Opportunity created from evidence.',
        model: input?.model || null, confidence: opportunity.confidence,
        payload: { title: opportunity.title, source: opportunity.source.type, segmentId: opportunity.source.segmentId }
      });
      return store.get('opportunities', id);
    }

    function dismissOpportunity(opportunityId, input) {
      const o = need('Opportunity', 'opportunities', opportunityId);
      const reason = t(input?.reason);
      if (!reason) throw new Error('dismissOpportunity: a reason is required — dismissal is a decision and decisions are recorded.');
      o.status = 'DISMISSED'; o.dismissalReason = reason; o.updatedAt = stamp();
      store.put('opportunities', o);
      ledger.append({
        type: 'opportunity_dismissed', entityType: 'opportunity', entityId: opportunityId, businessId: o.businessId,
        actor: input?.actor, evidenceRefs: o.evidenceRefs, reason, payload: {}
      });
      return store.get('opportunities', opportunityId);
    }

    function invalidateOpportunity(opportunityId, input) {
      const o = need('Opportunity', 'opportunities', opportunityId);
      const reason = t(input?.reason);
      if (!reason) throw new Error('invalidateOpportunity: a reason is required.');
      o.status = 'INVALIDATED'; o.invalidationReason = reason; o.updatedAt = stamp();
      store.put('opportunities', o);
      ledger.append({
        type: 'opportunity_invalidated', entityType: 'opportunity', entityId: opportunityId, businessId: o.businessId,
        actor: input?.actor, evidenceRefs: input?.evidenceRefs || o.evidenceRefs, reason, payload: {}
      });
      return store.get('opportunities', opportunityId);
    }

    /* ---------- Approval primitive (shared by actions and agent tool calls) ---------- */

    function requestApproval(input) {
      const id = nextId('apr');
      const approval = {
        id, kind: t(input?.kind) || 'action',
        refType: t(input?.refType) || 'growth_action', refId: t(input?.refId) || null,
        summary: t(input?.summary),
        payload: input?.payload || {},
        requestedBy: input?.requestedBy || { type: 'engine', id: 'scout' },
        requestedAt: stamp(),
        status: 'PENDING', decidedBy: null, decidedAt: null,
        note: null, rejectionReason: null, resultRef: null
      };
      if (!approval.summary) throw new Error('requestApproval: summary is required — an approver must be told what they are approving.');
      store.put('approvals', approval);
      ledger.append({
        type: 'approval_requested', entityType: 'approval', entityId: id, businessId: input?.businessId || null,
        actor: approval.requestedBy, evidenceRefs: arr(input?.evidenceRefs).map(t).filter(Boolean),
        reason: approval.summary, payload: { kind: approval.kind, refId: approval.refId }
      });
      return store.get('approvals', id);
    }

    function grantApproval(approvalId, input) {
      const a = need('Approval', 'approvals', approvalId);
      if (a.status !== 'PENDING') throw new Error(`grantApproval: approval ${approvalId} is ${a.status}, not PENDING`);
      a.status = 'GRANTED'; a.decidedBy = input?.actor || { type: 'operator', id: 'operator' };
      a.decidedAt = stamp(); a.note = t(input?.note) || null;
      store.put('approvals', a);
      ledger.append({
        type: 'approval_granted', entityType: 'approval', entityId: approvalId, businessId: null,
        actor: a.decidedBy, reason: t(input?.note) || 'Approved by operator.', payload: { kind: a.kind, refId: a.refId }
      });
      return store.get('approvals', approvalId);
    }

    function rejectApproval(approvalId, input) {
      const a = need('Approval', 'approvals', approvalId);
      if (a.status !== 'PENDING') throw new Error(`rejectApproval: approval ${approvalId} is ${a.status}, not PENDING`);
      const reason = t(input?.reason);
      if (!reason) throw new Error('rejectApproval: a reason is required.');
      a.status = 'REJECTED'; a.decidedBy = input?.actor || { type: 'operator', id: 'operator' };
      a.decidedAt = stamp(); a.rejectionReason = reason;
      store.put('approvals', a);
      ledger.append({
        type: 'approval_rejected', entityType: 'approval', entityId: approvalId, businessId: null,
        actor: a.decidedBy, reason, payload: { kind: a.kind, refId: a.refId }
      });
      return store.get('approvals', approvalId);
    }

    /* ---------- GrowthAction ---------- */

    function createAction(input) {
      const businessId = t(input?.businessId);
      const b = need('Business', 'businesses', businessId);
      const opportunityId = t(input?.opportunityId);
      const opportunity = opportunityId ? need('Opportunity', 'opportunities', opportunityId) : null;
      if (opportunity && ['DISMISSED', 'INVALIDATED'].includes(opportunity.status)) {
        throw new Error(`createAction: opportunity ${opportunityId} is ${opportunity.status}`);
      }
      const spec = input?.implementationSpec || {};
      if (!Array.isArray(spec.steps) || !spec.steps.length) {
        throw new Error('createAction: implementationSpec.steps is required — an action without an implementation spec cannot be executed or verified.');
      }
      const acceptance = arr(input?.acceptanceCriteria).filter(a => a && a.id && a.field && a.expect !== undefined && a.method);
      if (!acceptance.length) {
        throw new Error('createAction: acceptanceCriteria are required — every action must be verifiable on re-crawl or by declared manual method.');
      }
      for (const a of acceptance) {
        if (!['recrawl-field', 'recrawl-url', 'manual-event-trace', 'manual-network-trace', 'manual-submission-test', 'provider-field'].includes(a.method)) {
          throw new Error(`createAction: unsupported verification method ${a.method}`);
        }
      }
      const id = nextId('act');
      const requiredFacts = arr(input?.requiredFacts).map(f => ({
        label: t(f?.label), requiredFor: t(f?.requiredFor) || 'implementation',
        blocking: f?.blocking === true, state: 'UNCONFIRMED', value: null
      })).filter(f => f.label);
      const action = {
        id, businessId, opportunityId: opportunityId || null,
        type: ['technical-seo', 'content', 'local', 'conversion', 'reputation', 'outreach', 'analytics', 'instrumentation', 'other'].includes(input?.type) ? input.type : 'other',
        title: t(input?.title) || (opportunity ? `Implement: ${opportunity.title}` : 'Untitled action'),
        priority: [1, 2, 3, 4].includes(input?.priority) ? input.priority : 3,
        expectedImpact: input?.expectedImpact || (opportunity ? opportunity.expectedImpact : null),
        effort: ['low', 'medium', 'high'].includes(input?.effort) ? input.effort : (opportunity ? opportunity.effort : 'medium'),
        confidence: num(input?.confidence) ?? (opportunity ? opportunity.confidence : 0.5),
        dependsOn: arr(input?.dependsOn).map(t).filter(Boolean),
        implementationSpec: {
          summary: t(spec.summary) || (opportunity ? opportunity.hypothesis : ''),
          steps: spec.steps.map(String).slice(), requiredFactsLabel: null,
          segmentId: spec.segmentId || (opportunity?.source?.segmentId) || null,
          promptRef: spec.promptRef || null
        },
        requiredFacts,
        acceptanceCriteria: acceptance.map(a => ({
          id: t(a.id), statement: t(a.statement), method: a.method, field: t(a.field),
          expect: a.expect, manual: a.method === 'manual-event-trace' || a.method === 'manual-network-trace' || a.method === 'manual-submission-test' || a.method === 'provider-field'
        })),
        owner: input?.owner === 'agent' ? 'agent' : (input?.owner === 'external' ? 'external' : 'operator'),
        status: 'PROPOSED', approvalId: null,
        createdAt: stamp(), approvedAt: null, startedAt: null, completedAt: null,
        baselineMetrics: input?.baselineMetrics || {},
        resultMetrics: null, verificationResult: null
      };
      store.put('actions', action);
      b.actionIds.push(id);
      b.updatedAt = stamp();
      store.put('businesses', b);
      if (opportunity && opportunity.status === 'OPEN') {
        opportunity.status = 'PLANNED'; opportunity.updatedAt = stamp(); opportunity.actionIds.push(id);
        store.put('opportunities', opportunity);
      }
      ledger.append({
        type: 'action_created', entityType: 'growth_action', entityId: id, businessId,
        actor: input?.actor, evidenceRefs: opportunity ? opportunity.evidenceRefs : arr(input?.evidenceRefs).map(t).filter(Boolean),
        reason: t(input?.reason) || `Action created from ${opportunity ? 'opportunity ' + opportunityId : 'manual input'}.`,
        model: input?.model || null, confidence: action.confidence,
        payload: { title: action.title, type: action.type, priority: action.priority }
      });
      return store.get('actions', id);
    }

    function supplyOwnerFact(actionId, factIndex, value, input = {}) {
      const a = need('Action', 'actions', actionId);
      const fact = a.requiredFacts[factIndex];
      if (!fact) throw new Error(`supplyOwnerFact: no required fact at index ${factIndex}`);
      fact.state = 'CONFIRMED'; fact.value = value == null ? null : String(value);
      a.updatedAt = stamp();
      store.put('actions', a);
      ledger.append({
        type: 'owner_fact_supplied', entityType: 'growth_action', entityId: actionId, businessId: a.businessId,
        actor: { type: 'operator', id: 'operator' }, evidenceRefs: [],
        reason: `Owner supplied fact: ${fact.label}`, payload: { factIndex, blocking: fact.blocking }
      });
      return store.get('actions', actionId);
    }

    /* transitionAction enforces the guarded state machine plus per-target guards. */
    function transitionAction(actionId, toStatus, input = {}) {
      const a = need('Action', 'actions', actionId);
      const from = a.status;
      if (!ACTION_STATUS.includes(toStatus)) throw new Error(`transitionAction: unknown status ${toStatus}`);
      if (!(ACTION_TRANSITIONS[from] || []).includes(toStatus)) {
        throw new Error(`transitionAction: ${from} -> ${toStatus} is not an allowed transition`);
      }
      if (toStatus === 'APPROVED') {
        if (!a.approvalId) throw new Error('transitionAction: APPROVED requires a granted approval (action.approvalId missing)');
        const approval = need('Approval', 'approvals', a.approvalId);
        if (approval.status !== 'GRANTED') throw new Error(`transitionAction: approval ${a.approvalId} is ${approval.status}, not GRANTED`);
        const blocking = a.requiredFacts.filter(f => f.blocking && f.state !== 'CONFIRMED');
        if (blocking.length) {
          a.status = 'BLOCKED';
          store.put('actions', a);
          ledger.append({
            type: 'action_blocked', entityType: 'growth_action', entityId: actionId, businessId: a.businessId,
            reason: `Approval cannot take effect: ${blocking.length} blocking owner fact(s) unconfirmed: ${blocking.map(f => f.label).join('; ')}.`,
            payload: { blockingFacts: blocking.map(f => f.label) }
          });
          throw new Error(`Action ${actionId} blocked on owner facts: ${blocking.map(f => f.label).join('; ')}`);
        }
        a.approvedAt = stamp();
      }
      if (toStatus === 'RUNNING') {
        for (const depId of a.dependsOn) {
          const dep = store.get('actions', depId);
          if (!dep || dep.status !== 'COMPLETED') {
            throw new Error(`transitionAction: dependency ${depId} is ${dep ? dep.status : 'missing'} — actions start only after their dependencies complete.`);
          }
        }
        a.startedAt = stamp();
        const opp = a.opportunityId ? store.get('opportunities', a.opportunityId) : null;
        if (opp && opp.status !== 'IN_PROGRESS') { opp.status = 'IN_PROGRESS'; opp.updatedAt = stamp(); store.put('opportunities', opp); }
      }
      if (toStatus === 'COMPLETED') {
        if (!a.verificationResult || !['FIXED', 'PARTIAL'].includes(a.verificationResult.state)) {
          throw new Error('transitionAction: COMPLETED requires a verificationResult of FIXED or PARTIAL — implementation claims are proven, not assumed.');
        }
        a.completedAt = stamp();
        const opp = a.opportunityId ? store.get('opportunities', a.opportunityId) : null;
        if (opp && ['IN_PROGRESS', 'PLANNED'].includes(opp.status)) { opp.status = 'ACTIONED'; opp.updatedAt = stamp(); store.put('opportunities', opp); }
      }
      a.status = toStatus;
      a.updatedAt = stamp();
      store.put('actions', a);
      const eventMap = {
        APPROVED: 'approval_granted', RUNNING: 'action_started', COMPLETED: 'action_completed',
        FAILED: 'action_failed', REGRESSED: 'action_regressed', CANCELLED: 'action_cancelled', BLOCKED: 'action_blocked'
      };
      ledger.append({
        type: eventMap[toStatus] || 'action_cancelled', entityType: 'growth_action', entityId: actionId, businessId: a.businessId,
        actor: input.actor, evidenceRefs: arr(input.evidenceRefs).map(t).filter(Boolean),
        reason: t(input.reason) || `Action moved ${from} -> ${toStatus}.`, payload: { from, to: toStatus }
      });
      return store.get('actions', actionId);
    }

    /* requestActionApproval bundles the Approval primitive for an action. */
    function requestActionApproval(actionId, input = {}) {
      const a = need('Action', 'actions', actionId);
      if (a.status !== 'PROPOSED') throw new Error(`requestActionApproval: action is ${a.status}, expected PROPOSED`);
      const approval = requestApproval({
        kind: 'action', refType: 'growth_action', refId: actionId, businessId: a.businessId,
        summary: t(input.summary) || `Approve growth action: ${a.title}`,
        payload: { actionId, type: a.type, priority: a.priority, expectedImpact: a.expectedImpact },
        requestedBy: input.actor || { type: 'engine', id: 'strategy-engine' },
        evidenceRefs: a.opportunityId ? (store.get('opportunities', a.opportunityId)?.evidenceRefs || []) : []
      });
      a.status = 'AWAITING_APPROVAL'; a.approvalId = approval.id; a.updatedAt = stamp();
      store.put('actions', a);
      return store.get('approvals', approval.id);
    }

    /* recordVerification evaluates acceptance criteria (done by the caller, e.g. the
       reference verifier) and drives the action to its terminal or regression state. */
    function recordVerification(actionId, result, input = {}) {
      const a = need('Action', 'actions', actionId);
      const state = result?.state;
      if (!VERIFICATION_STATES.includes(state)) throw new Error(`recordVerification: unknown state ${state}`);
      if (!['VERIFYING', 'RUNNING', 'COMPLETED', 'REGRESSED', 'PROPOSED', 'AWAITING_APPROVAL', 'APPROVED', 'BLOCKED'].includes(a.status)) {
        throw new Error(`recordVerification: action is ${a.status}, verification is not meaningful here`);
      }
      a.verificationResult = {
        state, verifiedAt: stamp(), verifiedAgainstScanId: result.verifiedAgainstScanId || null,
        acceptance: arr(result.acceptance).map(x => ({
          id: t(x?.id), statement: t(x?.statement), method: x?.method,
          result: x?.result, detail: x?.detail || null
        })),
        evidenceRefs: arr(result.evidenceRefs).map(t).filter(Boolean)
      };
      a.updatedAt = stamp();
      store.put('actions', a);
      ledger.append({
        type: 'verification_recorded', entityType: 'growth_action', entityId: actionId, businessId: a.businessId,
        actor: input.actor || { type: 'engine', id: 'reference-verifier' },
        evidenceRefs: a.verificationResult.evidenceRefs,
        reason: t(input.reason) || `Verification evaluated: ${state}.`,
        payload: { state, pass: a.verificationResult.acceptance.filter(x => x.result === 'PASS').length, total: a.verificationResult.acceptance.length }
      });
      let next = null;
      if (state === 'FIXED' || state === 'PARTIAL') next = 'COMPLETED';
      else if (state === 'NOT_FIXED') next = 'FAILED';
      else if (state === 'REGRESSED') next = 'REGRESSED';
      else if (state === 'UNVERIFIABLE') next = 'UNVERIFIABLE';
      if (next && a.status !== next) {
        if ((ACTION_TRANSITIONS[a.status] || []).includes(next)) {
          return transitionAction(actionId, next, { actor: input.actor, reason: `Verification state ${state}.` });
        }
      }
      return store.get('actions', actionId);
    }

    /* ---------- Objective / KeyResult / Outcome ---------- */

    function createObjective(input) {
      const businessId = t(input?.businessId);
      need('Business', 'businesses', businessId);
      const title = t(input?.title);
      if (!title) throw new Error('createObjective: title is required');
      const id = nextId('obj');
      const objective = {
        id, businessId, title, description: t(input?.description) || null,
        status: 'DRAFT', keyResultIds: [], deadline: t(input?.deadline) || null,
        createdAt: stamp(), sourcePlanId: input?.sourcePlanId || null
      };
      store.put('objectives', objective);
      const b = need('Business', 'businesses', businessId);
      b.objectiveIds.push(id); b.updatedAt = stamp();
      store.put('businesses', b);
      ledger.append({
        type: 'objective_created', entityType: 'objective', entityId: id, businessId,
        actor: input?.actor, evidenceRefs: [], reason: `Objective created: ${title}`, payload: { deadline: objective.deadline }
      });
      return store.get('objectives', id);
    }

    function addKeyResult(objectiveId, input) {
      const objective = need('Objective', 'objectives', objectiveId);
      const metricId = t(input?.metricId);
      const registry = metricIds();
      if (registry && !registry.includes(metricId)) {
        throw new Error(`addKeyResult: unknown metricId ${metricId} — key results bind to the semantic layer, not free-form labels.`);
      }
      const target = num(input?.target?.value ?? input?.target);
      if (target == null) throw new Error('addKeyResult: target value is required and must be a finite number');
      const id = nextId('kr');
      const kr = {
        id, objectiveId, businessId: objective.businessId, metricId,
        unit: t(input?.unit) || null,
        baseline: null,
        target: { value: target, deadline: t(input?.target?.deadline) || objective.deadline },
        updates: [],
        status: 'PENDING_BASELINE', createdAt: stamp()
      };
      store.put('keyResults', kr);
      objective.keyResultIds.push(id);
      objective.status = objective.status === 'DRAFT' ? 'ACTIVE' : objective.status;
      objective.updatedAt = stamp();
      store.put('objectives', objective);
      ledger.append({
        type: 'keyresult_added', entityType: 'objective', entityId: objectiveId, businessId: kr.businessId,
        reason: `Key result added for metric ${metricId} with target ${target}.`, payload: { keyResultId: id, metricId, target }
      });
      return store.get('keyResults', id);
    }

    function setKeyResultBaseline(keyResultId, input) {
      const kr = need('KeyResult', 'keyResults', keyResultId);
      const value = num(input?.value);
      if (value == null) throw new Error('setKeyResultBaseline: value must be a finite measured number');
      kr.baseline = { value, at: t(input?.at) || stamp(), sourceId: t(input?.sourceId) || 'manual_observation' };
      kr.status = 'ON_TRACK';
      store.put('keyResults', kr);
      ledger.append({
        type: 'keyresult_baseline_set', entityType: 'key_result', entityId: keyResultId, businessId: kr.businessId,
        evidenceRefs: arr(input?.evidenceRefs).map(t).filter(Boolean),
        reason: `Baseline measured: ${value}.`, payload: { value, sourceId: kr.baseline.sourceId }
      });
      return store.get('keyResults', keyResultId);
    }

    /* updateKeyResult appends a MEASURED update and recomputes status. Without any
       update the key result reports progress NOT_MEASURED — never a fabricated 0. */
    function updateKeyResult(keyResultId, input) {
      const kr = need('KeyResult', 'keyResults', keyResultId);
      const value = num(input?.value);
      if (value == null) throw new Error('updateKeyResult: value must be a finite measured number');
      if (!kr.baseline) throw new Error('updateKeyResult: set the baseline first — progress without a baseline is not measurable');
      const update = {
        at: t(input?.at) || stamp(), value, sourceId: t(input?.sourceId) || 'manual_observation',
        actionId: input?.actionId || null, evidenceRefs: arr(input?.evidenceRefs).map(t).filter(Boolean)
      };
      kr.updates.push(update);
      kr.status = meetsTarget(kr, value) ? 'ACHIEVED' : 'ON_TRACK';
      store.put('keyResults', kr);
      ledger.append({
        type: 'keyresult_updated', entityType: 'key_result', entityId: keyResultId, businessId: kr.businessId,
        evidenceRefs: update.evidenceRefs, reason: `Measured update: ${value} (target ${kr.target.value}).`,
        payload: { value, sourceId: update.sourceId, actionId: update.actionId }
      });
      return store.get('keyResults', keyResultId);
    }

    function meetsTarget(kr, value) {
      return value >= kr.target.value;
    }

    function keyResultProgress(keyResultId) {
      const kr = need('KeyResult', 'keyResults', keyResultId);
      const current = kr.updates.length ? kr.updates[kr.updates.length - 1].value : null;
      if (current == null || !kr.baseline) {
        return { keyResultId, metricId: kr.metricId, progress: 'NOT_MEASURED', reason: 'No measured update recorded yet.' };
      }
      const span = kr.target.value - kr.baseline.value;
      const ratio = span === 0 ? (current === kr.target.value ? 1 : 0) : (current - kr.baseline.value) / span;
      return {
        keyResultId, metricId: kr.metricId, baseline: kr.baseline.value,
        current, target: kr.target.value,
        progress: Math.round(Math.min(1, Math.max(0, ratio)) * 1000) / 1000,
        achieved: kr.status === 'ACHIEVED'
      };
    }

    /* recordOutcome links an observed metric movement to an action — the LEARN step. */
    function recordOutcome(input) {
      const actionId = t(input?.actionId);
      const a = need('Action', 'actions', actionId);
      const value = num(input?.observed?.value);
      if (value == null) throw new Error('recordOutcome: observed.value must be a finite measured number — outcomes are measured, never assumed.');
      const id = nextId('out');
      const outcome = {
        id, actionId, businessId: a.businessId, keyResultId: input?.keyResultId || null,
        metricId: t(input?.metricId),
        observed: { value, at: t(input?.observed?.at) || stamp(), sourceId: t(input?.observed?.sourceId) || 'manual_observation' },
        deltaVsActionBaseline: null,
        attribution: {
          confidence: Math.min(1, Math.max(0, num(input?.attribution?.confidence) ?? 0.5)),
          method: ['direct-verification', 'correlation', 'operator-attributed'].includes(input?.attribution?.method) ? input.attribution.method : 'operator-attributed'
        }
      };
      const base = a.baselineMetrics?.[outcome.metricId];
      if (base && typeof base.value === 'number') outcome.deltaVsActionBaseline = Math.round((value - base.value) * 1000) / 1000;
      store.put('outcomes', outcome);
      ledger.append({
        type: 'outcome_recorded', entityType: 'outcome', entityId: id, businessId: a.businessId,
        evidenceRefs: arr(input?.evidenceRefs).map(t).filter(Boolean),
        reason: t(input?.reason) || `Outcome observed for ${outcome.metricId}: ${value}.`,
        payload: { actionId, metricId: outcome.metricId, delta: outcome.deltaVsActionBaseline }
      });
      /* The action's own decision chain must carry its measured outcome. */
      ledger.append({
        type: 'outcome_recorded', entityType: 'growth_action', entityId: actionId, businessId: a.businessId,
        evidenceRefs: arr(input?.evidenceRefs).map(t).filter(Boolean),
        reason: t(input?.reason) || `Measured outcome attached: ${outcome.metricId} = ${value} (baseline delta ${outcome.deltaVsActionBaseline ?? 'NOT_MEASURED'}).`,
        payload: { outcomeId: id, metricId: outcome.metricId, delta: outcome.deltaVsActionBaseline }
      });
      if (outcome.keyResultId && outcome.metricId) {
        const kr = store.get('keyResults', outcome.keyResultId);
        if (kr && kr.metricId === outcome.metricId) {
          updateKeyResult(outcome.keyResultId, {
            value, sourceId: outcome.observed.sourceId, actionId,
            evidenceRefs: input?.evidenceRefs, at: outcome.observed.at
          });
        }
      }
      const opp = a.opportunityId ? store.get('opportunities', a.opportunityId) : null;
      if (opp && outcome.deltaVsActionBaseline != null && outcome.deltaVsActionBaseline > 0 && opp.status === 'ACTIONED') {
        opp.status = 'REALIZED'; opp.updatedAt = stamp();
        store.put('opportunities', opp);
      }
      return store.get('outcomes', id);
    }

    return Object.freeze({
      kind: 'scout-oil-core',
      version: 'rc36-oil-core-v1',
      OPPORTUNITY_STATUS, ACTION_STATUS, VERIFICATION_STATES, OBJECTIVE_STATUS, ACTION_TRANSITIONS,
      registerBusiness, confirmIdentity, addContact,
      registerScan, latestScan,
      createOpportunity, dismissOpportunity, invalidateOpportunity,
      createAction, supplyOwnerFact, requestActionApproval, transitionAction, recordVerification,
      requestApproval, grantApproval, rejectApproval,
      createObjective, addKeyResult, setKeyResultBaseline, updateKeyResult, keyResultProgress,
      recordOutcome
    });
  }

  globalThis.ScoutOilCoreV3600 = Object.freeze({
    version: 'rc36-oil-core-v1',
    OPPORTUNITY_STATUS, ACTION_STATUS, VERIFICATION_STATES, OBJECTIVE_STATUS, ACTION_TRANSITIONS,
    SEV_RANK, EFFORT_WEIGHT, createCore
  });
})();

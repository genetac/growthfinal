/* RC39 — Learning Engine: what the platform learned from observations and
   outcomes (blueprint §44).

   The hard boundary:
       Evidence = what was observed (immutable).
       Learning = what the platform learned from observations/outcomes.
   Learning updates FUTURE behavior (priorities, routing, confidence) and NEVER
   rewrites historical evidence — priors live in their own collection.

   Prior kinds (§44):
   - source_reliability: per Source Reach adapter success history
   - strategy_performance: per strategy/opportunity source type
   - action_success: per action type (+ optional segment prior)
   - segment_priors: per business segment class
   - research_route_quality: per facet/source mix
   - model_tool_effectiveness: per model and tool

   Learning also FEEDS:
   - Source Reach routing (routerHistoricalSuccess()),
   - opportunity ranking (applyPriors()),
   - the next research mission (suggestNextResearch) — new uncertainty creates
     the next mission; learning closes the loop. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();
  const arr = v => Array.isArray(v) ? v : [];
  const iso = now => new Date(now()).toISOString();

  const PRIOR_KINDS = Object.freeze([
    'source_reliability', 'strategy_performance', 'action_success',
    'segment_priors', 'research_route_quality', 'model_tool_effectiveness'
  ]);

  function createLearning(deps = {}) {
    const { store, ledger, now = () => Date.now(), idFactory } = deps || {};
    if (!store) throw new Error('createLearning: store is required');
    if (!ledger) throw new Error('createLearning: ledger is required');
    let nextId = idFactory || ((p) => p + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7));
    const stamp = () => iso(now);

    const need = (entity, type, id) => {
      const e = store.get(type, id);
      if (!e) throw new Error(`${entity} not found: ${id}`);
      return e;
    };

    function priorKey(kind, key) { return `${kind}::${key}`; }

    /* Core prior update: successes/failures accumulate; the rate stays null
       until sampled (UNKNOWN != ZERO). */
    function bumpPrior(kind, key, success, detail = {}) {
      if (!PRIOR_KINDS.includes(kind)) throw new Error(`bumpPrior: unknown prior kind ${kind}`);
      const id = priorKey(kind, key);
      const prior = store.get('effectivenessPriors', id) || {
        id, kind, key, successes: 0, failures: 0, samples: 0, firstObservedAt: stamp(), lastObservedAt: null, notes: null
      };
      if (success === true) prior.successes += 1;
      else if (success === false) prior.failures += 1;
      else return store.get('effectivenessPriors', id); /* unknown outcomes don't count */
      prior.samples += 1;
      prior.lastObservedAt = stamp();
      prior.notes = detail.note || prior.notes || null;
      store.put('effectivenessPriors', prior);
      return store.get('effectivenessPriors', id);
    }

    function getPrior(kind, key) {
      const prior = store.get('effectivenessPriors', priorKey(kind, key));
      if (!prior) return { kind, key, successes: 0, failures: 0, samples: 0, rate: null, reason: 'NOT_SAMPLED — an unsampled prior is unknown, never zero' };
      return {
        kind, key, successes: prior.successes, failures: prior.failures, samples: prior.samples,
        rate: prior.samples ? Math.round((prior.successes / prior.samples) * 1000) / 1000 : null
      };
    }

    function learningRecord(input) {
      const id = nextId('lrn');
      const record = {
        id, workspaceId: t(input?.workspaceId) || null, businessId: t(input?.businessId) || null,
        kind: input?.kind, subject: t(input?.subject), outcome: input?.outcome === true ? true : (input?.outcome === false ? false : null),
        detail: input?.detail || {},
        evidenceRefs: arr(input?.evidenceRefs).map(t),
        recordedAt: stamp()
      };
      if (!t(record.subject)) throw new Error('learningRecord: subject is required');
      store.put('learningRecords', record);
      ledger.append({
        type: 'learning_recorded', entityType: 'learning_record', entityId: id, businessId: record.businessId,
        evidenceRefs: record.evidenceRefs,
        reason: `Learned ${record.outcome === null ? 'unknown outcome' : (record.outcome ? 'success' : 'failure')} for ${record.subject} (${record.kind}).`,
        payload: { kind: record.kind, subject: record.subject, outcome: record.outcome }
      });
      return store.get('learningRecords', id);
    }

    /* ---------- outcome-driven learning (§44) ---------- */

    function recordOutcomeLearning(input) {
      const actionId = t(input?.actionId);
      const action = actionId ? need('GrowthAction', 'actions', actionId) : null;
      const outcome = input?.outcomeId ? need('Outcome', 'outcomes', t(input.outcomeId)) : null;
      const success = typeof input?.success === 'boolean' ? input.success
        : (action ? (['COMPLETED', 'REGRESSED'].includes(action.status) ? action.status === 'COMPLETED' : null) : null);
      const record = learningRecord({
        workspaceId: input?.workspaceId, businessId: action?.businessId || input?.businessId,
        kind: 'action_success', subject: action ? `action_type:${action.type}` : t(input?.subject),
        outcome: success, detail: { actionId: actionId || null, outcomeId: outcome?.id || null },
        evidenceRefs: input?.evidenceRefs
      });
      if (action) {
        bumpPrior('action_success', `action_type:${action.type}`, success, { note: `from action ${action.id}` });
        const business = store.get('businesses', action.businessId);
        if (business?.identity?.segmentClass) {
          bumpPrior('segment_priors', `segment:${business.identity.segmentClass}:${action.type}`, success);
        }
        const opportunity = action.opportunityId ? store.get('opportunities', action.opportunityId) : null;
        if (opportunity?.source?.type) {
          bumpPrior('strategy_performance', `strategy:${opportunity.source.type}`, success, { note: `from opportunity ${opportunity.id}` });
        }
      }
      return record;
    }

    /* Source adapter reliability history — feeds Source Reach routing. */
    function recordSourceOutcome(input) {
      const adapterId = t(input?.adapterId);
      if (!adapterId) throw new Error('recordSourceOutcome: adapterId is required');
      const success = input?.success === true;
      const record = learningRecord({
        workspaceId: input?.workspaceId, businessId: input?.businessId,
        kind: 'source_reliability', subject: `adapter:${adapterId}`, outcome: success,
        detail: { requestOutcome: t(input?.requestOutcome) || null, degradedProvenance: input?.degradedProvenance === true },
        evidenceRefs: input?.evidenceRefs
      });
      bumpPrior('source_reliability', `adapter:${adapterId}`, success);
      return record;
    }

    function recordResearchRoute(input) {
      const facet = t(input?.facet);
      if (!facet) throw new Error('recordResearchRoute: facet is required');
      const answered = input?.answered === true;
      const record = learningRecord({
        workspaceId: input?.workspaceId, businessId: input?.businessId,
        kind: 'research_route_quality', subject: `facet:${facet}`, outcome: answered,
        detail: { sources: arr(input?.sources), observations: Number(input?.observations) || 0 },
        evidenceRefs: input?.evidenceRefs
      });
      bumpPrior('research_route_quality', `facet:${facet}`, answered);
      return record;
    }

    function recordModelToolUse(input) {
      const modelId = t(input?.modelId);
      const toolName = t(input?.toolName);
      if (!modelId && !toolName) throw new Error('recordModelToolUse: modelId or toolName is required');
      const success = input?.success === true;
      const record = learningRecord({
        workspaceId: input?.workspaceId, businessId: input?.businessId,
        kind: 'model_tool_effectiveness', subject: toolName ? `tool:${toolName}` : `model:${modelId}`,
        outcome: success, detail: { modelId: modelId || null, toolName: toolName || null },
        evidenceRefs: input?.evidenceRefs
      });
      if (modelId) bumpPrior('model_tool_effectiveness', `model:${modelId}`, success);
      if (toolName) bumpPrior('model_tool_effectiveness', `tool:${toolName}`, success);
      return record;
    }

    /* ---------- feeding the future ---------- */

    /* The exact shape Source Reach's router consumes as historicalSuccess. */
    function routerHistoricalSuccess() {
      const out = {};
      for (const prior of store.list('effectivenessPriors', p => p.kind === 'source_reliability')) {
        if (prior.samples > 0) out[prior.key.replace(/^adapter:/, '')] = { rate: Math.round((prior.successes / prior.samples) * 1000) / 1000, samples: prior.samples };
      }
      return out;
    }

    /* applyPriors: pure adjustment of an opportunity's confidence by what was
       learned for its strategy class. Learning changes FUTURE priority — it
       never rewrites the opportunity's evidence. */
    function applyPriors(opportunity, opts = {}) {
      if (!opportunity) return null;
      const strategyKey = opportunity?.source?.type ? `strategy:${opportunity.source.type}` : null;
      const actionKey = opportunity?.expectedImpact ? null : null;
      let confidence = typeof opportunity?.confidence === 'number' ? opportunity.confidence : 0.5;
      let notes = [];
      if (strategyKey) {
        const prior = getPrior('strategy_performance', strategyKey);
        if (prior.rate != null && prior.samples >= 3) {
          const adjusted = Math.round(Math.min(0.98, Math.max(0.05, confidence * (0.5 + prior.rate))) * 1000) / 1000;
          notes.push(`strategy prior ${strategyKey}: rate ${prior.rate} over ${prior.samples} sample(s) adjusted confidence ${confidence} -> ${adjusted}`);
          confidence = adjusted;
        }
      }
      const segmentClass = opts.segmentClass || null;
      if (segmentClass && opportunity?.type) {
        const prior = getPrior('segment_priors', `segment:${segmentClass}:${opportunity.type}`);
        if (prior.rate != null && prior.samples >= 3) {
          notes.push(`segment prior for ${segmentClass}: rate ${prior.rate} over ${prior.samples} sample(s)`);
        }
      }
      return { opportunityId: opportunity.id, originalConfidence: opportunity.confidence ?? null, adjustedConfidence: confidence, notes, actionKey };
    }

    /* suggestNextResearch: new uncertainty creates the next mission (§44). */
    function suggestNextResearch(businessId, input = {}) {
      need('Business', 'businesses', businessId);
      const proposals = [];
      for (const claim of store.list('claims', c => c.businessId === businessId && c.state === 'CONFLICTED')) {
        proposals.push({
          trigger: 'CONFLICTED_CLAIM', businessId, claimId: claim.id,
          goal: `Resolve the conflict on ${claim.subject} ${claim.predicate} (observed values disagree).`,
          difficulty: 6, suggestedFacets: []
        });
      }
      for (const synthesis of store.list('researchSyntheses')) {
        const mission = store.get('researchMissions', synthesis.missionId);
        if (!mission || mission.businessId !== businessId) continue;
        for (const q of synthesis.unresolvedQuestions || []) {
          proposals.push({
            trigger: 'UNRESOLVED_QUESTION', businessId, synthesisId: synthesis.id,
            goal: `Close the research gap: ${q}`, difficulty: 5, suggestedFacets: []
          });
        }
      }
      const staleClaims = store.list('claims', c => c.businessId === businessId && c.state === 'STALE');
      for (const claim of staleClaims) {
        proposals.push({
          trigger: 'STALE_CLAIM', businessId, claimId: claim.id,
          goal: `Re-observe ${claim.subject} ${claim.predicate} — supporting evidence is stale.`,
          difficulty: 4, suggestedFacets: []
        });
      }
      const limit = typeof input.limit === 'number' ? input.limit : 5;
      return { businessId, proposals: proposals.slice(0, limit) };
    }

    return Object.freeze({
      kind: 'scout-learning',
      version: 'rc39-learning-v1',
      PRIOR_KINDS,
      bumpPrior, getPrior, learningRecord,
      recordOutcomeLearning, recordSourceOutcome, recordResearchRoute, recordModelToolUse,
      routerHistoricalSuccess, applyPriors, suggestNextResearch
    });
  }

  globalThis.ScoutLearningV3900 = Object.freeze({
    version: 'rc39-learning-v1',
    PRIOR_KINDS,
    createLearning
  });
})();

/* RC37 — Growth Ledger: the hash-chained event ledger extended for the
   RC37–RC40 release line. Semantics are IDENTICAL to the RC36 OIL ledger
   (single chain, single seq, dual-lane FNV-1a, canonical JSON, decisions are
   never silent) — only the event vocabulary grows. Every RC36 event type is
   still accepted, so a runtime wired to this ledger keeps the full decision
   history of RC36 entities AND the new subsystems in ONE verifiable chain. */
(() => {
  'use strict';

  const BASE = globalThis.ScoutOilLedgerV3600;
  if (!BASE) throw new Error('scout-growth-ledger.js requires scout-oil-ledger.js (RC36) to be loaded first');

  const { canonicalize, hashString } = BASE;

  /* RC37: Source Reach + Research Orchestrator */
  const RC37_EVENT_TYPES = Object.freeze([
    'research_mission_created', 'research_mission_completed', 'research_mission_aborted',
    'research_branch_run', 'research_followup_triggered', 'research_finding_recorded',
    'research_synthesis_created', 'research_worker_delegated',
    'source_request', 'source_request_failed', 'source_fallback_used',
    'source_observation_recorded', 'source_health_checked', 'source_override_applied'
  ]);
  /* RC38: Evidence / Claim graph + Market Memory */
  const RC38_EVENT_TYPES = Object.freeze([
    'evidence_created', 'claim_created', 'claim_evidence_linked', 'claim_state_changed',
    'twin_promotion_requested', 'twin_field_promoted', 'twin_promotion_rejected',
    'competitor_registered', 'market_snapshot_recorded', 'market_delta_detected',
    'market_memory_recorded', 'signal_recorded'
  ]);
  /* RC39: Growth Experiment Engine + Learning */
  const RC39_EVENT_TYPES = Object.freeze([
    'experiment_created', 'experiment_node_added', 'measurement_contract_created',
    'experiment_node_started', 'experiment_node_result_recorded', 'experiment_node_frozen',
    'experiment_winner_promoted', 'experiment_node_repaired',
    'learning_recorded', 'next_research_triggered'
  ]);
  /* RC40: Workspaces / artifacts / certification */
  const RC40_EVENT_TYPES = Object.freeze([
    'workspace_created', 'workspace_business_attached', 'artifact_stored',
    'canonical_research_delegated', 'canonical_research_reused'
  ]);

  const EVENT_TYPES = Object.freeze([
    ...BASE.EVENT_TYPES, ...RC37_EVENT_TYPES, ...RC38_EVENT_TYPES, ...RC39_EVENT_TYPES, ...RC40_EVENT_TYPES
  ]);

  /* Decisions that must carry a human-readable reason (the RC36 set + new ones
     where silence would be dangerous: promoting a winner, refusing a twin
     promotion, aborting a mission, overriding a source backend). */
  const DECISION_EVENTS = Object.freeze(new Set([
    'opportunity_dismissed', 'opportunity_invalidated', 'approval_granted', 'approval_rejected',
    'action_cancelled', 'action_blocked', 'pipeline_moved', 'policy_changed', 'tool_approved',
    'deal_accepted', 'deal_rejected', 'deal_churned',
    'experiment_winner_promoted', 'twin_promotion_rejected', 'research_mission_aborted', 'source_override_applied'
  ]));

  function createLedger({ store, now = () => Date.now(), idFactory }) {
    if (!store) throw new Error('createLedger: store is required');
    let nextId = idFactory || (() => 'ev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8));

    function lastEvent() {
      const all = store.list('ledgerEvents');
      return all.length ? all.reduce((a, b) => ((b.seq || 0) > (a.seq || 0) ? b : a)) : null;
    }

    function append(event) {
      const prev = lastEvent();
      const seq = (prev ? prev.seq : 0) + 1;
      /* JSON-normalize the payload BEFORE hashing: undefined values must be
         dropped exactly the way the store's deep clone drops them, so the
         recorded hash always matches a later recomputation. */
      const payload = JSON.parse(JSON.stringify(event.payload || {}));
      const record = {
        id: nextId('ev'),
        seq,
        at: new Date(now()).toISOString(),
        actor: event.actor || { type: 'engine', id: 'scout' },
        businessId: event.businessId || null,
        entityType: event.entityType || null,
        entityId: event.entityId || null,
        type: event.type,
        payload,
        evidenceRefs: Array.isArray(event.evidenceRefs) ? event.evidenceRefs.map(String) : [],
        reason: String(event.reason || '').trim(),
        model: event.model || null,
        confidence: typeof event.confidence === 'number' && isFinite(event.confidence)
          ? Math.round(event.confidence * 1000) / 1000 : null
      };
      if (!EVENT_TYPES.includes(record.type)) {
        throw new Error(`Ledger refuses unknown event type: ${record.type}`);
      }
      if (DECISION_EVENTS.has(record.type) && !record.reason) {
        throw new Error(`Ledger refuses ${record.type} without a reason — decisions are never silent.`);
      }
      record.prevHash = prev ? prev.hash : 'GENESIS';
      record.hash = hashString(canonicalize({
        seq: record.seq, at: record.at, actor: record.actor, type: record.type,
        businessId: record.businessId, entityType: record.entityType, entityId: record.entityId,
        payload: record.payload, evidenceRefs: record.evidenceRefs, reason: record.reason,
        model: record.model, confidence: record.confidence, prevHash: record.prevHash
      }));
      return store.put('ledgerEvents', record);
    }

    function verifyChain() {
      const events = store.list('ledgerEvents').sort((a, b) => a.seq - b.seq);
      let prevHash = 'GENESIS';
      for (const ev of events) {
        const recomputed = hashString(canonicalize({
          seq: ev.seq, at: ev.at, actor: ev.actor, type: ev.type,
          businessId: ev.businessId, entityType: ev.entityType, entityId: ev.entityId,
          payload: ev.payload, evidenceRefs: ev.evidenceRefs, reason: ev.reason,
          model: ev.model, confidence: ev.confidence, prevHash: ev.prevHash
        }));
        if (ev.prevHash !== prevHash || ev.hash !== recomputed) {
          return { valid: false, events: events.length, firstBrokenSeq: ev.seq };
        }
        prevHash = ev.hash;
      }
      return { valid: true, events: events.length, firstBrokenSeq: null };
    }

    function explain(entityType, entityId) {
      const events = store.list('ledgerEvents')
        .filter(e => e.entityType === entityType && e.entityId === entityId)
        .sort((a, b) => a.seq - b.seq);
      const chain = verifyChain();
      return {
        entityType, entityId,
        events: events.map(e => ({
          seq: e.seq, at: e.at, type: e.type, actor: e.actor, reason: e.reason,
          evidenceRefs: e.evidenceRefs, model: e.model, confidence: e.confidence,
          hash: e.hash
        })),
        chainValid: chain.valid,
        answer: events.length
          ? `${events.length} ledger event(s) explain this ${entityType}; chain integrity ${chain.valid ? 'verified' : 'BROKEN at seq ' + chain.firstBrokenSeq}.`
          : `No ledger events recorded for ${entityType} ${entityId}.`
      };
    }

    function listEvents(filter) {
      return store.list('ledgerEvents', filter).sort((a, b) => a.seq - b.seq);
    }

    return Object.freeze({
      kind: 'scout-growth-ledger',
      version: 'rc37-growth-ledger-v1',
      append, verifyChain, explain, listEvents,
      EVENT_TYPES, DECISION_EVENTS: [...DECISION_EVENTS]
    });
  }

  globalThis.ScoutGrowthLedgerV3700 = Object.freeze({
    version: 'rc37-growth-ledger-v1',
    EVENT_TYPES,
    RC37_EVENT_TYPES, RC38_EVENT_TYPES, RC39_EVENT_TYPES, RC40_EVENT_TYPES,
    DECISION_EVENTS: [...DECISION_EVENTS],
    createLedger,
    canonicalize,
    hashString
  });
})();

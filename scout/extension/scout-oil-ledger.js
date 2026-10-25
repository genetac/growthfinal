/* RC36 — Evidence + Decision Ledger.
   Every important state-changing decision appends an immutable event with its
   evidence references, so "Why did Growth OS recommend this?" always has a
   verifiable answer. Events are hash-chained: each carries the hash of the
   previous event plus its own deterministic hash, so silent tampering breaks
   chain verification. The hash is an integrity check, not cryptography. */
(() => {
  'use strict';

  const EVENT_TYPES = Object.freeze([
    'business_registered', 'identity_confirmed', 'contact_added', 'scan_recorded',
    'opportunity_created', 'opportunity_dismissed', 'opportunity_invalidated',
    'action_created', 'approval_requested', 'approval_granted', 'approval_rejected',
    'owner_fact_supplied', 'action_started', 'action_completed', 'action_failed',
    'action_regressed', 'action_cancelled', 'action_blocked',
    'verification_recorded', 'outcome_recorded',
    'objective_created', 'keyresult_added', 'keyresult_updated', 'keyresult_baseline_set',
    'pipeline_moved', 'deal_created', 'deal_accepted', 'deal_rejected', 'deal_churned',
    'outreach_sent', 'outreach_responded', 'template_created', 'template_versioned',
    'metric_ingested', 'job_run', 'policy_changed', 'tool_invoked', 'tool_blocked',
    'tool_failed', 'tool_approved', 'model_routed', 'proposal_created', 'report_created'
  ]);

  /* Decision events require an explicit human-readable reason. Mechanical events
     may auto-generate one, but decisions must never be silent. */
  const DECISION_EVENTS = Object.freeze(new Set([
    'opportunity_dismissed', 'opportunity_invalidated', 'approval_granted', 'approval_rejected',
    'action_cancelled', 'action_blocked', 'pipeline_moved', 'policy_changed', 'tool_approved',
    'deal_accepted', 'deal_rejected', 'deal_churned'
  ]));

  /* Deterministic canonical JSON (sorted keys, recursive) so hashes are stable
     across browser/Node/Postgres environments. */
  function canonicalize(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
    if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
    return '{' + Object.keys(value).sort()
      .map(k => JSON.stringify(k) + ':' + canonicalize(value[k])).join(',') + '}';
  }

  /* Dual-lane FNV-1a: two independent 32-bit lanes -> 16 hex chars.
     Not cryptographic; it detects accidental or casual tampering with chain links. */
  function fnv1a(str, seed) {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function hashString(str) {
    return fnv1a(str, 0x811c9dc5) + fnv1a(str, 0x01935a1b);
  }

  function createLedger({ store, now = () => Date.now(), idFactory }) {
    if (!store) throw new Error('createLedger: store is required');
    let nextId = idFactory || (() => 'ev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8));

    function lastEvent() {
      const all = store.list('ledgerEvents');
      return all.length ? all.reduce((a, b) => ((b.seq || 0) > (a.seq || 0) ? b : a)) : null;
    }

    /* append(event) — the only write path. Returns the stored event. */
    function append(event) {
      const prev = lastEvent();
      const seq = (prev ? prev.seq : 0) + 1;
      const record = {
        id: nextId('ev'),
        seq,
        at: new Date(now()).toISOString(),
        actor: event.actor || { type: 'engine', id: 'scout' },
        businessId: event.businessId || null,
        entityType: event.entityType || null,
        entityId: event.entityId || null,
        type: event.type,
        payload: event.payload || {},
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

    /* verifyChain() -> { valid, events, firstBrokenSeq } */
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

    /* explain(entityType, entityId) -> chronological decision chain for one entity. */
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
      kind: 'scout-oil-ledger',
      version: 'rc36-oil-ledger-v1',
      append, verifyChain, explain, listEvents,
      EVENT_TYPES, DECISION_EVENTS: [...DECISION_EVENTS]
    });
  }

  globalThis.ScoutOilLedgerV3600 = Object.freeze({
    version: 'rc36-oil-ledger-v1',
    EVENT_TYPES,
    createLedger,
    canonicalize,
    hashString
  });
})();

/* RC38 — Market Memory: the accumulating record of what changed around a
   business and its competitors (blueprint §6, §45).

   Market Memory is FED BY:
     - scheduled research (via SourceObservation-backed snapshots),
     - delta detection between MarketSnapshots,
     - verified actions and Outcomes,
   and it PERSISTS the §45 event classes: competitor launched a service,
   competitor changed price, review velocity changed, website changed, new
   local competitor appeared, new content cluster appeared, authority changed,
   demand signal changed, business hours changed.

   Honesty rules:
   - a competitor exists only with evidenceRefs (never invented);
   - deltas only fire on MEASURED changes on BOTH sides of the comparison —
     a missing value on one side is not a change (§23 SOURCE_FAILURE != ABSENCE);
   - memory records are append-only observations; learning may re-weight the
     future, it may never rewrite the past. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();
  const arr = v => Array.isArray(v) ? v : [];
  const iso = now => new Date(now()).toISOString();

  const MARKET_EVENT_TYPES = Object.freeze([
    'COMPETITOR_SERVICE_LAUNCHED', 'COMPETITOR_PRICE_CHANGED', 'REVIEW_VELOCITY_CHANGED',
    'WEBSITE_CHANGED', 'NEW_COMPETITOR_APPEARED', 'NEW_CONTENT_CLUSTER',
    'AUTHORITY_CHANGED', 'DEMAND_SIGNAL_CHANGED', 'BUSINESS_HOURS_CHANGED'
  ]);

  const SIGNAL_KINDS = Object.freeze(['CUSTOMER', 'DEMAND', 'TREND']);

  /* Delta rules: metric key -> { eventType, direction: up|down|change }.
     Only MEASURED changes on both snapshots produce events. */
  const METRIC_DELTA_RULES = Object.freeze([
    { metrics: ['competitor_service_count', 'competitor_services'], eventType: 'COMPETITOR_SERVICE_LAUNCHED', direction: 'up' },
    { metrics: ['price_index', 'competitor_price_index'], eventType: 'COMPETITOR_PRICE_CHANGED', direction: 'change' },
    { metrics: ['review_velocity', 'reviews_per_month'], eventType: 'REVIEW_VELOCITY_CHANGED', direction: 'change' },
    { metrics: ['website_hash'], eventType: 'WEBSITE_CHANGED', direction: 'change' },
    { metrics: ['content_cluster_count', 'content_clusters'], eventType: 'NEW_CONTENT_CLUSTER', direction: 'up' },
    { metrics: ['authority', 'domain_rating'], eventType: 'AUTHORITY_CHANGED', direction: 'change' },
    { metrics: ['demand_signal', 'search_demand_index'], eventType: 'DEMAND_SIGNAL_CHANGED', direction: 'change' },
    { metrics: ['business_hours_hash'], eventType: 'BUSINESS_HOURS_CHANGED', direction: 'change' }
  ]);

  /* Pure: detect market deltas between two snapshots. Never fabricates events
     from missing data. */
  function detectMarketDeltas(prevSnapshot, nextSnapshot) {
    if (!prevSnapshot || !nextSnapshot) throw new Error('detectMarketDeltas: both snapshots are required');
    if (prevSnapshot.businessId !== nextSnapshot.businessId) throw new Error('detectMarketDeltas: snapshots describe different businesses');
    const events = [];
    const prevMetrics = prevSnapshot.metrics || {};
    const nextMetrics = nextSnapshot.metrics || {};

    for (const rule of METRIC_DELTA_RULES) {
      for (const metric of rule.metrics) {
        const prev = prevMetrics[metric];
        const next = nextMetrics[metric];
        if (typeof prev !== 'number' || typeof next !== 'number') continue; /* NOT_MEASURED on one side is not a change */
        if (prev === next) continue;
        const up = next > prev;
        if (rule.direction === 'up' && !up) continue;
        events.push({
          type: rule.eventType, metric,
          from: prev, to: next, direction: up ? 'up' : 'down',
          change: Math.round((next - prev) * 10000) / 10000,
          businessId: nextSnapshot.businessId,
          betweenSnapshots: { fromId: prevSnapshot.id, toId: nextSnapshot.id, fromAt: prevSnapshot.at, toAt: nextSnapshot.at }
        });
        break; /* one event per rule, not per metric alias */
      }
    }

    /* New competitor detection from competitor set differences. */
    const prevIds = new Set(arr(prevSnapshot.competitorIds).map(String));
    const nextIds = arr(nextSnapshot.competitorIds).map(String);
    for (const id of nextIds) {
      if (!prevIds.has(id)) {
        events.push({
          type: 'NEW_COMPETITOR_APPEARED', metric: 'competitor_set',
          competitorId: id,
          businessId: nextSnapshot.businessId,
          betweenSnapshots: { fromId: prevSnapshot.id, toId: nextSnapshot.id, fromAt: prevSnapshot.at, toAt: nextSnapshot.at }
        });
      }
    }
    return events;
  }

  function createMarketMemory(deps = {}) {
    const { store, ledger, now = () => Date.now(), idFactory } = deps || {};
    if (!store) throw new Error('createMarketMemory: store is required');
    if (!ledger) throw new Error('createMarketMemory: ledger is required');
    let nextId = idFactory || ((p) => p + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7));
    const stamp = () => iso(now);

    const need = (entity, type, id) => {
      const e = store.get(type, id);
      if (!e) throw new Error(`${entity} not found: ${id}`);
      return e;
    };

    /* Competitors are registered with evidence or not at all. */
    function registerCompetitor(input) {
      const workspaceId = t(input?.workspaceId);
      const businessId = t(input?.businessId);
      const name = t(input?.name);
      if (!workspaceId || !businessId) throw new Error('registerCompetitor: workspaceId and businessId are required');
      if (!name) throw new Error('registerCompetitor: name is required');
      const evidenceRefs = arr(input?.evidenceRefs).map(t).filter(Boolean);
      if (!evidenceRefs.length) {
        throw new Error('registerCompetitor: evidenceRefs are required — a competitor is observed, never invented');
      }
      const id = input?.id || nextId('cmp');
      const competitor = {
        id, workspaceId, businessId, name,
        domain: t(input?.domain) || null, category: t(input?.category) || null,
        evidenceRefs, firstSeenAt: stamp(), lastSeenAt: stamp(),
        notes: t(input?.notes) || null
      };
      store.put('competitors', competitor);
      const b = store.get('businesses', businessId);
      if (b && !b.competitorIds.includes(id)) {
        b.competitorIds.push(id);
        store.put('businesses', b);
      }
      ledger.append({
        type: 'competitor_registered', entityType: 'competitor', entityId: id, businessId,
        actor: input?.actor, evidenceRefs,
        reason: `Competitor registered: ${name}${competitor.domain ? ' (' + competitor.domain + ')' : ''}.`,
        payload: { name, domain: competitor.domain }
      });
      return store.get('competitors', id);
    }

    /* Market snapshots: measured metric bundles for one business at one time. */
    function snapshotMarket(input) {
      const workspaceId = t(input?.workspaceId);
      const businessId = t(input?.businessId);
      if (!workspaceId || !businessId) throw new Error('snapshotMarket: workspaceId and businessId are required');
      const metrics = input?.metrics && typeof input.metrics === 'object' && !Array.isArray(input.metrics) ? input.metrics : null;
      if (!metrics) throw new Error('snapshotMarket: metrics object is required');
      /* Unknown metric values stay null — never zero (§23). */
      const clean = {};
      for (const [k, v] of Object.entries(metrics)) {
        clean[k] = (typeof v === 'number' && isFinite(v)) ? v : (v === null || v === undefined ? null : v);
      }
      const id = nextId('msn');
      const snapshot = {
        id, workspaceId, businessId, at: t(input?.at) || stamp(),
        metrics: clean,
        competitorIds: arr(input?.competitorIds).map(String),
        evidenceRefs: arr(input?.evidenceRefs).map(t).filter(Boolean),
        source: t(input?.source) || 'scheduled_market_scan'
      };
      store.put('marketSnapshots', snapshot);
      ledger.append({
        type: 'market_snapshot_recorded', entityType: 'market_snapshot', entityId: id, businessId,
        evidenceRefs: snapshot.evidenceRefs,
        reason: `Market snapshot with ${Object.keys(clean).length} metric(s) and ${snapshot.competitorIds.length} competitor(s).`,
        payload: { metrics: Object.keys(clean), competitorCount: snapshot.competitorIds.length }
      });
      return store.get('marketSnapshots', id);
    }

    /* Persist detected deltas as market events + memory records. */
    function recordMarketEvents(events, input = {}) {
      const recorded = [];
      for (const ev of arr(events)) {
        if (!MARKET_EVENT_TYPES.includes(ev.type)) throw new Error(`recordMarketEvents: unknown market event type ${ev.type}`);
        const id = nextId('mev');
        const marketEvent = { id, ...ev, recordedAt: stamp() };
        store.put('marketEvents', marketEvent);
        const memory = {
          id: nextId('mem'),
          workspaceId: t(input.workspaceId) || marketEvent.workspaceId || null,
          businessId: marketEvent.businessId,
          type: marketEvent.type,
          detail: {
            metric: marketEvent.metric, from: marketEvent.from ?? null, to: marketEvent.to ?? null,
            change: marketEvent.change ?? null, competitorId: marketEvent.competitorId || null,
            betweenSnapshots: marketEvent.betweenSnapshots || null
          },
          evidenceRefs: arr(input.evidenceRefs).map(t).filter(Boolean),
          source: t(input.source) || 'delta_detection',
          recordedAt: stamp()
        };
        store.put('marketMemoryRecords', memory);
        ledger.append({
          type: 'market_delta_detected', entityType: 'market_event', entityId: id, businessId: marketEvent.businessId,
          evidenceRefs: memory.evidenceRefs,
          reason: `Market delta: ${ev.type}${ev.metric ? ' on ' + ev.metric : ''}${typeof ev.change === 'number' ? ' (' + (ev.change > 0 ? '+' : '') + ev.change + ')' : ''}.`,
          payload: { type: ev.type, metric: ev.metric || null, change: ev.change ?? null }
        });
        ledger.append({
          type: 'market_memory_recorded', entityType: 'market_memory', entityId: memory.id, businessId: marketEvent.businessId,
          evidenceRefs: memory.evidenceRefs,
          reason: `Market Memory stored: ${ev.type}.`,
          payload: { type: ev.type }
        });
        recorded.push({ marketEvent, memory });
      }
      return recorded;
    }

    /* Generic memory note from research, observations, verified actions, outcomes. */
    function recordMemoryNote(input) {
      const businessId = t(input?.businessId);
      if (!businessId) throw new Error('recordMemoryNote: businessId is required');
      const type = t(input?.type);
      if (!MARKET_EVENT_TYPES.includes(type) && !['VERIFIED_ACTION', 'OUTCOME', 'RESEARCH_FINDING', 'SOURCE_OBSERVATION'].includes(type)) {
        throw new Error(`recordMemoryNote: unknown note type ${type}`);
      }
      const memory = {
        id: nextId('mem'),
        workspaceId: t(input?.workspaceId) || null,
        businessId,
        type,
        detail: input?.detail || {},
        evidenceRefs: arr(input?.evidenceRefs).map(t).filter(Boolean),
        source: t(input?.source) || 'manual',
        recordedAt: stamp()
      };
      store.put('marketMemoryRecords', memory);
      ledger.append({
        type: 'market_memory_recorded', entityType: 'market_memory', entityId: memory.id, businessId,
        evidenceRefs: memory.evidenceRefs,
        reason: t(input?.reason) || `Market Memory stored: ${type}.`,
        payload: { type, source: memory.source }
      });
      return store.get('marketMemoryRecords', memory.id);
    }

    /* Customer / demand / trend signals with evidence. */
    function recordSignal(input) {
      const kind = input?.kind;
      if (!SIGNAL_KINDS.includes(kind)) throw new Error(`recordSignal: kind must be one of ${SIGNAL_KINDS.join('|')}`);
      const businessId = t(input?.businessId);
      if (!businessId) throw new Error('recordSignal: businessId is required');
      const evidenceRefs = arr(input?.evidenceRefs).map(t).filter(Boolean);
      if (!evidenceRefs.length) throw new Error('recordSignal: evidenceRefs are required — signals are observed, never invented');
      const signal = {
        id: nextId('sig'),
        workspaceId: t(input?.workspaceId) || null,
        businessId, kind,
        content: t(input?.content),
        confidence: typeof input?.confidence === 'number' ? Math.min(1, Math.max(0, input.confidence)) : 0.5,
        evidenceRefs, recordedAt: stamp()
      };
      store.put('signals', signal);
      ledger.append({
        type: 'signal_recorded', entityType: 'signal', entityId: signal.id, businessId,
        evidenceRefs, confidence: signal.confidence,
        reason: `${kind} signal: ${(signal.content || '').slice(0, 140)}`,
        payload: { kind, confidence: signal.confidence }
      });
      return signal;
    }

    function queryMarketMemory(filter = {}) {
      let out = store.list('marketMemoryRecords', m =>
        (!filter.workspaceId || m.workspaceId === filter.workspaceId) &&
        (!filter.businessId || m.businessId === filter.businessId) &&
        (!filter.types || !filter.types.length || filter.types.includes(m.type)) &&
        (!filter.since || m.recordedAt >= filter.since));
      if (typeof filter.limit === 'number') out = out.slice(0, filter.limit);
      return out.sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : (a.id < b.id ? -1 : 1)));
    }

    function competitorScan(businessId) {
      return store.list('competitors', c => c.businessId === businessId);
    }

    return Object.freeze({
      kind: 'scout-market-memory',
      version: 'rc38-market-memory-v1',
      MARKET_EVENT_TYPES, SIGNAL_KINDS, METRIC_DELTA_RULES,
      registerCompetitor, snapshotMarket, recordMarketEvents, recordMemoryNote, recordSignal,
      queryMarketMemory, competitorScan, detectMarketDeltas
    });
  }

  globalThis.ScoutMarketMemoryV3800 = Object.freeze({
    version: 'rc38-market-memory-v1',
    MARKET_EVENT_TYPES, SIGNAL_KINDS, METRIC_DELTA_RULES,
    detectMarketDeltas,
    createMarketMemory
  });
})();

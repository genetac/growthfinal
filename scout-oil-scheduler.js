/* RC36 — Continuous Intelligence: worker/scheduler catalog + digital twin deltas.
   Scheduled recrawls and monitors turn one-time audits into an accumulating
   Business Digital Twin. Delta classes (honesty-first):
   - FIXED: measured FAIL before, measured PASS now.
   - REGRESSED: measured PASS before, measured FAIL now.
   - DETECTED: failing now, prior state unknown (never called NEW without a measured before-state).
   - UNVERIFIED: failing before, current state not measured (fix can not be claimed).
   - IMPROVED / DECLINED / UNCHANGED: metric facts moved between twin snapshots.
   - COMPETITOR_GAIN / COMPETITOR_LOSS / MARKET_CHANGE: competition-domain mappings. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();
  const DAY = 86400000;

  const CADENCES = Object.freeze(['daily', 'weekly', 'monthly']);

  /* Declarative job catalog. Each job declares the agent tool that runs it and
     the minimum autonomy level; the runtime policy decides approval. */
  const JOB_CATALOG = Object.freeze([
    { id: 'gbp_monitor', cadence: 'daily', tool: 'analytics.ingest', level: 'L3', description: 'GBP profile changes', produces: ['gbp_impressions', 'gbp_calls'] },
    { id: 'review_monitor', cadence: 'daily', tool: 'analytics.ingest', level: 'L3', description: 'Review count and rating changes', produces: ['review_count', 'average_rating'] },
    { id: 'uptime_check', cadence: 'daily', tool: 'website.crawl', level: 'L3', description: 'Uptime and key conversion pages', produces: [] },
    { id: 'conversion_page_check', cadence: 'daily', tool: 'website.crawl', level: 'L3', description: 'Key conversion page integrity', produces: [] },
    { id: 'rank_check', cadence: 'weekly', tool: 'seo.get_serp', level: 'L3', description: 'Keyword rankings', produces: ['google_top3_keywords', 'google_top10_keywords'] },
    { id: 'competitor_scan', cadence: 'weekly', tool: 'competitor.compare', level: 'L3', description: 'Competitor visibility', produces: ['competitor_visibility_share', 'serp_overlap'] },
    { id: 'serp_snapshot', cadence: 'weekly', tool: 'seo.get_serp', level: 'L3', description: 'SERP snapshot for tracked keywords', produces: ['map_pack_presence'] },
    { id: 'new_content_check', cadence: 'weekly', tool: 'website.crawl', level: 'L3', description: 'New competitor content', produces: [] },
    { id: 'backlink_check', cadence: 'weekly', tool: 'analytics.ingest', level: 'L3', description: 'Backlink profile changes', produces: ['backlinks'] },
    { id: 'full_crawl', cadence: 'monthly', tool: 'website.crawl', level: 'L3', description: 'Full technical crawl + audit', produces: ['indexed_pages'] },
    { id: 'strategy_recalc', cadence: 'monthly', tool: 'growth.rank_opportunities', level: 'L1', description: 'Strategy recalculation from current twins', produces: [] },
    { id: 'market_analysis', cadence: 'monthly', tool: 'competitor.compare', level: 'L1', description: 'Market analysis rollup', produces: [] },
    { id: 'performance_review', cadence: 'monthly', tool: 'client.create_report', level: 'L2', description: 'KPI + outcome performance review', produces: ['actions_completed', 'verification_pass_rate'] }
  ]);

  /* Natural next boundary after the last run (no clamping). Overdue boundaries
     stay in the past so due-detection can see them; nextRun() reports them as-is. */
  function boundary(job, lastRunAtMs) {
    const last = new Date(lastRunAtMs);
    if (job.cadence === 'daily') return Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate()) + DAY;
    if (job.cadence === 'weekly') {
      const lastDay = Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate());
      const dow = new Date(lastDay).getUTCDay(); /* 0=Sun, 1=Mon */
      return lastDay + (((8 - dow) % 7) || 7) * DAY;
    }
    const d = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), 1));
    d.setUTCMonth(d.getUTCMonth() + 1);
    return d.getTime();
  }

  /* Pure cadence math: next run anchored to last run, UTC-midnight aligned.
     daily -> next day; weekly -> next Monday; monthly -> 1st of next month. */
  function nextRun(jobId, lastRunAtMs, nowMs) {
    const job = JOB_CATALOG.find(j => j.id === jobId);
    if (!job) throw new Error(`nextRun: unknown job ${jobId}`);
    if (lastRunAtMs == null) return new Date(nowMs).toISOString();
    return new Date(boundary(job, lastRunAtMs)).toISOString();
  }

  /* Check-state delta matrix (pure). */
  function deltaCheckStates(prevStates, nextStates) {
    const prev = new Map((prevStates || []).map(s => [s.id, s]));
    const out = [];
    const seen = new Set();
    for (const ns of nextStates || []) {
      seen.add(ns.id);
      const ps = prev.get(ns.id);
      const before = ps ? ps.state : 'ABSENT';
      if (ns.state === 'FAIL') {
        if (before === 'FAIL') out.push({ id: ns.id, delta: 'UNCHANGED', before, after: 'FAIL' });
        else if (before === 'PASS') out.push({ id: ns.id, delta: 'REGRESSED', before, after: 'FAIL' });
        else out.push({ id: ns.id, delta: 'DETECTED', before: 'NOT_MEASURED', after: 'FAIL' });
      } else if (ns.state === 'PASS') {
        if (before === 'FAIL') out.push({ id: ns.id, delta: 'FIXED', before, after: 'PASS' });
      } else if (ns.state === 'NOT_MEASURED' || ns.state === 'UNKNOWN') {
        if (before === 'FAIL') out.push({ id: ns.id, delta: 'UNVERIFIED', before, after: 'NOT_MEASURED' });
      }
    }
    for (const ps of prevStates || []) {
      if (!seen.has(ps.id) && ps.state === 'FAIL') out.push({ id: ps.id, delta: 'UNVERIFIED', before: 'FAIL', after: 'NOT_MEASURED' });
    }
    return out;
  }

  /* Metric fact deltas between two instants (pure, given the fact lists). */
  function deltaMetricFacts(prevFacts, nextFacts) {
    const prevLatest = {};
    for (const f of prevFacts || []) if (!(f.metricId in prevLatest) || f.periodEnd > prevLatest[f.metricId].periodEnd) prevLatest[f.metricId] = f;
    const nextLatest = {};
    for (const f of nextFacts || []) if (!(f.metricId in nextLatest) || f.periodEnd > nextLatest[f.metricId].periodEnd) nextLatest[f.metricId] = f;
    const out = [];
    const ids = new Set([...Object.keys(prevLatest), ...Object.keys(nextLatest)]);
    for (const metricId of ids) {
      const p = prevLatest[metricId], n = nextLatest[metricId];
      const def = globalThis.ScoutOilAnalyticsV3600?.METRICS?.[metricId];
      if (!p || !n) { out.push({ metricId, delta: 'UNVERIFIED', reason: 'NOT_MEASURED on one side of the comparison' }); continue; }
      const delta = Math.round((n.value - p.value) * 10000) / 10000;
      let cls = 'UNCHANGED';
      if (delta !== 0) {
        const good = def ? (def.higherIsBetter ? delta > 0 : delta < 0) : delta > 0;
        cls = good ? 'IMPROVED' : 'DECLINED';
      }
      out.push({ metricId, delta: cls, from: p.value, to: n.value, change: delta, domain: def?.domain || null });
    }
    return out;
  }

  /* Map competition-domain metric deltas to market-level classes. */
  function classifyMarketDeltas(metricDeltas) {
    const out = [];
    for (const d of metricDeltas) {
      if (d.domain === 'competition') {
        if (d.metricId === 'competitor_visibility_share') {
          if (d.delta === 'DECLINED') out.push({ class: 'COMPETITOR_GAIN', metricId: d.metricId, detail: d });
          else if (d.delta === 'IMPROVED') out.push({ class: 'COMPETITOR_LOSS', metricId: d.metricId, detail: d });
        } else if (d.metricId === 'serp_overlap' && d.delta !== 'UNCHANGED' && d.delta !== 'UNVERIFIED') {
          out.push({ class: 'MARKET_CHANGE', metricId: d.metricId, detail: d });
        }
      }
    }
    return out;
  }

  function createScheduler(deps) {
    const { store, ledger, now = () => Date.now(), analytics } = deps || {};
    if (!store || !ledger) throw new Error('createScheduler: store and ledger are required');

    function jobStateKey(businessId, jobId) { return `${businessId}::${jobId}`; }

    function dueJobs(businessId, atMs) {
      const ref = atMs == null ? now() : atMs;
      return JOB_CATALOG.map(job => {
        const st = store.get('jobState', jobStateKey(businessId, job.id));
        const raw = st ? boundary(job, Date.parse(st.lastRunAt)) : ref;
        const nextRunAt = new Date(raw).toISOString();
        return {
          jobId: job.id, cadence: job.cadence, tool: job.tool, level: job.level,
          description: job.description,
          lastRunAt: st ? st.lastRunAt : null,
          nextRunAt,
          due: raw <= ref
        };
      }).filter(j => j.due);
    }

    function recordJobRun(businessId, jobId, input = {}) {
      const job = JOB_CATALOG.find(j => j.id === jobId);
      if (!job) throw new Error(`recordJobRun: unknown job ${jobId}`);
      const at = t(input.at) || new Date(now()).toISOString();
      store.put('jobState', {
        id: jobStateKey(businessId, jobId), businessId, jobId,
        cadence: job.cadence, lastRunAt: at, outcome: input.outcome || 'OK', runs: (store.get('jobState', jobStateKey(businessId, jobId))?.runs || 0) + 1
      });
      const id = 'jobrun_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      store.put('jobRuns', { id, businessId, jobId, at, outcome: input.outcome || 'OK', details: input.details || null });
      ledger.append({
        type: 'job_run', entityType: 'job_run', entityId: id, businessId,
        evidenceRefs: Array.isArray(input.evidenceRefs) ? input.evidenceRefs.map(String) : [],
        reason: `Scheduled job ${jobId} (${job.cadence}) ran: ${input.outcome || 'OK'}.`,
        payload: { jobId, cadence: job.cadence, outcome: input.outcome || 'OK' }
      });
      return store.get('jobRuns', id);
    }

    /* Twin: chronological scan snapshots for one business. */
    function twin(businessId) {
      const b = store.get('businesses', businessId);
      if (!b) throw new Error(`twin: business not found: ${businessId}`);
      return {
        businessId,
        snapshots: b.scanHistory.map(s => ({
          scanId: s.scanId, capturedAt: s.capturedAt, finalUrl: s.finalUrl,
          summaryHash: s.summaryHash, stateCounts: s.stateCounts, hasSegmentPlan: s.segmentPlan
        })),
        observationCount: b.scanHistory.length
      };
    }

    /* diffScans: full delta picture between two stored scans. */
    function diffScans(businessId, fromScanId, toScanId) {
      const from = store.get('observations', fromScanId);
      const to = store.get('observations', toScanId);
      if (!from || !to) throw new Error('diffScans: both scan ids must be recorded');
      if (from.businessId !== businessId || to.businessId !== businessId) throw new Error('diffScans: scans belong to a different business');
      const checkDeltas = deltaCheckStates(from.audit?.states || [], to.audit?.states || []);
      let metricDeltas = [];
      if (analytics) {
        const all = store.list('metricFacts', f => f.businessId === businessId);
        const fromMs = Date.parse(from.capturedAt), toMs = Date.parse(to.capturedAt);
        metricDeltas = deltaMetricFacts(
          all.filter(f => Date.parse(f.periodEnd) <= fromMs),
          all.filter(f => Date.parse(f.periodEnd) > fromMs && Date.parse(f.periodEnd) <= toMs)
        );
      }
      return {
        businessId, fromScanId, toScanId,
        fromCapturedAt: from.capturedAt, toCapturedAt: to.capturedAt,
        checkDeltas, metricDeltas,
        marketDeltas: classifyMarketDeltas(metricDeltas),
        summary: {
          fixed: checkDeltas.filter(d => d.delta === 'FIXED').length,
          regressed: checkDeltas.filter(d => d.delta === 'REGRESSED').length,
          detected: checkDeltas.filter(d => d.delta === 'DETECTED').length,
          unverified: checkDeltas.filter(d => d.delta === 'UNVERIFIED').length,
          improved: metricDeltas.filter(d => d.delta === 'IMPROVED').length,
          declined: metricDeltas.filter(d => d.delta === 'DECLINED').length
        }
      };
    }

    return Object.freeze({
      kind: 'scout-oil-scheduler',
      version: 'rc36-oil-scheduler-v1',
      JOB_CATALOG, nextRun, dueJobs, recordJobRun,
      twin, diffScans, deltaCheckStates, deltaMetricFacts, classifyMarketDeltas
    });
  }

  globalThis.ScoutOilSchedulerV3600 = Object.freeze({
    version: 'rc36-oil-scheduler-v1',
    JOB_CATALOG, CADENCES, nextRun, deltaCheckStates, deltaMetricFacts, classifyMarketDeltas, createScheduler
  });
})();

/* RC36 — Growth Analytics Semantic Layer.
   The AI never needs to know how GA4, Search Console, GBP or Scout structure
   their data — it asks for a metric and the layer resolves sources, periods
   and aggregation. Honesty rules:
   - A metric with no ingested facts reports measured: false, NEVER 0.
   - Conflicting sources are surfaced, not silently averaged.
   - ROI is quantified only when a monetization map is configured by the operator;
     otherwise metric deltas are returned with quantified: false. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();
  const isFiniteNum = v => typeof v === 'number' && isFinite(v);

  const DOMAINS = Object.freeze(['traffic', 'seo', 'local_search', 'competition', 'conversion', 'revenue', 'reputation', 'execution']);

  const SOURCES = Object.freeze({
    scout_crawl: { label: 'Scout crawler observation', autonomy: 'L0' },
    ga4: { label: 'Google Analytics 4', autonomy: 'L3' },
    search_console: { label: 'Google Search Console', autonomy: 'L3' },
    gbp: { label: 'Google Business Profile', autonomy: 'L3' },
    pagespeed: { label: 'PageSpeed / CrUX', autonomy: 'L3' },
    serp: { label: 'SERP snapshot provider', autonomy: 'L3' },
    competitor_crawl: { label: 'Competitor crawler', autonomy: 'L3' },
    crm: { label: 'Growth OS CRM (internal)', autonomy: 'L0' },
    manual_observation: { label: 'Operator-recorded observation', autonomy: 'L1' },
    verification: { label: 'OIL verification engine (internal)', autonomy: 'L0' }
  });

  /* Metric registry: id -> { domain, unit, aggregation, higherIsBetter, sources (priority order), period } */
  const METRICS = Object.freeze({
    organic_sessions: { domain: 'traffic', unit: 'sessions', aggregation: 'sum', higherIsBetter: true, sources: ['ga4', 'manual_observation'], period: 'daily' },
    total_sessions: { domain: 'traffic', unit: 'sessions', aggregation: 'sum', higherIsBetter: true, sources: ['ga4', 'manual_observation'], period: 'daily' },
    bounce_rate: { domain: 'traffic', unit: 'ratio', aggregation: 'average', higherIsBetter: false, sources: ['ga4', 'manual_observation'], period: 'daily' },
    google_top3_keywords: { domain: 'seo', unit: 'keywords', aggregation: 'latest', higherIsBetter: true, sources: ['serp', 'search_console', 'manual_observation'], period: 'weekly' },
    google_top10_keywords: { domain: 'seo', unit: 'keywords', aggregation: 'latest', higherIsBetter: true, sources: ['serp', 'search_console', 'manual_observation'], period: 'weekly' },
    indexed_pages: { domain: 'seo', unit: 'pages', aggregation: 'latest', higherIsBetter: true, sources: ['search_console', 'scout_crawl'], period: 'weekly' },
    backlinks: { domain: 'seo', unit: 'links', aggregation: 'latest', higherIsBetter: true, sources: ['serp', 'manual_observation'], period: 'weekly' },
    gbp_impressions: { domain: 'local_search', unit: 'impressions', aggregation: 'sum', higherIsBetter: true, sources: ['gbp', 'manual_observation'], period: 'daily' },
    gbp_calls: { domain: 'local_search', unit: 'calls', aggregation: 'sum', higherIsBetter: true, sources: ['gbp', 'manual_observation'], period: 'daily' },
    gbp_direction_requests: { domain: 'local_search', unit: 'requests', aggregation: 'sum', higherIsBetter: true, sources: ['gbp', 'manual_observation'], period: 'daily' },
    map_pack_presence: { domain: 'local_search', unit: 'keywords', aggregation: 'latest', higherIsBetter: true, sources: ['serp', 'manual_observation'], period: 'weekly' },
    competitor_visibility_share: { domain: 'competition', unit: 'share', aggregation: 'latest', higherIsBetter: false, sources: ['serp', 'competitor_crawl', 'manual_observation'], period: 'weekly' },
    serp_overlap: { domain: 'competition', unit: 'keywords', aggregation: 'latest', higherIsBetter: false, sources: ['serp'], period: 'weekly' },
    reservation_conversion_rate: { domain: 'conversion', unit: 'ratio', aggregation: 'average', higherIsBetter: true, sources: ['ga4', 'manual_observation'], period: 'daily' },
    lead_count: { domain: 'conversion', unit: 'leads', aggregation: 'sum', higherIsBetter: true, sources: ['ga4', 'crm', 'manual_observation'], period: 'daily' },
    organic_leads: { domain: 'conversion', unit: 'leads', aggregation: 'sum', higherIsBetter: true, sources: ['ga4', 'crm', 'manual_observation'], period: 'daily' },
    monthly_revenue: { domain: 'revenue', unit: 'currency', aggregation: 'sum', higherIsBetter: true, sources: ['crm', 'manual_observation'], period: 'monthly' },
    average_order_value: { domain: 'revenue', unit: 'currency', aggregation: 'average', higherIsBetter: true, sources: ['crm', 'ga4', 'manual_observation'], period: 'monthly' },
    review_count: { domain: 'reputation', unit: 'reviews', aggregation: 'latest', higherIsBetter: true, sources: ['gbp', 'manual_observation'], period: 'weekly' },
    average_rating: { domain: 'reputation', unit: 'rating', aggregation: 'latest', higherIsBetter: true, sources: ['gbp', 'manual_observation'], period: 'weekly' },
    actions_completed: { domain: 'execution', unit: 'actions', aggregation: 'sum', higherIsBetter: true, sources: ['verification'], period: 'monthly' },
    verification_pass_rate: { domain: 'execution', unit: 'ratio', aggregation: 'average', higherIsBetter: true, sources: ['verification'], period: 'monthly' }
  });

  /* Period resolution: 'last_N_days' / 'last_N_weeks' / 'last_N_months' given an end timestamp. UTC-day aligned. */
  function resolvePeriod(period, nowMs) {
    const end = new Date(nowMs);
    const endDay = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
    const m = /^last_(\d+)_(day|week|month)s?$/.exec(String(period || ''));
    if (!m) throw new Error(`resolvePeriod: unsupported period expression ${period} (use last_N_days|weeks|months)`);
    const n = Number(m[1]);
    const unitMs = m[2] === 'day' ? 86400000 : m[2] === 'week' ? 7 * 86400000 : null;
    let startMs;
    if (unitMs) startMs = endDay - n * unitMs;
    else {
      const d = new Date(endDay);
      d.setUTCMonth(d.getUTCMonth() - n);
      startMs = d.getTime();
    }
    return { startMs, endMs: endDay + 86400000 };
  }

  function createAnalytics(deps) {
    const { store, ledger, now = () => Date.now() } = deps || {};
    if (!store || !ledger) throw new Error('createAnalytics: store and ledger are required');

    /* ingest(fact) — a fact is a measured value from a known source. Absent data
       is simply never ingested; the layer then reports NOT_MEASURED for it. */
    function ingest(input) {
      const businessId = t(input?.businessId);
      const metricId = t(input?.metricId);
      const sourceId = t(input?.sourceId);
      const value = input?.value;
      if (!businessId) throw new Error('ingest: businessId is required');
      if (!METRICS[metricId]) throw new Error(`ingest: unknown metricId ${metricId}`);
      if (!Object.prototype.hasOwnProperty.call(SOURCES, sourceId)) throw new Error(`ingest: unknown sourceId ${sourceId}`);
      if (!METRICS[metricId].sources.includes(sourceId)) {
        throw new Error(`ingest: source ${sourceId} is not a declared source for metric ${metricId}`);
      }
      if (!isFiniteNum(value)) throw new Error('ingest: value must be a finite number — unmeasured data is not ingested');
      const id = 'fact_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      const fact = {
        id, businessId, metricId, sourceId, value,
        periodStart: t(input?.periodStart) || new Date(now() - 86400000).toISOString(),
        periodEnd: t(input?.periodEnd) || new Date(now()).toISOString(),
        ingestedAt: new Date(now()).toISOString(),
        evidenceRefs: Array.isArray(input?.evidenceRefs) ? input.evidenceRefs.map(String) : []
      };
      store.put('metricFacts', fact);
      ledger.append({
        type: 'metric_ingested', entityType: 'metric_fact', entityId: id, businessId,
        reason: `${metricId} = ${value} from ${sourceId}.`, payload: { metricId, sourceId, value }
      });
      return store.get('metricFacts', id);
    }

    function factsFor(businessId, metricId) {
      return store.list('metricFacts', f => f.businessId === businessId && f.metricId === metricId)
        .sort((a, b) => (a.periodEnd < b.periodEnd ? -1 : a.periodEnd > b.periodEnd ? 1 : 0));
    }

    /* metric(businessId, metricId, { period }) — the single entry point the AI uses. */
    function metric(businessId, metricId, opts = {}) {
      const def = METRICS[metricId];
      if (!def) throw new Error(`metric: unknown metricId ${metricId}`);
      const period = opts.period || `last_30_days`;
      let range;
      try { range = resolvePeriod(period, now()); }
      catch { range = { startMs: 0, endMs: Infinity }; }
      const inPeriod = factsFor(businessId, metricId)
        .filter(f => {
          const end = Date.parse(f.periodEnd);
          return end > range.startMs && end <= range.endMs;
        });
      if (!inPeriod.length) {
        return { businessId, metricId, period, measured: false, reason: 'NOT_MEASURED', unit: def.unit, domain: def.domain };
      }
      const bySource = {};
      for (const f of inPeriod) (bySource[f.sourceId] = bySource[f.sourceId] || []).push(f);
      const sourceIds = Object.keys(bySource);
      const preferred = def.sources.find(s => sourceIds.includes(s)) || sourceIds[0];
      const facts = bySource[preferred];
      let value;
      if (def.aggregation === 'sum') value = facts.reduce((n, f) => n + f.value, 0);
      else if (def.aggregation === 'average') value = facts.reduce((n, f) => n + f.value, 0) / facts.length;
      else value = facts[facts.length - 1].value;
      value = Math.round(value * 10000) / 10000;
      return {
        businessId, metricId, period, measured: true, value, unit: def.unit,
        domain: def.domain, higherIsBetter: def.higherIsBetter,
        aggregation: def.aggregation, sourceId: preferred,
        sourceCount: facts.length,
        conflictingSources: sourceIds.length > 1 ? sourceIds : null,
        facts: facts.map(f => ({ id: f.id, value: f.value, periodStart: f.periodStart, periodEnd: f.periodEnd, evidenceRefs: f.evidenceRefs }))
      };
    }

    /* baseline: the latest measured fact at or before the reference point. */
    function baseline(businessId, metricId, opts = {}) {
      const refMs = opts.at ? Date.parse(opts.at) : now();
      const def = METRICS[metricId];
      if (!def) throw new Error(`baseline: unknown metricId ${metricId}`);
      const before = factsFor(businessId, metricId).filter(f => Date.parse(f.periodEnd) <= refMs);
      const latest = before[before.length - 1] || null;
      if (!latest) return { businessId, metricId, measured: false, reason: 'NOT_MEASURED' };
      return { businessId, metricId, measured: true, value: latest.value, at: latest.periodEnd, sourceId: latest.sourceId, factId: latest.id };
    }

    function comparePeriod(businessId, metricId, opts = {}) {
      const def = METRICS[metricId];
      if (!def) throw new Error(`comparePeriod: unknown metricId ${metricId}`);
      const from = metric(businessId, metricId, { period: opts.from });
      const to = metric(businessId, metricId, { period: opts.to });
      if (!from.measured || !to.measured) {
        return {
          businessId, metricId, from: from.period, to: to.period, measured: false,
          reason: `NOT_MEASURED: ${!from.measured ? 'from-period' : ''}${!from.measured && !to.measured ? ' and ' : ''}${!to.measured ? 'to-period' : ''} has no facts`
        };
      }
      const delta = Math.round((to.value - from.value) * 10000) / 10000;
      const deltaPct = from.value !== 0 ? Math.round((delta / Math.abs(from.value)) * 10000) / 100 : null;
      const direction = delta === 0 ? 'UNCHANGED' : (delta > 0 ? 'INCREASE' : 'DECREASE');
      return {
        businessId, metricId, measured: true, from: from.period, to: to.period,
        fromValue: from.value, toValue: to.value, delta, deltaPct,
        direction, goodForBusiness: def.higherIsBetter ? delta > 0 : delta < 0,
        unit: def.unit, domain: def.domain
      };
    }

    /* roi(actionId): metric deltas are always reported; euro ROI only with a
       operator-provided monetization map { metricId: { unitValue, currency } }. */
    function roi(actionId, opts = {}) {
      const action = store.get('actions', actionId);
      if (!action) throw new Error(`roi: action not found: ${actionId}`);
      const base = action.baselineMetrics || {};
      const result = action.resultMetrics || {};
      const metricIds = Object.keys(result).filter(k => base[k] && isFiniteNum(base[k].value) && isFiniteNum(result[k].value));
      const monetization = opts.monetization || null;
      const deltas = metricIds.map(k => ({
        metricId: k,
        from: base[k].value, to: result[k].value,
        delta: Math.round((result[k].value - base[k].value) * 10000) / 10000,
        unit: METRICS[k]?.unit || null,
        higherIsBetter: METRICS[k]?.higherIsBetter ?? null
      }));
      if (!metricIds.length) {
        return { actionId, measured: false, reason: 'NOT_MEASURED: no baseline+result metric pair on this action', metricDeltas: [] };
      }
      if (!monetization) {
        return { actionId, measured: true, quantified: false, reason: 'MONETIZATION_NOT_CONFIGURED: metric deltas reported; provide a monetization map to express ROI in currency', metricDeltas: deltas };
      }
      let value = 0; const used = []; const missing = [];
      for (const d of deltas) {
        const m = monetization[d.metricId];
        if (!m || !isFiniteNum(m.unitValue)) { missing.push(d.metricId); continue; }
        const signed = (d.higherIsBetter ?? true) ? d.delta : -d.delta;
        if (signed > 0) { value += signed * m.unitValue; used.push(d.metricId); }
      }
      const cost = opts.cost != null && isFiniteNum(opts.cost) ? opts.cost : null;
      const currency = Object.values(monetization).find(m => m && m.currency)?.currency || 'EUR';
      return {
        actionId, measured: true, quantified: true,
        value: Math.round(value * 100) / 100, currency,
        cost, roi: cost ? Math.round(((value - cost) / cost) * 1000) / 1000 : null,
        monetizedMetrics: used, unmonetizedMetrics: missing, metricDeltas: deltas
      };
    }

    /* Domain rollup for dashboards: every domain shows measured AND unmeasured metrics. */
    function domainOverview(businessId) {
      const out = {};
      for (const domain of DOMAINS) {
        out[domain] = Object.keys(METRICS)
          .filter(id => METRICS[id].domain === domain)
          .map(id => {
            const m = metric(businessId, id);
            return { metricId: id, measured: m.measured, value: m.measured ? m.value : null };
          });
      }
      return out;
    }

    return Object.freeze({
      kind: 'scout-oil-analytics',
      version: 'rc36-oil-analytics-v1',
      METRICS, SOURCES, DOMAINS, resolvePeriod,
      ingest, metric, baseline, comparePeriod, roi, domainOverview
    });
  }

  globalThis.ScoutOilAnalyticsV3600 = Object.freeze({
    version: 'rc36-oil-analytics-v1',
    METRICS, SOURCES, DOMAINS, resolvePeriod, createAnalytics
  });
})();

/* RC35.1 — Segment Compiler hardening.
   Turns audit states + observation into per-segment implementation specs,
   injected prompts, acceptance criteria and verification expectations.
   Pure; no network, no eval. Missing evidence stays NOT_MEASURED. */
(() => {
  'use strict';
  const arr = v => Array.isArray(v) ? v : [];
  const t = v => String(v ?? '').replace(/\s+/g, ' ').trim();
  const NM = 'NOT_MEASURED';
  const path = (o, p) => String(p).split('.').reduce((v, k) => v == null ? undefined : v[k], o);
  const isMissing = v => v === undefined || v === null || v === NM;
  const sevRank = { critical: 4, high: 3, medium: 2, low: 1 };
  const listMeasured = (xs, n = 8) => {
    if (!Array.isArray(xs)) return NM;
    const a = xs.map(t).filter(Boolean);
    return a.length ? a.slice(0, n).join(', ') + (a.length > n ? ` (+${a.length - n} more)` : '') : 'none observed';
  };
  const hasProp = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
  const acceptanceIsManual = a => /^manual-/.test(a?.verify?.method || '') || a?.verify?.method === 'provider-field';

  /* Variable resolvers. A resolver may summarize an observed empty set, but it may never turn an
     absent source field into a plausible value or a false "none observed" statement. */
  const VARS = {
    SITE_URL: o => t(o.finalUrl) || NM,
    SITE_ORIGIN: o => { try { return new URL(o.finalUrl).origin; } catch { return NM; } },
    SITEMAP_URL: o => {
      const refs = o?.site?.robots?.sitemapReferences;
      if (Array.isArray(refs) && refs.length) return t(refs[0]) || NM;
      return t(o?.site?.sitemap?.url) || NM;
    },
    BLOCKED_RESOURCE_SUMMARY: o => o.site?.resourcesAllowed === false
      ? 'robots.txt currently blocks render-critical resources'
      : (o.site?.resourcesAllowed === true ? 'no blocked render resources observed' : NM),
    SITEMAP_MISSING_COUNT: o => o.site?.sitemap?.urlsMissingFromCrawl ?? NM,
    SITEMAP_NONINDEXABLE_COUNT: o => o.site?.sitemap?.urlsNotIndexable ?? NM,
    SITEMAP_REDIRECTING_COUNT: o => o.site?.sitemap?.urlsRedirecting ?? NM,
    CANONICAL_DEFECT_SUMMARY: (o, a) => {
      const ids = ['CRAWL-09', 'CRAWL-10', 'CRAWL-11', 'CRAWL-12', 'CRAWL-18', 'CRAWL-29'];
      const states = arr(a?.states).filter(s => ids.includes(s.id));
      const measured = states.filter(s => s.state === 'FAIL' || s.state === 'PASS');
      if (!measured.length) return NM;
      const failed = measured.filter(s => s.state === 'FAIL').map(s => `${s.id} ${s.title || ''}`.trim());
      return failed.length ? failed.join('; ') : 'no canonical defect observed among measured canonical checks';
    },
    NOT_FOUND_PROBE: o => t(o.site?.notFound?.probeUrl) || NM,
    NOT_FOUND_STATUS: o => o.site?.notFound?.status ?? NM,
    SOFT_404: o => o.site?.notFound?.soft404Suspected ?? NM,
    CONTACT_ROUTE: o => Array.isArray(o.pages) ? (t(o.pages.find(p => p.role === 'contact')?.url) || NM) : NM,
    CLUSTER_HEADTERMS: o => Array.isArray(o.keywordEngine?.clusters)
      ? listMeasured(o.keywordEngine.clusters.map(c => c.displayName || c.headTerm)) : NM,
    DUPLICATE_TITLE_SUMMARY: o => {
      const g = o.graph?.duplicateTitleGroups;
      if (!Array.isArray(g)) return NM;
      return g.length ? `${g.length} duplicate title group(s): ${listMeasured(g.map(x => t(x.title || x.value || x.key)))}` : 'no duplicate titles observed';
    },
    DUPLICATE_META_SUMMARY: o => {
      const g = o.graph?.duplicateMetaDescriptionGroups;
      if (!Array.isArray(g)) return NM;
      return g.length ? `${g.length} duplicate description group(s)` : 'no duplicate descriptions observed';
    },
    MISSING_META_URLS: o => Array.isArray(o.pages)
      ? listMeasured(o.pages.filter(p => p.indexable !== false && hasProp(p, 'metaDescription') && !t(p.metaDescription)).map(p => p.url)) : NM,
    LOCATION_TERMS: o => Array.isArray(o.entity?.locationTermsObserved) ? listMeasured(o.entity.locationTermsObserved) : NM,
    PRIMARY_ACTION: o => {
      if (!Array.isArray(o.pages)) return NM;
      return o.pages.some(p => p.primaryCta === true) ? 'the existing observed primary action' : NM;
    },
    OG_GAP_SUMMARY: o => {
      if (!Array.isArray(o.pages)) return NM;
      const measured = o.pages.filter(p => p.openGraph && typeof p.openGraph === 'object');
      if (!measured.length) return NM;
      const bad = measured.filter(p => !(p.openGraph.title && p.openGraph.description && p.openGraph.image));
      return bad.length ? `${bad.length} measured page(s) with incomplete Open Graph: ${listMeasured(bad.map(p => p.url), 5)}` : 'Open Graph complete on measured pages';
    },
    FAVICON_FOUND: o => o.site?.favicon?.found ?? NM,
    FAVICON_URL: o => t(o.site?.favicon?.url) || NM,
    MISSING_ALT_SUMMARY: o => {
      if (!Array.isArray(o.pages)) return NM;
      const measured = o.pages.filter(p => Number.isFinite(Number(p.images?.missingAlt)));
      if (!measured.length) return NM;
      const bad = measured.filter(p => Number(p.images.missingAlt) > 0);
      const total = bad.reduce((n, p) => n + Number(p.images.missingAlt), 0);
      return bad.length ? `${total} image(s) without alt across ${bad.length} measured page(s): ${listMeasured(bad.map(p => `${p.url} (${p.images.missingAlt})`), 6)}` : 'no missing alt observed on measured pages';
    },
    PHONE_OBSERVED: o => Array.isArray(o.entity?.phonesObserved) ? (t(o.entity.phonesObserved[0]) || NM) : NM,
    TEL_GAP_SUMMARY: o => {
      if (!Array.isArray(o.pages)) return NM;
      const measured = o.pages.filter(p => typeof p.phoneObserved === 'boolean' || typeof p.telLink === 'boolean');
      if (!measured.length) return NM;
      return listMeasured(measured.filter(p => p.phoneObserved === true && p.telLink !== true).map(p => p.url));
    },
    CTA_GAP_SUMMARY: o => {
      if (!Array.isArray(o.pages)) return NM;
      const eligible = o.pages.filter(p => p.role === 'service' || p.role === 'commercial');
      if (!eligible.length || !eligible.some(p => typeof p.primaryCta === 'boolean')) return NM;
      return listMeasured(eligible.filter(p => p.primaryCta !== true).map(p => p.url));
    },
    QUESTION_EVIDENCE: o => {
      const paaKnown = Array.isArray(o.searchIntelligence?.peopleAlsoAsk);
      const clustersKnown = Array.isArray(o.keywordEngine?.clusters);
      if (!paaKnown && !clustersKnown) return NM;
      const questions = [
        ...(paaKnown ? o.searchIntelligence.peopleAlsoAsk.map(x => x?.text || x?.query) : []),
        ...(clustersKnown ? o.keywordEngine.clusters
          .filter(c => Array.isArray(c.modifierClasses) && c.modifierClasses.includes('question'))
          .flatMap(c => Array.isArray(c.queries) ? c.queries.map(q => q?.query) : []) : [])
      ];
      return listMeasured(questions, 12);
    },
    ANALYTICS_DETECTED: o => o.site?.analytics?.detected ?? NM,
    ANALYTICS_VENDORS: o => Array.isArray(o.site?.analytics?.vendors) ? listMeasured(o.site.analytics.vendors) : NM,
    CONSENT_DETECTED: o => o.site?.cookieConsent?.detected ?? NM,
    VIEWPORT_GAP_SUMMARY: o => {
      if (!Array.isArray(o.pages)) return NM;
      const measured = o.pages.filter(p => typeof p.mobileViewport === 'boolean');
      if (!measured.length) return NM;
      return listMeasured(measured.filter(p => p.mobileViewport !== true).map(p => p.url));
    },
    LANDMARK_GAP_SUMMARY: o => {
      if (!Array.isArray(o.pages)) return NM;
      const measured = o.pages.filter(p => p.landmarks && typeof p.landmarks === 'object');
      if (!measured.length) return NM;
      return listMeasured(measured.filter(p => !(p.landmarks.main && p.landmarks.nav && p.landmarks.header && p.landmarks.footer)).map(p => p.url));
    },
    HTML_LANG: o => Array.isArray(o.pages) && o.pages.length ? (t(o.pages[0]?.htmlLang) || NM) : NM,
    BROKEN_LINK_SUMMARY: o => {
      const b = o.graph?.brokenInternalLinks;
      if (!Array.isArray(b)) return NM;
      return b.length ? `${b.length} broken internal link(s): ${listMeasured(b.map(x => t(x.url || x.to || x)), 10)}` : 'no broken internal links observed';
    },
    COMPRESSION: o => o.site?.compression ?? NM,
    ASSET_CACHING: o => o.site?.assetCaching ?? NM,
    IMAGE_DEFECT_SUMMARY: o => {
      if (!Array.isArray(o.pages)) return NM;
      const measured = o.pages.filter(p => Number.isFinite(Number(p.images?.oversizedBytes)) || Number.isFinite(Number(p.images?.missingDimensions)));
      if (!measured.length) return NM;
      const over = measured.reduce((n, p) => n + (Number.isFinite(Number(p.images?.oversizedBytes)) ? Number(p.images.oversizedBytes) : 0), 0);
      const dim = measured.reduce((n, p) => n + (Number.isFinite(Number(p.images?.missingDimensions)) ? Number(p.images.missingDimensions) : 0), 0);
      return `${over} oversized image byte-weight flag(s), ${dim} image(s) without declared dimensions across measured pages`;
    },
    RENDER_DEPENDENCY_SUMMARY: o => {
      if (!Array.isArray(o.pages)) return NM;
      const measured = o.pages.filter(p => hasProp(p, 'renderDependency'));
      if (!measured.length) return NM;
      return listMeasured(measured.filter(p => p.renderDependency === 'client-required').map(p => p.url));
    },
    HOME_MS: o => o.site?.responseTiming?.homeElapsedMs ?? NM,
    MEDIAN_MS: o => o.site?.responseTiming?.medianElapsedMs ?? NM
  };

  function inject(text, observation, audit) {
    return String(text).replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, key) => {
      const fn = VARS[key];
      if (!fn) return NM;
      try {
        const v = fn(observation || {}, audit || {});
        return isMissing(v) || v === '' ? NM : String(v);
      } catch { return NM; }
    });
  }

  function mapChecks(pack, audit) {
    const stateById = new Map(arr(audit?.states).map(s => [s.id, s]));
    return pack.checkIds.map(id => {
      const s = stateById.get(id);
      return {
        id, state: s?.state || 'UNKNOWN', title: s?.title || null,
        severity: s?.severity || null, reason: s?.reason || null,
        evidenceRefs: arr(s?.evidenceRefs), affectedUrls: arr(s?.affectedUrls)
      };
    });
  }

  /* Pack state from registry check states plus observation coverage. Missing required evidence may never
     resolve to SATISFIED, even if an older audit normalizer accidentally emitted PASS. */
  function resolveState(pack, observation, audit, packsModule) {
    const checks = mapChecks(pack, audit);
    const failed = checks.filter(c => c.state === 'FAIL');
    const notMeasured = checks.filter(c => c.state === 'NOT_MEASURED' || c.state === 'UNKNOWN');
    const passed = checks.filter(c => c.state === 'PASS');
    const missingFields = arr(pack.requiredObservationFields).filter(f => isMissing(path(observation, f)));

    const applicable = packsModule.applicability[pack.applicability];
    if (typeof applicable !== 'function') {
      return { status: 'UNVERIFIED', checks, failed, notMeasured, passed, missingFields, severity: null, applicabilityUnknown: true, reason: `Applicability predicate ${pack.applicability} is unavailable; scope cannot be decided safely.` };
    }
    let applicabilityResult;
    try { applicabilityResult = applicable(observation || {}); }
    catch { applicabilityResult = null; }

    if (applicabilityResult === false) {
      return { status: 'NOT_APPLICABLE', checks: [], failed: [], notMeasured: [], passed: [], missingFields, severity: null, applicabilityUnknown: false, reason: `Applicability predicate ${pack.applicability} was measured and did not hold for this site.` };
    }
    if (applicabilityResult !== true && !failed.length) {
      return { status: 'UNVERIFIED', checks, failed, notMeasured, passed, missingFields, severity: null, applicabilityUnknown: true, reason: `Applicability predicate ${pack.applicability} could not be measured from the current observation.` };
    }

    const severity = failed.length ? failed.map(c => c.severity).sort((a, b) => (sevRank[b] || 0) - (sevRank[a] || 0))[0] : null;
    let status;
    if (failed.length && passed.length) status = 'PARTIAL';
    else if (failed.length) status = 'REQUIRED';
    else if (passed.length && (notMeasured.length || missingFields.length)) status = 'PARTIAL_UNVERIFIED';
    else if (passed.length) status = 'SATISFIED';
    else status = 'UNVERIFIED';

    return {
      status, severity, checks, failed, notMeasured, passed, missingFields, applicabilityUnknown: false,
      reason: failed.length
        ? `${failed.length} of ${checks.length} check(s) failed on observation ${t(audit?.runId) || 'current'}.`
        : ((notMeasured.length || missingFields.length)
          ? `No failure observed, but coverage is incomplete: ${notMeasured.length} mapped check(s) are not measured and ${missingFields.length} required observation field(s) are missing.`
          : 'All mapped checks passed on the current observation with the required pack-level evidence present.')
    };
  }

  function factRequests(pack) {
    return arr(pack.factRequirements).map(f => ({
      segmentId: pack.id, label: f.label, requiredFor: f.requiredFor,
      blocking: f.blockIfMissing === true, state: 'UNCONFIRMED',
      note: 'Must be supplied by the business owner or their counsel. The engine never invents this value.'
    }));
  }

  function addEvidence(L, resolved) {
    L.push('Evidence (registry checks):');
    if (!resolved.checks.length) L.push('- none — segment is measured as not applicable');
    for (const c of resolved.checks) {
      const ev = c.evidenceRefs.length ? ` · evidence: ${c.evidenceRefs.slice(0, 3).join(', ')}` : '';
      const urls = c.state === 'FAIL' && c.affectedUrls.length ? ` · affected: ${listMeasured(c.affectedUrls, 5)}` : '';
      const why = (c.state === 'NOT_MEASURED' || c.state === 'UNKNOWN') && c.reason ? ` · ${c.reason}` : '';
      L.push(`- ${c.id} [${c.state}] ${c.title || ''}${ev}${urls}${why}`);
    }
    if (resolved.missingFields?.length) {
      L.push(`- Required observation fields not collected: ${resolved.missingFields.join(', ')}. This prevents a fully verified SATISFIED state.`);
    }
  }

  function addMeasurementGap(L, resolved) {
    const ids = resolved.notMeasured?.map(c => c.id) || [];
    L.push('Measurement / instrumentation required:');
    if (resolved.applicabilityUnknown) L.push('- Collect the evidence required to decide this segment\'s applicability before treating it as in-scope or not-applicable.');
    if (resolved.missingFields?.length) L.push(`- Populate these observation fields on the next scan: ${resolved.missingFields.join(', ')}.`);
    if (ids.length) L.push(`- Re-run or instrument these mapped checks so they return PASS or FAIL instead of NOT_MEASURED/UNKNOWN: ${ids.join(', ')}.`);
    if (!resolved.applicabilityUnknown && !resolved.missingFields?.length && !ids.length) L.push('- Re-run the segment checks with complete observation coverage; current evidence is insufficient to decide the segment.');
  }

  function addAcceptance(L, pack, heading = 'Acceptance criteria (machine-verified on re-crawl unless marked manual):') {
    L.push('');
    L.push(heading);
    pack.acceptance.forEach(a => {
      const manual = acceptanceIsManual(a) ? ' [MANUAL/PROVIDER]' : '';
      L.push(`- ${a.id}${manual}: ${a.statement} → ${a.verify.method} · ${a.verify.field} · expect ${a.verify.expect}`);
    });
  }

  function segmentText(pack, resolved, observation, audit) {
    const L = [];
    const sev = resolved.severity ? resolved.severity.toUpperCase() : 'NONE';
    L.push(`### ${pack.id} — ${pack.name}`);
    L.push(`Layer: ${pack.layer} · State: ${resolved.status} · Highest observed severity: ${sev}`);
    L.push(`Why this is in scope: ${resolved.reason}`);
    L.push('');
    addEvidence(L, resolved);

    /* Critical honesty boundary: UNVERIFIED is instrumentation-only. Do not hand a coding agent a fix
       for a defect the crawler has not established. */
    if (resolved.status === 'UNVERIFIED') {
      L.push('');
      addMeasurementGap(L, resolved);
      L.push('');
      L.push('Implementation boundary:');
      L.push('- Do not change production behavior solely from this segment yet. First make the next scan capable of measuring the missing evidence.');
      addAcceptance(L, pack, 'Future acceptance targets (use only after the segment becomes REQUIRED/PARTIAL):');
    } else {
      L.push('');
      L.push('Definition of done:');
      pack.doneDefinition.forEach((d, i) => L.push(`${i + 1}. ${inject(d, observation, audit)}`));
      L.push('');
      L.push('Implementation frame:');
      pack.steps.forEach((s, i) => L.push(`${i + 1}. ${inject(s, observation, audit)}`));
      if (resolved.status === 'PARTIAL_UNVERIFIED') {
        L.push('');
        addMeasurementGap(L, resolved);
      }
      const facts = factRequests(pack);
      if (facts.length) {
        L.push('');
        L.push('Facts required before this can ship (do not invent, do not paraphrase):');
        facts.forEach(f => L.push(`- ${f.label} — needed for: ${f.requiredFor}${f.blocking ? ' [BLOCKING]' : ''}`));
      }
      addAcceptance(L, pack);
    }

    if (pack.guardrails.length) {
      L.push('');
      L.push('Guardrails:');
      pack.guardrails.forEach(g => L.push(`- ${g}`));
    }
    if (pack.references.length) L.push('', `References: ${pack.references.join(' · ')}`);
    return L.join('\n');
  }

  function compileSegments(observation = {}, audit = {}, opts = {}) {
    const packsModule = opts.packs || globalThis.ScoutSegmentPacksV3500;
    if (!packsModule) throw new Error('ScoutSegmentPacksV3500 is not loaded.');
    const include = new Set(['REQUIRED', 'PARTIAL', 'PARTIAL_UNVERIFIED', 'UNVERIFIED']);
    const implementationStates = new Set(['REQUIRED', 'PARTIAL', 'PARTIAL_UNVERIFIED']);

    const segments = packsModule.packs.map(pack => {
      const resolved = resolveState(pack, observation, audit, packsModule);
      const facts = factRequests(pack);
      const blocked = implementationStates.has(resolved.status) && facts.some(f => f.blocking);
      return {
        id: pack.id, name: pack.name, layer: pack.layer, order: pack.order,
        status: resolved.status, severity: resolved.severity, reason: resolved.reason,
        checkStates: resolved.checks, missingObservationFields: resolved.missingFields || [],
        applicabilityUnknown: resolved.applicabilityUnknown === true,
        factRequests: facts, awaitingOwnerFacts: blocked,
        doneDefinition: pack.doneDefinition.map(d => inject(d, observation, audit)),
        steps: pack.steps.map(s => inject(s, observation, audit)),
        acceptance: pack.acceptance,
        guardrails: pack.guardrails,
        references: pack.references,
        prompt: segmentText(pack, resolved, observation, audit),
        truthClass: resolved.status === 'UNVERIFIED' ? 'NOT_MEASURED' : (resolved.status === 'PARTIAL_UNVERIFIED' ? 'MIXED' : 'CALCULATED')
      };
    });

    const actionable = segments
      .filter(s => include.has(s.status))
      .sort((a, b) => ((sevRank[b.severity] || 0) - (sevRank[a.severity] || 0)) || (a.order - b.order));

    const verificationExpectations = actionable.flatMap(s => s.acceptance.map(a => ({
      findingId: `${s.id}:${a.id}`, segmentId: s.id, method: a.verify.method,
      field: a.verify.field, expect: a.verify.expect,
      manual: acceptanceIsManual(a),
      measurementOnly: s.status === 'UNVERIFIED',
      sourceStatus: s.status
    })));

    const text = [
      'SECTION 8 — SEGMENT IMPLEMENTATION SPECS',
      '',
      `Compiled from observation ${t(observation.finalUrl) || NM} captured ${observation.capturedAt ? new Date(observation.capturedAt).toISOString() : NM}, audit run ${t(audit.runId) || NM}, observation coverage ${observation.coverage?.coverageRatio ?? NM}.`,
      'For REQUIRED/PARTIAL segments, implement in the order given. For PARTIAL_UNVERIFIED, implement only the evidenced scope and close the stated measurement gaps. For UNVERIFIED, instrument first and do not infer a defect.',
      'A segment marked awaiting owner facts must not be shipped with invented content — return the fact request instead.',
      '',
      ...actionable.map(s => s.prompt + '\n'),
      'SEGMENTS NOT IN SCOPE THIS RUN',
      ...segments.filter(s => !include.has(s.status)).map(s => `- ${s.id} ${s.name}: ${s.status} — ${s.reason}`)
    ].join('\n');

    return {
      version: 'rc35-segment-compiler-v1.1',
      compiledAt: Date.now(),
      runId: audit.runId || null,
      segments, actionable: actionable.map(s => s.id),
      summary: {
        total: segments.length,
        required: segments.filter(s => s.status === 'REQUIRED').length,
        partial: segments.filter(s => s.status === 'PARTIAL' || s.status === 'PARTIAL_UNVERIFIED').length,
        partialVerified: segments.filter(s => s.status === 'PARTIAL').length,
        partialUnverified: segments.filter(s => s.status === 'PARTIAL_UNVERIFIED').length,
        unverified: segments.filter(s => s.status === 'UNVERIFIED').length,
        satisfied: segments.filter(s => s.status === 'SATISFIED').length,
        notApplicable: segments.filter(s => s.status === 'NOT_APPLICABLE').length,
        awaitingOwnerFacts: segments.filter(s => s.awaitingOwnerFacts).length
      },
      factRequests: segments.filter(s => implementationStates.has(s.status)).flatMap(s => s.factRequests),
      verificationExpectations,
      text,
      truthClass: 'HYPOTHESIS'
    };
  }

  globalThis.ScoutSegmentCompilerV3500 = Object.freeze({
    compileSegments, resolveState, inject,
    variables: Object.freeze(Object.keys(VARS))
  });
})();

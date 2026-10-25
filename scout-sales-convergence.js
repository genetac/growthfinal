/* Sales Convergence — preparation-only commercial layer.
   Converts evidence-backed dossier/service-demand state into a human call brief
   and deterministic next-action guidance. It never sends, calls or mutates an
   external system. Suppression is fail-closed and survives re-import. */
(() => {
  'use strict';
  const VERSION = 'sales-convergence-v1';
  const t = (v) => String(v ?? '').trim();
  const arr = (v) => Array.isArray(v) ? v : [];
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const finite = (v) => Number.isFinite(Number(v)) ? Number(v) : null;

  function activeSuppression(rows = [], input = {}) {
    const workspaceId = t(input.workspaceId), businessId = t(input.businessId), contactId = t(input.contactId), channel = t(input.channel).toLowerCase();
    return arr(rows).find((row) => {
      if (row?.active === false || Number(row?.active) === 0) return false;
      if (workspaceId && t(row.workspaceId) !== workspaceId) return false;
      if (row.businessId && businessId && t(row.businessId) !== businessId) return false;
      if (row.contactId && contactId && t(row.contactId) !== contactId) return false;
      const rc = t(row.channel).toLowerCase();
      if (rc && rc !== 'all' && channel && rc !== channel) return false;
      return true;
    }) || null;
  }

  function mergeSuppression(existing, imported = {}) {
    if (!existing) return { ...imported, active: imported.active !== false };
    /* Re-import is never allowed to erase an existing opt-out. Only an explicit
       operator/compliance revocation path may deactivate it. */
    if (existing.active !== false && Number(existing.active) !== 0) {
      return {
        ...imported,
        ...existing,
        active: true,
        optOutAt: existing.optOutAt || imported.optOutAt || null,
        reason: existing.reason || imported.reason || 'existing-suppression-preserved',
        boundary: 'Existing suppression preserved; re-import cannot reactivate outreach.'
      };
    }
    return { ...existing, ...imported };
  }

  function serviceRows(dossier = {}) {
    const direct = arr(dossier.serviceDemand?.services);
    const graph = arr(dossier.opportunityGraph);
    const rows = direct.length ? direct : graph;
    return rows.map((row) => ({
      key: t(row.key || row.id),
      label: t(row.label || row.name || row.key || row.id),
      needScore: finite(row.needScore ?? row.opportunity),
      confidence: finite(row.confidence),
      evidenceCoverage: finite(row.evidenceCoveragePercent ?? row.evidenceCoverage),
      sellability: finite(row.sellabilityScore ?? row.sellability),
      reasons: arr(row.reasons).map(t).filter(Boolean),
      missingEvidence: arr(row.missingEvidence).map(t).filter(Boolean),
      pitch: t(row.suggestedPitchAngle || row.pitchAngle || row.recommendedAction)
    })).filter((row) => row.key || row.label);
  }

  function compileManualCallBrief(input = {}) {
    const business = obj(input.business);
    const dossier = obj(input.dossier);
    const suppression = input.suppression || null;
    if (suppression) {
      return {
        version: VERSION,
        status: 'SUPPRESSED',
        businessId: t(input.businessId || business.id || dossier.businessId),
        suppression,
        boundary: 'Do not contact. Existing suppression/opt-out takes precedence over lead score or AI recommendation.'
      };
    }
    const rows = serviceRows(dossier)
      .filter((row) => row.needScore !== null)
      .sort((a, b) => Number(b.sellability ?? 0) - Number(a.sellability ?? 0) || Number(b.needScore ?? 0) - Number(a.needScore ?? 0));
    const top = rows.slice(0, 3);
    const name = t(business.name || dossier.businessName || dossier.identity?.name || input.businessId || 'Business');
    const evidenceRows = arr(dossier.evidence).slice(0, 12).map((row) => ({ label: t(row.label), value: t(row.value), state: t(row.evidenceState), capturedAt: row.capturedAt || null })).filter((x) => x.label || x.value);
    const observedProblems = top.map((row) => ({
      service: row.label,
      needScore: row.needScore,
      confidence: row.confidence,
      evidenceCoverage: row.evidenceCoverage,
      reasons: row.reasons,
      missingEvidence: row.missingEvidence,
      pitchAngle: row.pitch
    }));
    const allowedClaims = [
      ...top.flatMap((row) => row.reasons),
      ...evidenceRows.slice(0, 6).map((row) => `${row.label}: ${row.value}`)
    ].filter(Boolean).slice(0, 12);
    const forbiddenClaims = [
      'Do not claim guaranteed rankings, revenue, traffic, leads or review growth.',
      'Do not invent a competitor, keyword rank, backlink, review count or analytics metric.',
      'Do not imply the business agreed to work, pricing or implementation.',
      'Do not present NOT_MEASURED or missing evidence as a confirmed defect.'
    ];
    const opening = top[0]
      ? `I reviewed ${name}'s public digital presence. I found a few specific areas worth showing you, especially around ${top.slice(0, 2).map((x) => x.label.toLowerCase()).join(' and ')}.`
      : `I reviewed ${name}'s public digital presence and prepared an evidence-backed summary. I would first verify the remaining gaps before recommending work.`;
    return {
      version: VERSION,
      status: top.length ? 'READY' : 'RESEARCH_REQUIRED',
      businessId: t(input.businessId || business.id || dossier.businessId),
      businessName: name,
      researchReady: dossier.researchReady !== false && top.length > 0,
      opening,
      strongestProblems: observedProblems,
      evidence: evidenceRows,
      recommendedOffer: top[0]?.pitch || (top[0] ? `Review the ${top[0].label.toLowerCase()} findings together and prepare a scoped fix.` : 'Complete research before proposing a service.'),
      likelyObjections: [
        { objection: 'We already have someone handling this.', responseBoundary: 'Acknowledge it; offer the evidence summary without attacking the current provider.' },
        { objection: 'How do you know this will help?', responseBoundary: 'Explain the observed gap and measurement plan; do not promise the outcome.' },
        { objection: 'Send me information.', responseBoundary: 'Offer the evidence-backed dossier/proposal; respect channel suppression and approval rules.' }
      ],
      allowedClaims,
      forbiddenClaims,
      nextAction: top.length ? 'Human reviews the brief, verifies contact/suppression state, then decides whether to call or prepare outreach.' : 'Complete canonical research.',
      boundary: 'Preparation only. This brief does not authorize contact, external send, proposal acceptance or GrowthAction execution.'
    };
  }

  function nextSalesAction(input = {}) {
    const suppression = input.suppression || activeSuppression(input.suppressions, input);
    if (suppression) return { status: 'SUPPRESSED', action: 'NONE', reason: 'active suppression/opt-out exists', suppression };
    const stage = t(input.stage || 'new').toLowerCase();
    if (input.researchReady === false) return { status: 'READY', action: 'COMPLETE_RESEARCH', reason: 'research is not sufficient for sales claims' };
    if (!t(input.contactEmail) && !t(input.contactPhone)) return { status: 'READY', action: 'VERIFY_CONTACT', reason: 'no verified contact route is available' };
    if (stage === 'new' || stage === 'researched') return { status: 'READY', action: 'PREPARE_CALL_OR_OUTREACH', reason: 'research is ready and a contact route exists' };
    if (stage === 'contacted') return { status: 'READY', action: 'FOLLOW_UP_WHEN_DUE', reason: 'prospect has already been contacted; use cadence and suppression rules' };
    if (stage === 'interested') return { status: 'READY', action: 'PREPARE_PROPOSAL', reason: 'commercial interest recorded; proposal is not execution authorization' };
    if (stage === 'proposal') return { status: 'READY', action: 'AWAIT_PROPOSAL_RESPONSE', reason: 'do not create duplicate outreach while proposal is active' };
    if (stage === 'client') return { status: 'READY', action: 'MANAGED_CLIENT_FLOW', reason: 'managed client should leave prospect-acquisition flow' };
    return { status: 'READY', action: 'REVIEW', reason: `unmapped stage ${stage}` };
  }

  globalThis.ScoutSalesConvergenceV4140 = Object.freeze({ version: VERSION, activeSuppression, mergeSuppression, compileManualCallBrief, nextSalesAction });
})();

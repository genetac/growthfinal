/* RC38 — Evidence / Claim Graph and the evidence-backed Business Digital Twin.
   The truth/provenance layer of Growth OS (blueprint §20–§25).

   Critical invariant (§20):  AI OUTPUT != FACT.
   AI may generate candidate claims, hypotheses, interpretations, priorities and
   strategies — but canonical truth only flows:
       observation -> evidence -> support/conflict -> validated claim -> Digital Twin

   Enforced here:
   - §21 freshness computed from observedAt, never guessed;
   - §22 claim states with support/conflict recomputation on every link;
   - §23 truthfulness invariants (NO_RESULT != FALSE, UNKNOWN != ZERO, ...);
   - §24 only validated, fresh, conflict-free claims may update the Digital Twin;
     every twin field carries value/confidence/evidenceIds/updatedAt/sourceMix/
     conflictState; unsupported (INFERRED) claims are rejected with a reason;
   - §53 source reliability, extraction confidence and claim confidence remain
     three separate numbers. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();
  const arr = v => Array.isArray(v) ? v : [];
  const iso = now => new Date(now()).toISOString();
  const DAY = 86400000;

  const EVIDENCE_STATUS = Object.freeze(['OBSERVED', 'CORROBORATED', 'CONFLICTED', 'REJECTED', 'UNVERIFIED']);
  const EVIDENCE_FRESHNESS = Object.freeze(['CURRENT', 'AGING', 'STALE', 'UNKNOWN']);
  const CLAIM_STATES = Object.freeze(['OBSERVED', 'CORROBORATED', 'INFERRED', 'CONFLICTED', 'STALE', 'REJECTED']);
  const RELATIONS = Object.freeze(['SUPPORTS', 'CONTRADICTS', 'CONTEXT']);

  /* §23 — the release-blocking truthfulness invariants. Every one of these is
     enforced by a boundary in this module or by a test that can fail. */
  const TRUTH_INVARIANTS = Object.freeze({
    NO_RESULT_NOT_FALSE: 'A missing result is never recorded as false — claim/evidence values stay null.',
    SOURCE_FAILURE_NOT_ABSENCE: 'A source failure is an error, not evidence that something does not exist.',
    SEARCH_SNIPPET_NOT_VERIFIED_CLAIM: 'A search snippet is a SNIPPET-read observation, never deep-read evidence.',
    AI_INFERENCE_NOT_OBSERVATION: 'AI output enters as an INFERRED claim and cannot promote without observation support.',
    NOT_MEASURED_NOT_PASS: 'Unmeasured acceptance criteria never verify as PASS.',
    UNKNOWN_NOT_ZERO: 'Unknown numeric values stay null, never zero.',
    MISSING_BOOLEAN_NOT_FALSE: 'A missing boolean stays null, never false.',
    PARTIAL_COVERAGE_NOT_COMPLETE: 'Coverage below 1 is reported as partial, never as complete.',
    DEGRADED_SOURCE_NOT_HEALTHY_SOURCE: 'Fallback observations carry degradedProvenance into evidence and twin confidence.'
  });

  /* Freshness thresholds (age of observedAt at ingest time). */
  const FRESHNESS_WINDOWS = Object.freeze({ currentDays: 7, agingDays: 30 });

  function freshnessOf(observedAtIso, nowMs) {
    if (!observedAtIso) return 'UNKNOWN';
    const at = Date.parse(observedAtIso);
    if (!isFinite(at)) return 'UNKNOWN';
    const ageDays = (nowMs - at) / DAY;
    if (ageDays <= FRESHNESS_WINDOWS.currentDays) return 'CURRENT';
    if (ageDays <= FRESHNESS_WINDOWS.agingDays) return 'AGING';
    return 'STALE';
  }

  function twinFieldKey(subject, predicate) { return `${subject}|${predicate}`; }

  function createEvidenceGraph(deps = {}) {
    const { store, ledger, now = () => Date.now(), idFactory } = deps || {};
    if (!store) throw new Error('createEvidenceGraph: store is required');
    if (!ledger) throw new Error('createEvidenceGraph: ledger is required');
    let nextId = idFactory || ((p) => p + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7));
    const stamp = () => iso(now);

    const need = (entity, type, id) => {
      const e = store.get(type, id);
      if (!e) throw new Error(`${entity} not found: ${id}`);
      return e;
    };

    /* ---------- §21: observation -> evidence (idempotent) ---------- */

    function ingestObservation(observation, input = {}) {
      if (!observation || !observation.id) throw new Error('ingestObservation: a stored source observation is required');
      const full = store.get('sourceObservations', observation.id) || observation;
      if (!full.workspaceId) throw new Error('ingestObservation: observation carries no workspaceId — evidence is tenant scoped');
      const existing = store.list('evidence', e => e.observationId === full.id);
      if (existing.length) return { evidence: existing[0], duplicate: true };

      const freshness = freshnessOf(full.observedAt, now());
      const evidence = {
        id: nextId('evd'),
        workspaceId: full.workspaceId,
        businessId: full.businessId || null,
        observationId: full.id,
        type: t(input.type) || t(full.sourceType) || 'source',
        observedAt: full.observedAt || null,
        validAt: t(input.validAt) || null,
        freshness,
        status: 'OBSERVED',
        sourceReliability: typeof full.sourceReliability === 'number' ? full.sourceReliability : 0.5,
        extractionConfidence: typeof full.extractionConfidence === 'number' ? full.extractionConfidence : 0.5,
        readDepth: full.readDepth || 'READ',
        degradedProvenance: !!full.degradedProvenance,
        rawHash: full.rawHash || null
      };
      store.put('evidence', evidence);
      ledger.append({
        type: 'evidence_created', entityType: 'evidence', entityId: evidence.id, businessId: evidence.businessId,
        evidenceRefs: [full.id],
        reason: `Evidence ingested from ${full.sourceAdapterId}: ${evidence.subject || ''} (freshness ${freshness}${evidence.degradedProvenance ? ', degraded provenance' : ''})`.replace(':  (', ' ('),
        payload: { observationId: full.id, freshness, degradedProvenance: evidence.degradedProvenance, readDepth: evidence.readDepth }
      });
      return { evidence: store.get('evidence', evidence.id), duplicate: false };
    }

    /* ---------- §22: claims ---------- */

    function addClaim(input) {
      const workspaceId = t(input?.workspaceId);
      const businessId = t(input?.businessId);
      const subject = t(input?.subject);
      const predicate = t(input?.predicate);
      if (!workspaceId) throw new Error('addClaim: workspaceId is required');
      if (!businessId) throw new Error('addClaim: businessId is required');
      if (!subject || !predicate) throw new Error('addClaim: subject and predicate are required');
      /* Truth invariants: unknown values stay null — never coerced to false/0/''. */
      const value = input?.value === undefined ? null : input.value;
      const origin = input?.origin === 'INFERRED' ? 'INFERRED' : 'OBSERVED';
      const id = nextId('clm');
      const claim = {
        id, workspaceId, businessId, subject, predicate, value,
        state: origin === 'INFERRED' ? 'INFERRED' : 'OBSERVED',
        origin,
        confidence: typeof input?.confidence === 'number' ? Math.min(1, Math.max(0, input.confidence)) : (origin === 'INFERRED' ? 0.5 : null),
        relationIds: [], createdAt: stamp(), updatedAt: stamp(),
        promotedAt: null, promotionRejected: null
      };
      store.put('claims', claim);
      ledger.append({
        type: 'claim_created', entityType: 'claim', entityId: id, businessId,
        actor: input?.actor, model: input?.model || null, confidence: claim.confidence,
        reason: t(input?.reason) || `Claim created (${origin}): ${subject} ${predicate}.`,
        payload: { origin, subject, predicate }
      });
      return store.get('claims', id);
    }

    /* Support/conflict recomputation — the heart of §22. */
    function recomputeClaim(claim) {
      const relations = claim.relationIds.map(id => store.get('claimRelations', id)).filter(Boolean);
      const evidenceOf = (rid) => store.get('evidence', rid.evidenceId);
      const supports = relations.filter(r => r.relation === 'SUPPORTS');
      const contradicts = relations.filter(r => r.relation === 'CONTRADICTS');
      const supportEvidence = supports.map(evidenceOf).filter(Boolean);

      let state;
      if (contradicts.length > 0) state = 'CONFLICTED';
      else if (supportEvidence.length === 0) state = claim.origin === 'INFERRED' ? 'INFERRED' : 'OBSERVED';
      else if (supportEvidence.every(e => e.freshness === 'STALE')) state = 'STALE';
      else {
        const distinctSources = new Set(supportEvidence.map(e => e.observationId ? (store.get('sourceObservations', e.observationId)?.sourceAdapterId || e.observationId) : e.id));
        state = supportEvidence.length >= 2 && distinctSources.size >= 2 ? 'CORROBORATED' : 'OBSERVED';
      }
      /* Claim confidence stays a THIRD number: combine extraction confidence and
         source reliability of the supporting evidence; INFERRED claims keep their
         model confidence until observations support them. */
      let confidence = claim.origin === 'INFERRED' ? (claim.confidence ?? 0.5) : null;
      if (supportEvidence.length) {
        const weights = supportEvidence.map(e => {
          const base = (e.extractionConfidence ?? 0.5) * (e.sourceReliability ?? 0.5);
          return e.degradedProvenance ? base * 0.75 : base; /* degraded sources count less, never equally (§23) */
        });
        const avg = weights.reduce((a, b) => a + b, 0) / weights.length;
        const corroborationBoost = state === 'CORROBORATED' ? 1.15 : 1;
        confidence = Math.min(0.99, Math.round(avg * corroborationBoost * 1000) / 1000);
      }
      const prevState = claim.state;
      claim.state = state;
      claim.confidence = confidence;
      claim.updatedAt = stamp();
      store.put('claims', claim);
      if (prevState !== state) {
        ledger.append({
          type: 'claim_state_changed', entityType: 'claim', entityId: claim.id, businessId: claim.businessId,
          evidenceRefs: supportEvidence.map(e => e.id),
          reason: `Claim ${subjectLabel(claim)} moved ${prevState} -> ${state} (${supports.length} support(s), ${contradicts.length} conflict(s)).`,
          payload: { from: prevState, to: state, supports: supports.length, contradicts: contradicts.length }
        });
      }
      return claim;
    }

    const subjectLabel = (claim) => `${claim.subject} ${claim.predicate}`;

    /* link(claimId, evidenceId, relation) — tenant-checked, recomputes state. */
    function link(input) {
      const claim = need('Claim', 'claims', t(input?.claimId));
      const evidence = need('Evidence', 'evidence', t(input?.evidenceId));
      const relation = input?.relation;
      if (!RELATIONS.includes(relation)) throw new Error(`link: relation must be one of ${RELATIONS.join('|')}`);
      if (claim.workspaceId !== evidence.workspaceId) {
        throw new Error(`link: TENANT_VIOLATION — claim ${claim.id} and evidence ${evidence.id} belong to different workspaces`);
      }
      if (claim.businessId && evidence.businessId && claim.businessId !== evidence.businessId) {
        throw new Error(`link: claim ${claim.id} and evidence ${evidence.id} describe different businesses`);
      }
      const existing = claim.relationIds
        .map(id => store.get('claimRelations', id))
        .find(r => r && r.evidenceId === evidence.id && r.relation === relation);
      if (existing) return { relation: existing, duplicate: true };

      const rel = {
        id: nextId('clr'), claimId: claim.id, evidenceId: evidence.id, relation,
        createdAt: stamp()
      };
      store.put('claimRelations', rel);
      claim.relationIds.push(rel.id);
      store.put('claims', claim);
      const fresh = recomputeClaim(store.get('claims', claim.id));
      ledger.append({
        type: 'claim_evidence_linked', entityType: 'claim', entityId: claim.id, businessId: claim.businessId,
        evidenceRefs: [evidence.id],
        reason: `Evidence ${evidence.id} ${relation} claim ${subjectLabel(claim)}; claim state now ${fresh.state}.`,
        payload: { relation, claimState: fresh.state }
      });
      return { relation: rel, duplicate: false, claim: fresh };
    }

    /* ---------- §24: Digital Twin promotion ---------- */

    function promoteToTwin(input) {
      const claim = need('Claim', 'claims', t(input?.claimId));
      const actor = input?.actor;
      const relations = claim.relationIds.map(id => store.get('claimRelations', id)).filter(Boolean);
      const supports = relations.filter(r => r.relation === 'SUPPORTS').map(r => store.get('evidence', r.evidenceId)).filter(Boolean);
      const contradicts = relations.filter(r => r.relation === 'CONTRADICTS');

      ledger.append({
        type: 'twin_promotion_requested', entityType: 'claim', entityId: claim.id, businessId: claim.businessId,
        actor, evidenceRefs: supports.map(e => e.id),
        reason: `Promotion requested for ${subjectLabel(claim)}.`, payload: { state: claim.state }
      });

      const reject = (why) => {
        claim.promotionRejected = { at: stamp(), reason: why };
        store.put('claims', claim);
        ledger.append({
          type: 'twin_promotion_rejected', entityType: 'claim', entityId: claim.id, businessId: claim.businessId,
          actor, evidenceRefs: supports.map(e => e.id),
          reason: `Rejected: ${why}`, payload: { why }
        });
        return { status: 'REJECTED', reason: why, claimId: claim.id };
      };

      if (claim.origin === 'INFERRED' && supports.length === 0) {
        return reject('unsupported inference cannot enter the Digital Twin (§20: AI output != fact)');
      }
      /* Conflict is the loudest diagnosis: report it before generic no-support. */
      if (contradicts.length > 0 || claim.state === 'CONFLICTED') return reject('conflicting evidence must be resolved first');
      if (supports.length === 0) return reject('no supporting evidence');
      if (!['OBSERVED', 'CORROBORATED', 'STALE'].includes(claim.state)) return reject(`claim state ${claim.state} is not promotable`);
      if (claim.state === 'STALE' || supports.every(e => e.freshness === 'STALE')) return reject('supporting evidence is stale');
      if (supports.some(e => e.freshness === 'UNKNOWN')) return reject('supporting evidence has unknown freshness');

      /* Promote: upsert the twin field with full provenance (§24). */
      const twin = store.get('digitalTwins', claim.businessId) || {
        id: claim.businessId, workspaceId: claim.workspaceId, businessId: claim.businessId,
        fields: {}, updatedAt: null
      };
      const sourceMix = [...new Set(supports.map(e => e.type))];
      twin.fields[twinFieldKey(claim.subject, claim.predicate)] = {
        subject: claim.subject, predicate: claim.predicate, value: claim.value,
        confidence: claim.confidence,
        evidenceIds: supports.map(e => e.id),
        updatedAt: stamp(),
        sourceMix,
        conflictState: contradicts.length ? 'CONFLICTED' : 'NONE'
      };
      twin.updatedAt = stamp();
      store.put('digitalTwins', twin);
      claim.promotedAt = stamp();
      claim.promotionRejected = null;
      store.put('claims', claim);
      ledger.append({
        type: 'twin_field_promoted', entityType: 'digital_twin', entityId: claim.businessId, businessId: claim.businessId,
        actor, evidenceRefs: supports.map(e => e.id), confidence: claim.confidence,
        reason: `Digital Twin field ${claim.subject}.${claim.predicate} = ${JSON.stringify(claim.value)} from ${supports.length} evidence (confidence ${claim.confidence ?? 'NOT_MEASURED'}, sources: ${sourceMix.join('+')}).`,
        payload: { subject: claim.subject, predicate: claim.predicate, value: claim.value, confidence: claim.confidence, sourceMix }
      });
      return { status: 'PROMOTED', claimId: claim.id, field: twinFieldKey(claim.subject, claim.predicate) };
    }

    /* ---------- queries ---------- */

    function getTwin(businessId, { workspaceId } = {}) {
      const twin = store.get('digitalTwins', businessId);
      if (!twin) return { businessId, fields: {}, fieldCount: 0, updatedAt: null };
      if (workspaceId && twin.workspaceId !== workspaceId) {
        throw new Error(`getTwin: TENANT_VIOLATION — twin belongs to workspace ${twin.workspaceId}`);
      }
      return { businessId, fields: twin.fields, fieldCount: Object.keys(twin.fields).length, updatedAt: twin.updatedAt };
    }

    function queryEvidence(filter = {}) {
      let out = store.list('evidence', e =>
        (!filter.workspaceId || e.workspaceId === filter.workspaceId) &&
        (!filter.businessId || e.businessId === filter.businessId) &&
        (!filter.freshness || e.freshness === filter.freshness) &&
        (!filter.minConfidence || (e.extractionConfidence ?? 0) >= filter.minConfidence));
      if (filter.subject || filter.predicate) {
        const obsIds = new Set(out.map(e => e.observationId));
        out = out.filter(e => {
          const o = store.get('sourceObservations', e.observationId);
          if (!o) return true;
          return (!filter.subject || o.subject === filter.subject) && (!filter.predicate || o.predicate === filter.predicate);
        });
      }
      return out.sort((a, b) => (a.id < b.id ? -1 : 1));
    }

    function getClaimSupport(claimId) {
      const claim = need('Claim', 'claims', claimId);
      const relations = claim.relationIds.map(id => store.get('claimRelations', id)).filter(Boolean);
      const byRel = (kind) => relations.filter(r => r.relation === kind).map(r => store.get('evidence', r.evidenceId)).filter(Boolean);
      return {
        claim,
        supports: byRel('SUPPORTS'),
        contradicts: byRel('CONTRADICTS'),
        context: byRel('CONTEXT'),
        state: claim.state,
        confidence: claim.confidence
      };
    }

    return Object.freeze({
      kind: 'scout-evidence-graph',
      version: 'rc38-evidence-graph-v1',
      EVIDENCE_STATUS, EVIDENCE_FRESHNESS, CLAIM_STATES, RELATIONS, TRUTH_INVARIANTS, FRESHNESS_WINDOWS,
      ingestObservation, addClaim, link, recomputeClaim, promoteToTwin, getTwin, queryEvidence, getClaimSupport
    });
  }

  globalThis.ScoutEvidenceGraphV3800 = Object.freeze({
    version: 'rc38-evidence-graph-v1',
    EVIDENCE_STATUS, EVIDENCE_FRESHNESS, CLAIM_STATES, RELATIONS, TRUTH_INVARIANTS, FRESHNESS_WINDOWS,
    freshnessOf, twinFieldKey,
    createEvidenceGraph
  });
})();

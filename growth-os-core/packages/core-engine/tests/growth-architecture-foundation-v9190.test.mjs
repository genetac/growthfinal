import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateEvidenceConfidence,
  createEvidenceClaim,
  buildBusinessDigitalTwin,
  calculateGrowthOpportunity,
  createGrowthOpportunity,
  createGrowthAction,
  createVerificationContract,
  normalizeLead,
} from '../runtime.mjs';

const context = {
  now: () => '2026-08-14T09:30:00.000Z',
  idFactory: (() => { let n = 0; return prefix => `${prefix}_${++n}`; })(),
};

test('evidence confidence uses weighted geometric confidence rather than a flat average', () => {
  const score = calculateEvidenceConfidence({ sourceTrust: .98, recency: .95, entityMatch: 1, agreement: .9, coverage: .8 });
  assert.ok(score > 89 && score < 100);
  assert.equal(calculateEvidenceConfidence({ sourceTrust: .98, recency: .95, entityMatch: 0, agreement: .9, coverage: .8 }), 0);
});

test('claims explicitly retain provenance and never disguise AI inference as observed evidence', () => {
  const maps = createEvidenceClaim({ businessId: 'b1', field: 'identity.phone', value: '+37060000000', provenance: 'direct-observation', provider: 'google-maps' }, context);
  const ai = createEvidenceClaim({ businessId: 'b1', field: 'analysis.intent', value: 'restaurant booking intent', provenance: 'ai-inference', provider: 'deepseek' }, context);
  assert.equal(maps.provenance, 'direct-observation');
  assert.equal(ai.provenance, 'ai-inference');
  assert.ok(maps.confidence > ai.confidence);
  assert.equal(ai.qualityState, 'suggested');
});

test('business digital twin preserves canonical identity from lead and evidence claims', () => {
  const lead = normalizeLead({ id: 'b1', name: 'Alma Chaab', address: 'Kėdainiai', phone: '+37061111111', website: 'https://almachaab.lt' }, context);
  const claims = [
    createEvidenceClaim({ businessId: 'b1', field: 'identity.legalName', value: 'UAB Chaab', provenance: 'direct-observation', provider: 'rekvizitai.lt' }, context),
    createEvidenceClaim({ businessId: 'b1', field: 'identity.companyCode', value: '123456789', provenance: 'direct-observation', provider: 'rekvizitai.lt' }, context),
  ];
  const twin = buildBusinessDigitalTwin(lead, claims, context);
  assert.equal(twin.identity.name, 'Alma Chaab');
  assert.equal(twin.identity.legalName, 'UAB Chaab');
  assert.equal(twin.identity.companyCode, '123456789');
  assert.equal(twin.identity.domain, 'https://almachaab.lt');
  assert.ok(twin.identity.phones.includes('+37061111111'));
});

test('canonical opportunity follows revenue/conversion/demand/competition/urgency/confidence formula and execution modifier', () => {
  const score = calculateGrowthOpportunity({ revenuePotential: 1, conversionImpact: .8, demandGap: .7, competitiveGap: .6, urgency: .5, evidenceConfidence: .9, ease: .8, risk: .2 });
  assert.equal(score.opportunityScore, 79.5);
  assert.ok(score.executionModifier > 0 && score.executionModifier <= 1);
  assert.ok(score.priorityScore > 60 && score.priorityScore <= 100);
});

test('opportunity, action and verification create an auditable chain with idempotency', () => {
  const opportunity = createGrowthOpportunity({ businessId: 'b1', title: 'Build local intent page', objective: 'increase-qualified-local-calls', revenuePotential: .8, conversionImpact: .7, demandGap: .8, competitiveGap: .6, urgency: .5, evidenceConfidence: .9, ease: .7, risk: .15 }, context);
  const action = createGrowthAction({ businessId: 'b1', opportunityId: opportunity.id, objective: opportunity.objective, actionType: 'website.page.create', target: '/libanietiskas-maistas-kedainiuose', evidenceClaimIds: ['claim_1'], confidence: 90, risk: .15, effort: .5, reversible: true, executionConnector: 'wordpress' }, context);
  const verification = createVerificationContract({ businessId: 'b1', actionId: action.id, precondition: { httpStatus: 404 }, postcondition: { httpStatus: 200, indexable: true }, measurement: { metric: 'gsc.impressions' } }, context);
  assert.equal(opportunity.type, 'Opportunity');
  assert.equal(action.type, 'GrowthAction');
  assert.match(action.idempotencyKey, /^b1:website\.page\.create:/);
  assert.equal(verification.actionId, action.id);
  assert.deepEqual(verification.precondition, { httpStatus: 404 });
});

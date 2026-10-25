import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeLead, calculateOpportunityScore, calculatePriority, stableStringify } from '../runtime.mjs';

const context = {
  now: () => '2026-07-22T00:00:00.000Z',
  idFactory: (() => { let n = 0; return prefix => `${prefix}_${++n}`; })(),
  sha256: async value => `sha_${value.length}`,
};

test('no-website opportunity formula follows specification', () => {
  const result = calculateOpportunityScore({ website: '' }, { gbpScore: 0, reviewCount: 0 });
  assert.equal(result.score, 97);
  assert.equal(result.tier, 'hot');
  assert.equal(result.formulaVersion, 'SPEC-6.6-v1');
});

test('priority uses impact, severity weight, and hours', () => {
  const result = calculatePriority(75, 'high', 1.5);
  assert.equal(result.score, 150);
  assert.equal(result.priority, 'very-high');
});

test('analysis produces locked evidence, findings, tasks, dossier, and content plan', async () => {
  const result = await analyzeLead({ id: 'lead_1', name: 'Example', category: 'Restaurant', city: 'Vilnius', website: '' }, {}, context);
  assert.equal(result.lead.type, 'Lead');
  assert.equal(result.evidenceBundle.status, 'locked');
  assert.ok(result.findings.length >= 1);
  assert.ok(result.tasks.length >= 1);
  assert.equal(result.dossier.type, 'UnifiedDossier');
  assert.equal(result.dossier.scores.opportunity.evidenceState, 'calculated');
  assert.ok(result.contentPlan.suggestions.length >= 1);
});

test('stable stringify sorts object keys', () => {
  assert.equal(stableStringify({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}');
});

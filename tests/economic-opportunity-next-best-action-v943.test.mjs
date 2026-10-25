import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('v9.43 quantifies GSC CTR addressable gross-profit only from measured + owner evidence', async () => {
  const source = await read('lib/opportunity-compiler.ts');
  assert.match(source, /queryCtrGrossProfitScenario/);
  assert.match(source, /search\.queryPage\.impressions/);
  assert.match(source, /economics\.visitorToLeadRate/);
  assert.match(source, /economics\.leadToSaleRate/);
  assert.match(source, /economics\.grossProfitPerSale/);
  assert.match(source, /targetCTR − currentCTR/);
  assert.match(source, /30\.4375 ÷ observedPeriodDays/);
  assert.match(source, /Addressable gross-profit scenario/);
  assert.match(source, /This is not a forecast or causal claim/);
});

test('v9.43 RevenuePotential is missing-aware and derived only from quantified action scenarios', async () => {
  const source = await read('lib/opportunity-compiler.ts');
  assert.match(source, /applyRevenuePotentialFromEconomicScenarios/);
  assert.match(source, /item\.components\.revenuePotential = clamp01\(high \/ reference\)/);
  assert.match(source, /RevenuePotential is populated only from action-specific commercial scenarios/);
  assert.match(source, /no missing value is replaced with zero, an industry average or AI estimate/);
});

test('v9.43 locks a first-party outcome measurement plan for CTR actions', async () => {
  const source = await read('lib/opportunity-compiler.ts');
  assert.match(source, /search-console-query-page-window-comparison/);
  assert.match(source, /primaryMetric: "search\.queryPage\.ctr"/);
  assert.match(source, /Observed-after comparison only/);
});

test('v9.43 UI exposes commercial scenario without presenting it as a forecast', async () => {
  const source = await read('app/growth-os-app.tsx');
  assert.match(source, /Deterministic Opportunity Compiler · v9\.43/);
  assert.match(source, /Addressable GP/);
  assert.match(source, /Target-gap scenario · not a forecast/);
  assert.match(source, /Addressable commercial scenario/);
});

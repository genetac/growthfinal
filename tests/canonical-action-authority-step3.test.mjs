import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('Blueprint explicitly separates canonical GrowthActions from proposals', () => {
  const types = read('lib/types.ts');
  const blueprint = read('lib/unified-growth-blueprint.ts');
  assert.match(types, /actionAuthority: "canonical-growth-action" \| "proposal"/);
  assert.match(types, /proposalActions: GrowthBlueprintAction\[\]/);
  assert.match(blueprint, /operationalActions = canonicalMode \? actions\.filter\(\(item\) => item\.actionAuthority === "canonical-growth-action"\) : actions/);
  assert.match(blueprint, /action\.actionAuthority === "canonical-growth-action" && existing\.actionAuthority !== "canonical-growth-action"/);
  assert.match(blueprint, /action\.isCanonicalNextBest \? 1000/);
});

test('mobile operator loads only latest Strategy Compiler GrowthActions as authority', () => {
  const loader = read('lib/canonical-action-authority.ts');
  const mobile = read('lib/mobile-operator.ts');
  assert.match(loader, /strategyCompilerRuns\.updatedAt/);
  assert.match(loader, /eq\(growthActions\.compilerRunId, run\.id\)/);
  assert.match(loader, /nextBestActionId: run\.nextBestActionId/);
  assert.match(mobile, /loadCanonicalActionAuthority/);
  assert.match(mobile, /canonicalActions: canonicalActionAuthority\.actions/);
});

test('manual ledger cannot mutate proposal-only rows in canonical mode', () => {
  const control = read('lib/manual-blueprint-control.ts');
  const route = read('app/api/mobile-operator/blueprint-action/route.ts');
  const asset = read('app/api/mobile-operator/blueprint-asset/route.ts');
  const setup = read('lib/guided-growth-setup.ts');
  assert.match(control, /operationalActions = canonicalMode[\s\S]*canonical-growth-action/);
  assert.match(setup, /blueprint\.actionAuthority\?\.mode === "canonical"[\s\S]*canonical-growth-action/);
  assert.match(route, /This row is an analysis proposal, not a canonical GrowthAction/);
  assert.match(asset, /This is an analysis proposal, not the current canonical GrowthAction/);
});

test('manual observation state is bound to canonical GrowthAction identity', () => {
  const route = read('app/api/mobile-operator/blueprint-action/route.ts');
  const control = read('lib/manual-blueprint-control.ts');
  assert.match(route, /growth-action\.result\.\$\{action\.canonicalGrowthActionId\}/);
  assert.match(route, /canonicalGrowthActionId: action\.canonicalGrowthActionId/);
  assert.match(route, /compilerRunId: action\.compilerRunId/);
  assert.match(control, /CANONICAL_ACTION_ACTIVITY/);
  assert.match(control, /growth-action\.result\./);
});

test('Zero-Budget and AI priorities are explicitly proposal-only', () => {
  const zb = read('lib/zero-budget-growth.ts');
  const ai = read('lib/zero-budget-growth-ai.ts');
  const ui = read('app/mobile-operator-workspace.tsx');
  assert.match(zb, /actionAuthority: "proposal" as const/);
  assert.match(ai, /actionAuthority: "proposal" as const/);
  assert.match(ui, /Opportunity proposals · useful now, not executable/);
  assert.match(ui, /Evidence-backed ideas awaiting canonicalization/);
});

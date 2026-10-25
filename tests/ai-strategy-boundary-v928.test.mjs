import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const runtimePath = path.join(root, 'growth-os-core/packages/ai-orchestrator/runtime.mjs');
const runtime = await import(`${pathToFileURL(runtimePath).href}?v=928`);

test('v9.28 strategist role can draft but cannot execute or mutate canonical action', () => {
  const policy = runtime.rolePolicy('strategist');
  assert.equal(policy.mayReadEvidence, true);
  assert.equal(policy.mayCreateDrafts, true);
  assert.equal(policy.mayMutateGrowthAction, false);
  assert.equal(policy.mayMutateCanonicalEvidence, false);
  assert.equal(policy.mayExecuteConnectors, false);
  assert.equal(runtime.canRolePerform('strategist', 'strategy-augmentation').ok, true);
  assert.equal(runtime.canRolePerform('strategist', 'execution').ok, false);
});

test('canonical AI augmentation source enforces action hashes and locked evidence references', () => {
  const source = read('lib/ai-strategy-augmentation.ts');
  assert.match(source, /PROTECTED_ACTION_KEYS/);
  assert.match(source, /evidence outside the locked packet/);
  assert.match(source, /actionContractHash/);
  assert.match(source, /evidencePacketHash/);
  assert.match(source, /provenance:\s*"ai-inference"/);
  assert.match(source, /qualityState:\s*"suggested"/);
  assert.match(source, /Draft artifacts are proposals only/);
  assert.doesNotMatch(source, /provenance:\s*"google-first-party"/);
});

test('server reloads protected GrowthAction after AI call before persisting augmentation', () => {
  const source = read('lib/product-data.ts');
  const start = source.indexOf('export async function augmentNextBestActionWithAI');
  const end = source.indexOf('export async function syncWorkspaceMeasurements', start);
  assert.ok(start >= 0 && end > start);
  const segment = source.slice(start, end);
  assert.match(segment, /actionHashBefore/);
  assert.match(segment, /actionAfter/);
  assert.match(segment, /actionHashAfter/);
  assert.match(segment, /Protected GrowthAction fields changed during AI augmentation/);
  assert.doesNotMatch(segment, /\.update\(growthActions\)/);
  assert.match(segment, /runAITaskText/);
  assert.match(segment, /taskClass: "reasoning"/);
  assert.match(segment, /parseStrategistAugmentation/);
});

test('AI augmentation is projected only for the current next-best action in Digital Twin v11', () => {
  const source = read('lib/canonical-evidence.ts');
  assert.match(source, /field === "ai\.strategy\.augmentation"/);
  assert.match(source, /scope\.actionId/);
  assert.match(source, /nextBestActionId/);
  assert.match(source, /aiAugmentation:/);
  assert.match(source, /schemaVersion:\s*13/);
});

test('v9.28 persistence and API exist without creating a Scout execution path', () => {
  const schema = read('db/schema.ts');
  const migration = read('drizzle/0023_ai_strategy_augmentation.sql');
  const bootstrap = [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n');
  const route = read('app/api/strategy/augment/route.ts');
  const rootBackground = read('background.js');
  assert.match(schema, /aiStrategyAugmentationRuns/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS ai_strategy_augmentation_runs/);
  assert.match(bootstrap, /CREATE TABLE IF NOT EXISTS ai_strategy_augmentation_runs/);
  assert.match(route, /augmentNextBestActionWithAI/);
  assert.match(route, /assertRequestPermission\(request, "operate"/);
  assert.doesNotMatch(rootBackground, /\/api\/strategy\/augment/);
});

test('UI labels AI Strategist output as AI draft and does not call it canonical action truth', () => {
  const source = read('app/growth-os-app.tsx');
  assert.match(source, /Augment with AI Strategist/);
  assert.match(source, /AI Strategist · v9\.28/);
  assert.match(source, /AI draft/);
  assert.match(source, /No AI augmentation exists for this exact locked action yet/);
});

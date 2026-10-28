import test from 'node:test';
import assert from 'node:assert/strict';
import { intakeId, lib, req, reset, rows } from '../../helpers/engagement-blueprints-fixture.mjs';
const words = await import('../../../lib/engagement-rewards.ts');
const engine = await import('../../../engagement/packages/engagement-core/src/index.ts');

test('no suggestion for any business type or language is alcohol, tobacco, cash or a draw, and health gets none', () => {
  for (const type of engine.BUSINESS_TYPES) for (const locale of words.WORDING_LOCALES) {
    const bp = engine.blueprintFor(type);
    const programs = words.suggestRewards(bp.programs, type, locale);
    assert.deepEqual(words.rewardWordingErrors(programs), [], `${type}/${locale}`);
    for (const p of programs) for (const r of p.rewards) assert.ok(Number.isSafeInteger(r.cost) && r.cost >= 1, `${type} ${r.key} has a whole price`);
  }
  // health stays without suggested rewards even if a points program is added by hand
  const health = words.suggestRewards(engine.blueprintFor('restaurant').programs, 'health', 'lt');
  assert.equal(health.find((p) => p.key === 'points').rewards.length, 0);
});

test('a reward name with alcohol, tobacco, cash, a draw or the business’s own banned word is refused, and nothing is stored', async () => {
  reset();
  const d = await lib.createDraft(req(), { intakeId });
  for (const bad of ['Taurė vyno', 'Alus dovanų', 'Cigaretės', '10 € grynaisiais', 'Loterijos bilietas', 'Prize draw ticket', 'Kokteilis', 'x', 'y'.repeat(81)]) {
    const programs = structuredClone(d.config.programs);
    programs[0].rewards[0].name = bad;
    await assert.rejects(lib.saveDraft(req(), { id: d.id, revision: d.revision, programs }), (e) => e.status === 422 && e.errors.some((m) => m.startsWith('programs[0].rewards[0].name')), bad);
  }
  const own = await lib.saveDraft(req(), { id: d.id, revision: d.revision, restrictedKeywords: ['arakas'] });
  const programs = structuredClone(own.config.programs);
  programs[1].rewards[0].name = 'Arakas dovanų';
  await assert.rejects(lib.saveDraft(req(), { id: d.id, revision: own.revision, programs }), (e) => e.errors.some((m) => /arakas/.test(m)));
  assert.equal(rows()[0].revision, own.revision, 'a refused name changes nothing');
  assert.equal(words.restrictedRewardWord('Kavos puodelis'), null, 'ordinary words pass');
  assert.equal(words.restrictedRewardWord('Ginger tea'), null, 'a word containing "gin" is not "gin"');
});

test('kit renames go through the same check in both runtimes, and the description cannot smuggle a banned word', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');
  const nodeRoute = read('client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts');
  const phpRoute = read('client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php');
  assert.match(nodeRoute, /action === "reward-wording"[\s\S]{0,600}rewardNameProblem\(name\)[\s\S]{0,200}rewardNameProblem\(description/);
  assert.match(phpRoute, /case 'reward-wording':[\s\S]{0,600}rewardNameProblem\(\$name\)[\s\S]{0,200}rewardNameProblem\(mb_substr\(\$desc/);
  for (const f of ['client-runtime-adapters/overlays/node/src/app/api/admin/loyalty/route.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Api/LoyaltyApi.php']) assert.match(read(f), /rewardNameProblem/, f);
  // both runtimes refuse cash and draws, not only alcohol
  for (const f of ['client-runtime-adapters/overlays/node/src/lib/engagement-runtime.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Runtime.php']) for (const w of ['grynaisiais', 'loterija', 'cash']) assert.ok(read(f).includes(`'${w}'`) || read(f).includes(`"${w}"`), `${f}: ${w}`);
});

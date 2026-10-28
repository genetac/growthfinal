import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { asOwner, as, adminEmail, intakeId, lib, req, reset, setCategory } from '../../helpers/engagement-blueprints-fixture.mjs';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';
const words = await import('../../../lib/engagement-rewards.ts');

test('a draft gets reward names that fit the business type found from its details, priced through its own earn rate', async () => {
  reset();
  const d = await lib.createDraft(req(), { intakeId }); // "Lebanese restaurant" → restaurant
  const [points, stamps] = d.config.programs;
  assert.deepEqual(points.rewards.map((r) => [r.name, r.cost]), [['Kava arba arbata dovanų', 30], ['Desertas dovanų', 50], ['Pagrindinis patiekalas dovanų', 120]], '1 point per euro: €30 of spend → 30 points');
  assert.equal(stamps.rewards.find((r) => r.key === 'full-card').name, 'Patiekalas dovanų už pilną kortelę');
  assert.deepEqual([d.config.wording.source, d.config.wording.businessType, d.config.wording.locale], ['business-type', 'restaurant', 'lt']);

  // a gym found by the scan gets gym rewards, in English if asked
  reset(); setCategory('Fitness gym');
  const gym = await lib.createDraft(req(), { intakeId, locale: 'en' });
  assert.equal(gym.businessType, 'fitness');
  assert.deepEqual(gym.config.programs[0].rewards.map((r) => r.name), ['One guest pass for a friend', 'Session with a coach']);
  assert.equal(gym.config.programs[1].rewards[0].name, 'Free visit');
});

test('an operator renames rewards in the draft, can return to the suggestions, and a type change brings that type’s wording', async () => {
  reset();
  const d = await lib.createDraft(req(), { intakeId });
  const programs = structuredClone(d.config.programs);
  programs[0].rewards[0].name = 'Libaniška kava dovanų';
  programs[1].rewards[0].name = 'Falafelis dovanų';
  const saved = await lib.saveDraft(req(), { id: d.id, revision: d.revision, programs });
  assert.equal(saved.config.programs[0].rewards[0].name, 'Libaniška kava dovanų');
  assert.equal(saved.config.programs[1].rewards[0].name, 'Falafelis dovanų');
  assert.equal(saved.config.wording.source, 'edited');
  const back = await lib.saveDraft(req(), { id: d.id, revision: saved.revision, suggestRewards: true });
  assert.equal(back.config.programs[0].rewards[0].name, 'Kava arba arbata dovanų');
  assert.equal(back.config.wording.source, 'business-type');
  const beauty = await lib.saveDraft(req(), { id: d.id, revision: back.revision, businessType: 'beauty', confirmType: true });
  assert.deepEqual(beauty.config.programs[0].rewards.map((r) => r.name), ['Priežiūros priemonės mėginys', 'Papildoma procedūra dovanų']);
  // the renamed draft can still be approved by a second operator
  as(adminEmail);
  const approved = await lib.approveBlueprint(req(), { id: d.id, revision: beauty.revision });
  assert.equal(approved.status, 'approved');
  asOwner();
});

test('in the kits, program-file rewards reach the catalogue, staff renames are kept, and the stamp reward can be renamed (PHP run, Node source)', async () => {
  const kit = buildPhpKit();
  try {
    const r = run('php', ['-f', join(kit, 'php-engagement.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.ok(JSON.parse(r.stdout).checks.some((c) => c.startsWith('reward wording:')));
  } finally { dispose(kit); }
  const { readFileSync } = await import('node:fs');
  const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');
  const node = read('client-runtime-adapters/overlays/node/src/lib/engagement-runtime.ts');
  for (const fn of ['syncImportedRewards', 'setStampRewardName', 'rewardNameProblem']) assert.match(node, new RegExp(`function ${fn}`));
  const page = read('client-runtime-adapters/shared/engagement-review.html');
  const script = page.split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(script));
  for (const a of ["'stamp-reward-name'", "'reward-wording'"]) assert.ok(script.includes(a), a);
  for (const route of ['client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php'])
    for (const a of ['stamp-reward-name', 'reward-wording']) assert.ok(read(route).includes(a), `${route}: ${a}`);
  assert.match(read('client-runtime-adapters/overlays/node/src/components/site/AccountClient.tsx'), /stampRewardName/);
  assert.equal(words.suggestRewards.length, 3);
});

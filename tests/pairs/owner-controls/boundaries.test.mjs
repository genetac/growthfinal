import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('only the owner sets the estimate, it is always called an estimate, and the simulator never writes', () => {
  const node = read('client-runtime-adapters/overlays/node/src/lib/engagement-launch.ts');
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Launch.php');
  assert.match(node, /if \(role !== "owner"\) throw new LaunchError/);
  assert.match(php, /if \(\$role !== 'owner'\) throw new HttpError\(403/);
  const simNode = node.slice(node.indexOf('export async function simulate'), node.indexOf('export type CheckItem'));
  const simPhp = php.slice(php.indexOf('public static function simulate'), php.indexOf('public static function checklist'));
  for (const src of [simNode, simPhp]) assert.ok(!/\.record\(|->record\(|setSetting|Settings::set|INSERT|UPDATE/.test(src), 'the simulator only reads');
  assert.match(read('client-runtime-adapters/shared/engagement-review.html'), /The euro figure is only an estimate/);
  assert.match(read('engagement/packages/engagement-core/src/liability.ts'), /estimatedCostMinor: input\.costPerUnitMinor === undefined \? null/);
});

test('the review page builds the new parts from text only', () => {
  const js = read('client-runtime-adapters/shared/engagement-review.html').split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(js));
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(js));
});

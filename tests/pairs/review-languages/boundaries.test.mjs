import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('translation only replaces text: no HTML is built, the page works without the file, and both kits ship it', () => {
  const i18n = read('client-runtime-adapters/shared/engagement-review-i18n.js');
  assert.doesNotThrow(() => new Function(i18n));
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(i18n));
  assert.match(i18n, /node\.tagName === 'TEXTAREA'/, 'what staff type is never translated');
  const js = read('client-runtime-adapters/shared/engagement-review.html').split('<script>')[1].split('</script>')[0];
  assert.match(js, /const T=window\.almaT\|\|\(x=>x\)/, 'the page falls back to English if the file is missing');
  assert.match(read('scripts/upgrade-client-kits.py'), /client-runtime-adapters\/shared'\)\.glob\('\*'\)/, 'every shared file is copied into both kits');
});

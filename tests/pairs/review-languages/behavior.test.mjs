import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

/** Every fixed text on the page (headings, paragraphs, labels, buttons, options, placeholders). */
function staticTexts(html) {
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  const texts = [...body.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim()).filter((t) => /[A-Za-z]/.test(t));
  const attrs = [...body.matchAll(/(?:placeholder|aria-label|title)="([^"]+)"/g)].map((m) => m[1]);
  return [...new Set([...texts, ...attrs])].map((t) => t.replace(/&amp;/g, '&').replace(/&#39;/g, "'"));
}

test('the review page stays English by default and every fixed text has a Lithuanian translation', () => {
  const html = read('client-runtime-adapters/shared/engagement-review.html');
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<script src="\/engagement-review-i18n\.js"><\/script>/);
  const i18n = read('client-runtime-adapters/shared/engagement-review-i18n.js');
  const ctx = { location: { search: '' }, localStorage: { getItem: () => null }, document: { readyState: 'loading', addEventListener() {} } };
  ctx.window = ctx;
  new Function('window', 'location', 'localStorage', 'document', i18n)(ctx, ctx.location, ctx.localStorage, ctx.document);
  const lt = ctx.ALMA_REVIEW_I18N.lt;
  const missing = staticTexts(html).filter((t) => !Object.prototype.hasOwnProperty.call(lt.exact, t) && !lt.prefix.some(([p]) => t.startsWith(p)));
  assert.deepEqual(missing, [], 'add these to the Lithuanian dictionary');
  for (const [en, l] of Object.entries(lt.exact)) assert.ok(typeof l === 'string' && l.length > 0, en);
});

test('the browser walk switches the owner page to Lithuanian and back on reload', () => {
  const b = read('tests/client-runtime/php-member-page-browser.mjs');
  for (const s of ["selectOption('lt')", 'Prieš paleidimą ir kasdien', 'Žurnalas tvarkingas.', 'the choice is remembered']) assert.ok(b.includes(s), s);
});

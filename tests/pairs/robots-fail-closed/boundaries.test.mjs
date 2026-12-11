// W0-02 boundaries: redirect loops and the five-hop limit, an oversized robots.txt, wrong
// content types and encodings, a spent deadline and status edge cases, for the Python
// sidecar and the Worker alike, against a local stand-in origin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COLLECTOR_RESPONSE_CAP, runSidecar, standInFetch, startStandIn } from '../../helpers/robots-stand-in.mjs';
import { ROBOTS_MAX_REDIRECTS, ROBOTS_PARSE_LIMIT_BYTES, fetchRobotsPolicy } from '../../../lib/robots-policy.ts';

const LIMIT = 500 * 1024;
const text = (body, type = 'text/plain') => ({ status: 200, headers: { 'content-type': type }, body });
const redirect = location => ({ status: 301, headers: location ? { location } : {}, body: '' });

// Pads with comment lines so the document is exactly `size` bytes (ASCII only).
function paddedTo(prefix, size) {
  let out = prefix;
  while (size - out.length > 200) out += `#${'p'.repeat(98)}\n`;
  return out + `#${'q'.repeat(size - out.length - 2)}\n`;
}
// The 500 KiB window ends 4 bytes into "Allow: /early/straddle/and/...": parsed as cut, that
// line would allow /early/straddle/and/*. Only complete lines count, so /early still applies.
const STRADDLE = 'Allow: /early/straddle/and/more/path/segments\n';
const CUT_INSIDE = 'Allow: /early/straddle/and'.length;
const NEAR = 'Disallow: /near-limit\n';
const BEFORE_STRADDLE = paddedTo('User-agent: *\nDisallow: /early\n', LIMIT - CUT_INSIDE - NEAR.length) + NEAR;
const OVERSIZED = paddedTo(`${BEFORE_STRADDLE}${STRADDLE}Disallow: /late\n`, 600 * 1024);
const HUGE = paddedTo('User-agent: *\nDisallow: /early\n', COLLECTOR_RESPONSE_CAP + 100_000);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);

const routes = {
  'loop.example/robots.txt': redirect('/robots.txt'),
  'nolocation.example/robots.txt': { status: 302, body: '' },
  'big.example/robots.txt': text(OVERSIZED),
  'huge.example/robots.txt': text(HUGE),
  'htmlrules.example/robots.txt': text('User-agent: *\nDisallow: /\n', 'text/html'),
  'spa.example/robots.txt': text('<!doctype html><html><head><title>Shop</title></head><body><div id="root"></div></body></html>', 'text/html; charset=utf-8'),
  'image.example/robots.txt': { status: 200, headers: { 'content-type': 'image/png' }, body: PNG },
  'octet.example/robots.txt': text('User-agent: *\nDisallow: /secret\n', 'application/octet-stream'),
  'bom.example/robots.txt': text('\uFEFFUser-agent: *\nDisallow: /bom-private\n'),
  'busy.example/robots.txt': { status: 429, headers: { 'retry-after': '120' }, body: 'slow down' },
  'forbidden.example/robots.txt': { status: 403, body: 'forbidden' },
  'unauthorized.example/robots.txt': { status: 401, body: 'sign in' },
  'fresh.example/robots.txt': { status: 404, body: 'none' },
  'late.example/robots.txt': { ...text('User-agent: *\nAllow: /\n'), delayMs: 3000 },
  'hop5.example/robots.txt': text('User-agent: *\nDisallow: /\n'),
  'far6.example/robots.txt': text('User-agent: *\nDisallow: /\n'),
};
for (let hop = 0; hop < 5; hop += 1) routes[`hop${hop}.example/robots.txt`] = redirect(`http://hop${hop + 1}.example/robots.txt`);
for (let hop = 0; hop < 6; hop += 1) routes[`far${hop}.example/robots.txt`] = redirect(`http://far${hop + 1}.example/robots.txt`);
const HOP_ADDRESSES = Object.fromEntries(Array.from({ length: 6 }, (_, hop) => [`hop${hop}.example`, `93.184.216.${40 + hop}`]));

const standIn = await startStandIn(routes);
test.after(() => standIn.close());
const fetchPage = standInFetch(standIn);

// Reads each [host, urls] case's policy in both runtimes: one sidecar process for all the
// cases (Python start-up is the slow part), then the Worker policy of each case.
async function bothRuntimes(...cases) {
  const sidecars = await runSidecar(standIn, cases.map(([host, check]) => ({ op: 'policy', url: `http://${host}/`, check })), { addresses: HOP_ADDRESSES });
  const results = [];
  for (const [index, [host, check]] of cases.entries()) {
    const policy = await fetchRobotsPolicy(`http://${host}/`, fetchPage);
    results.push({ sidecar: sidecars[index], worker: { ...policy, decisions: Object.fromEntries(check.map(url => [url, policy.decision(url)])) } });
  }
  return results;
}
const allowed = (result, urls) => urls.map(url => result.decisions[url].allowed);

test('a redirect loop is followed five times and then read as unavailable', async () => {
  const mark = standIn.log.length;
  const [{ sidecar, worker }] = await bothRuntimes(['loop.example', ['http://loop.example/any']]);
  for (const result of [sidecar, worker]) {
    assert.deepEqual([result.availability, result.reason], ['unavailable', 'redirect-limit']);
    assert.deepEqual(allowed(result, ['http://loop.example/any']), [true]);
  }
  const reads = standIn.log.slice(mark).filter(entry => entry.host === 'loop.example').length;
  assert.equal(ROBOTS_MAX_REDIRECTS, 5);
  assert.equal(reads, 2 * (ROBOTS_MAX_REDIRECTS + 1), 'each runtime: the first read and five followed redirects');
});

test('five redirects across hosts reach the rules, which apply to the first host; a sixth is unavailable', async () => {
  const mark = standIn.log.length;
  const [chain, far] = await bothRuntimes(['hop0.example', ['http://hop0.example/', 'http://hop0.example/page']], ['far0.example', ['http://far0.example/page']]);
  for (const result of [chain.sidecar, chain.worker]) {
    assert.deepEqual([result.availability, result.reason, result.finalUrl], ['available', 'parsed', 'http://hop5.example/robots.txt']);
    assert.deepEqual(allowed(result, ['http://hop0.example/', 'http://hop0.example/page']), [false, false]);
  }
  assert.deepEqual(chain.sidecar.dials, Object.values(HOP_ADDRESSES).map(address => [address, 80]), 'each hop connects to its own validated address');
  for (const result of [far.sidecar, far.worker]) {
    assert.deepEqual([result.availability, result.reason, ...allowed(result, ['http://far0.example/page'])], ['unavailable', 'redirect-limit', true]);
  }
  assert.ok(!standIn.log.slice(mark).some(entry => entry.host === 'far6.example'), 'the sixth redirect is not followed');
});

test('an oversized robots.txt is parsed for its first 500 KiB, complete lines only', async () => {
  assert.equal(ROBOTS_PARSE_LIMIT_BYTES, LIMIT);
  assert.equal(BEFORE_STRADDLE.length + CUT_INSIDE, LIMIT);
  const urls = ['http://big.example/early/x', 'http://big.example/near-limit/x', 'http://big.example/early/straddle/and/x', 'http://big.example/late', 'http://big.example/'];
  const [big, huge] = await bothRuntimes(['big.example', urls], ['huge.example', ['http://huge.example/early/x', 'http://huge.example/open']]);
  for (const result of [big.sidecar, big.worker]) {
    assert.deepEqual([result.availability, result.truncated], ['available', true]);
    assert.deepEqual(allowed(result, urls), [false, false, false, true, true]);
    assert.equal(result.decisions['http://big.example/early/straddle/and/x'].rule, 'Disallow: /early');
  }
  // Above the collector's response cap the Worker cannot read the file at all and stays blocked;
  // the sidecar reads its first 500 KiB.
  assert.match(readFileSync(new URL('../../../collector/public-fetch.mjs', import.meta.url), 'utf8'), new RegExp(`maxBytes=${COLLECTOR_RESPONSE_CAP.toLocaleString('en-US').replaceAll(',', '_')}`));
  assert.deepEqual([huge.sidecar.availability, huge.sidecar.truncated, ...allowed(huge.sidecar, ['http://huge.example/early/x', 'http://huge.example/open'])], ['available', true, false, true]);
  assert.deepEqual([huge.worker.availability, huge.worker.reason, ...allowed(huge.worker, ['http://huge.example/open'])], ['unreachable', 'network-error', false]);
});

test('a wrong content type never hides rules, and a body that is not text blocks', async () => {
  const cases = [
    ['htmlrules.example', ['http://htmlrules.example/', 'http://htmlrules.example/x'], 'available', [false, false], 'text/html'],
    ['spa.example', ['http://spa.example/', 'http://spa.example/menu'], 'available', [true, true], 'text/html; charset=utf-8'],
    ['octet.example', ['http://octet.example/secret/1', 'http://octet.example/'], 'available', [false, true], 'application/octet-stream'],
    ['bom.example', ['http://bom.example/bom-private', 'http://bom.example/'], 'available', [false, true], 'text/plain'],
    ['image.example', ['http://image.example/'], 'unreachable', [false], 'image/png'],
  ];
  const results = await bothRuntimes(...cases.map(([host, urls]) => [host, urls]));
  for (const [index, [host, urls, availability, verdicts, contentType]] of cases.entries()) {
    const { sidecar, worker } = results[index];
    for (const result of [sidecar, worker]) {
      assert.deepEqual([result.availability, result.contentType], [availability, contentType], host);
      assert.deepEqual(allowed(result, urls), verdicts, host);
    }
    if (host === 'image.example') assert.deepEqual([sidecar.reason, worker.reason], ['not-text', 'not-text']);
    if (host === 'spa.example') assert.equal(worker.decisions['http://spa.example/menu'].reason, 'no-matching-rule');
  }
});

test('a spent deadline blocks without a request, and a deadline that expires during the read blocks', async () => {
  const mark = standIn.log.length;
  const [policy, crawl, expiring] = await runSidecar(standIn, [
    { op: 'policy', url: 'http://fresh.example/', deadline: 'spent', check: ['http://fresh.example/'] },
    { op: 'crawl', url: 'http://fresh.example/', deadline: 'spent' },
    { op: 'policy', url: 'http://late.example/', deadline: 0.5, check: ['http://late.example/'] },
  ]);
  assert.deepEqual([policy.availability, policy.reason, policy.decisions['http://fresh.example/'].allowed, policy.dials], ['unreachable', 'deadline-exceeded', false, []]);
  assert.deepEqual([crawl.status, crawl.robotsDecision.availability, crawl.robotsDecision.reason, crawl.fetchedPages], ['blocked', 'unreachable', 'deadline-exceeded', []]);
  const worker = await fetchRobotsPolicy('http://fresh.example/', fetchPage, { signal: AbortSignal.abort() });
  assert.deepEqual([worker.availability, worker.reason, worker.allows('http://fresh.example/')], ['unreachable', 'deadline-exceeded', false]);
  assert.ok(!standIn.log.slice(mark).some(entry => entry.host === 'fresh.example'), 'no request is made once the deadline is spent');

  const expiringWorker = await fetchRobotsPolicy('http://late.example/', fetchPage, { signal: AbortSignal.timeout(500) });
  for (const result of [expiring, { ...expiringWorker, decisions: { 'http://late.example/': expiringWorker.decision('http://late.example/') } }]) {
    assert.deepEqual([result.availability, result.reason, result.decisions['http://late.example/'].allowed], ['unreachable', 'deadline-exceeded', false]);
  }
});

test('429 and a redirect without a destination block; 401 and 403 are unavailable; a policy only covers its origin', async () => {
  const cases = [
    ['busy.example', 'unreachable', 'http-429', false],
    ['nolocation.example', 'unreachable', 'unfollowable-redirect', false],
    ['forbidden.example', 'unavailable', 'http-403', true],
    ['unauthorized.example', 'unavailable', 'http-401', true],
  ];
  const results = await bothRuntimes(...cases.map(([host]) => [host, [`http://${host}/page`, 'http://elsewhere.example/page']]));
  for (const [index, [host, availability, reason, verdict]] of cases.entries()) {
    const { sidecar, worker } = results[index];
    for (const result of [sidecar, worker]) {
      assert.deepEqual([result.availability, result.reason, result.decisions[`http://${host}/page`].allowed], [availability, reason, verdict], host);
      assert.deepEqual([result.decisions['http://elsewhere.example/page'].allowed, result.decisions['http://elsewhere.example/page'].reason], [false, 'other-origin']);
    }
  }
});

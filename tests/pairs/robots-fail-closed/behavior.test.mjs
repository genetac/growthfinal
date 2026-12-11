// W0-02 behavior: both crawlers obey robots.txt rules (RFC 9309), treat an unavailable
// robots.txt (404, 410) as no rules, and treat an unreachable one (5xx, timeout, network
// error) as complete disallow. Everything runs against a local stand-in origin.
import '../../helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { testBindings } from '../../helpers/stub-workers-env.mjs';
import { runSidecar, standInCollectorBinding, standInFetch, startStandIn } from '../../helpers/robots-stand-in.mjs';
import {
  COLLECTOR_PRODUCT_TOKEN, evaluateRobotsRules, fetchRobotsPolicy, parseRobotsTxt,
} from '../../../lib/robots-policy.ts';

const SCOUT = 'GrowthOS-Scout-PublicResearch';
const text = (body, type = 'text/plain') => ({ status: 200, headers: { 'content-type': type }, body });
const html = body => text(`<!doctype html><html><head><title>Stand-in</title></head><body>${body}</body></html>`, 'text/html; charset=utf-8');
const RULES = [
  '# Growth OS stand-in robots.txt',
  'User-agent: *',
  'Disallow: /private',
  'Allow: /private/open',
  'Disallow: /*.pdf$',
  'Sitemap: http://rules.example/sitemap.xml',
].join('\n');
const AGENTS = [
  'User-agent: *', 'Disallow: /', '',
  `User-agent: ${SCOUT}`, `User-agent: ${COLLECTOR_PRODUCT_TOKEN}`, 'Disallow: /members',
].join('\n');

const standIn = await startStandIn({
  'rules.example/robots.txt': text(RULES),
  'agents.example/robots.txt': text(AGENTS),
  'missing.example/robots.txt': { status: 404, body: 'not here' },
  'gone.example/robots.txt': { status: 410, body: 'gone' },
  'down.example/robots.txt': { status: 503, body: 'maintenance' },
  'broken.example/robots.txt': { status: 500, body: 'error' },
  'slow.example/robots.txt': { ...text('User-agent: *\nAllow: /\n'), delayMs: 3000 },
  'shop.example/robots.txt': text(RULES.replaceAll('rules.example', 'shop.example')),
  'shop.example/': html('<a href="/private/plan">Plan</a><a href="/contact">Contact</a><a href="/about">About</a>'),
  'shop.example/contact': html('<h1>Contact</h1><a href="mailto:hello@shop.example">hello@shop.example</a>'),
  'shop.example/about': html('<h1>About</h1>'),
  'outage.example/robots.txt': { status: 503, body: 'maintenance' },
  'outage.example/': html('<h1>Should not be read</h1>'),
  'norobots.example/robots.txt': { status: 404, body: 'none' },
  'norobots.example/': html('<h1>Home</h1><a href="/contact">Contact</a>'),
  'norobots.example/contact': html('<h1>Contact</h1>'),
});
test.after(() => standIn.close());

// [host, url, allowed] — identical expectations for the Python sidecar and the Worker.
const CHECKS = [
  ['rules.example', 'http://rules.example/', true],
  ['rules.example', 'http://rules.example/private/plan', false],
  ['rules.example', 'http://rules.example/private/open/menu', true],
  ['rules.example', 'http://rules.example/files/price.pdf', false],
  ['rules.example', 'http://rules.example/files/price.pdf?v=2', true],
  ['rules.example', 'http://rules.example/robots.txt', true],
  ['agents.example', 'http://agents.example/', true],
  ['agents.example', 'http://agents.example/members/list', false],
  ['missing.example', 'http://missing.example/anything', true],
  ['gone.example', 'http://gone.example/anything', true],
  ['down.example', 'http://down.example/', false],
  ['broken.example', 'http://broken.example/', false],
  ['slow.example', 'http://slow.example/', false],
  ['refused.example', 'http://refused.example/', false],
];
const EXPECTED = {
  'rules.example': ['available', 'parsed'],
  'agents.example': ['available', 'parsed'],
  'missing.example': ['unavailable', 'http-404'],
  'gone.example': ['unavailable', 'http-410'],
  'down.example': ['unreachable', 'http-503'],
  'broken.example': ['unreachable', 'http-500'],
  'slow.example': ['unreachable', 'timeout'],
  'refused.example': ['unreachable', 'network-error'],
};
const HOSTS = Object.keys(EXPECTED);
const checksFor = host => CHECKS.filter(([name]) => name === host).map(([, url]) => url);

function assertDecisions(host, policy, decisions) {
  const [availability, reason] = EXPECTED[host];
  assert.equal(policy.availability, availability, `${host} availability`);
  assert.equal(policy.reason, reason, `${host} reason`);
  for (const [, url, allowed] of CHECKS.filter(([name]) => name === host)) {
    assert.equal(decisions[url].allowed, allowed, `${url} allowed`);
    assert.equal(decisions[url].availability, availability, `${url} availability`);
  }
}

test('the Python sidecar obeys rules, allows on 404/410 and blocks on 5xx, timeout and network errors', async () => {
  const mark = standIn.log.length;
  const results = await runSidecar(standIn, [
    ...HOSTS.map(host => ({ op: 'policy', url: `http://${host}/`, check: checksFor(host), ...(host === 'slow.example' ? { timeout: 0.5 } : {}) })),
    { op: 'policy', url: 'http://nxdomain.example/', check: ['http://nxdomain.example/'] },
    { op: 'allowed', url: 'http://down.example/' },
    { op: 'allowed', url: 'http://missing.example/' },
    { op: 'allowed', url: 'http://rules.example/private/plan' },
    { op: 'allowed', url: 'http://rules.example/contact' },
  ], { refusedHosts: ['refused.example'], unresolvable: ['nxdomain.example'] });
  HOSTS.forEach((host, index) => assertDecisions(host, results[index], results[index].decisions));
  const rules = results[HOSTS.indexOf('rules.example')].decisions;
  assert.equal(rules['http://rules.example/private/plan'].rule, 'Disallow: /private');
  assert.equal(rules['http://rules.example/private/open/menu'].rule, 'Allow: /private/open');
  assert.equal(rules['http://rules.example/files/price.pdf'].rule, 'Disallow: /*.pdf$');
  assert.equal(results[HOSTS.indexOf('rules.example')].contentType, 'text/plain');
  assert.equal(results[HOSTS.indexOf('down.example')].httpStatus, 503);
  const dns = results[HOSTS.length];
  assert.deepEqual([dns.availability, dns.reason, dns.decisions['http://nxdomain.example/'].allowed], ['unreachable', 'dns-resolution-failed', false]);
  assert.deepEqual(results.slice(HOSTS.length + 1).map(row => row.allowed), [false, true, false, true], 'robots_allowed() fails closed');
  const reads = standIn.log.slice(mark).filter(entry => entry.path === '/robots.txt');
  assert.ok(reads.every(entry => entry.userAgent.startsWith(`${SCOUT}/`)), 'the sidecar identifies itself with its product token');
  assert.equal(reads.filter(entry => entry.host === 'down.example').length, 2, 'one read per robots_policy() or robots_allowed() call');
});

test('the Worker robots policy reaches the same decisions as the sidecar', async () => {
  const fetchPage = standInFetch(standIn, { refusedHosts: ['refused.example'] });
  for (const host of HOSTS) {
    const policy = await fetchRobotsPolicy(`http://${host}/`, fetchPage, host === 'slow.example' ? { timeoutMs: 500 } : {});
    assertDecisions(host, policy, Object.fromEntries(checksFor(host).map(url => [url, policy.decision(url)])));
    for (const url of checksFor(host)) assert.equal(policy.allows(url), policy.decision(url).allowed);
  }
  const rules = await fetchRobotsPolicy('http://rules.example/', fetchPage);
  assert.equal(rules.decision('http://rules.example/private/open/menu').rule, 'Allow: /private/open');
  assert.equal(rules.decision('http://rules.example/private/plan').reason, 'rule-disallows');
  assert.match(readFileSync(new URL('../../../collector/public-fetch.mjs', import.meta.url), 'utf8'), new RegExp(`'User-Agent':'${COLLECTOR_PRODUCT_TOKEN}/`), 'the token matches the collector User-Agent');
});

// RFC 9309 group selection, longest match, "*" and "$", and percent-encoding, evaluated alike in both runtimes.
const VECTORS = [
  { robots: 'User-agent: *\nAllow: /\nDisallow: /private', url: 'http://v.example/private/x', allowed: false },
  { robots: 'User-agent: *\nAllow: /\nDisallow: /private', url: 'http://v.example/public', allowed: true },
  { robots: 'User-agent: *\nDisallow: /page\nAllow: /page', url: 'http://v.example/page', allowed: true },
  { robots: 'User-agent: *\nDisallow: /*?sessionid=', url: 'http://v.example/shop?sessionid=1', allowed: false },
  { robots: 'User-agent: *\nDisallow: /*?sessionid=', url: 'http://v.example/shop?id=1', allowed: true },
  { robots: 'User-agent: *\nDisallow: /*.php$', url: 'http://v.example/index.php', allowed: false },
  { robots: 'User-agent: *\nDisallow: /*.php$', url: 'http://v.example/index.php?x=1', allowed: true },
  { robots: 'User-agent: *\nDisallow: /exact$', url: 'http://v.example/exact', allowed: false },
  { robots: 'User-agent: *\nDisallow: /exact$', url: 'http://v.example/exact/more', allowed: true },
  { robots: `User-agent: ${SCOUT.toLowerCase()}\nDisallow: /a\n\nUser-agent: ${SCOUT.toUpperCase()}/2.0\nDisallow: /b`, url: 'http://v.example/b/1', allowed: false },
  { robots: `User-agent: ${SCOUT.toLowerCase()}\nDisallow: /a\n\nUser-agent: ${SCOUT.toUpperCase()}/2.0\nDisallow: /b`, url: 'http://v.example/a/1', allowed: false },
  { robots: `User-agent: *\nDisallow: /\n\nUser-agent: ${SCOUT}\nAllow: /`, url: 'http://v.example/', allowed: true },
  { robots: `User-agent: *\nDisallow: /\n\nUser-agent: ${SCOUT}\nAllow: /`, url: 'http://v.example/', token: 'OtherBot', allowed: false },
  { robots: 'User-agent: OtherBot\nDisallow: /', url: 'http://v.example/x', allowed: true },
  { robots: 'User-agent: OtherBot\nUser-agent: *\nDisallow: /shared', url: 'http://v.example/shared/1', allowed: false },
  { robots: 'Disallow: /\nUser-agent: *\nDisallow: /only', url: 'http://v.example/x', allowed: true },
  { robots: 'Disallow: /\nUser-agent: *\nDisallow: /only', url: 'http://v.example/only', allowed: false },
  { robots: 'User-agent: *\nDisallow: /%7Ejoe', url: 'http://v.example/~joe/index', allowed: false },
  { robots: 'User-agent: *\nDisallow: /café', url: 'http://v.example/caf%C3%A9/menu', allowed: false },
  { robots: 'User-agent: * # everyone\rDisallow: /tmp # scratch', url: 'http://v.example/tmp/x', allowed: false },
  { robots: 'User-agent: *\nDisallow:', url: 'http://v.example/x', allowed: true },
];

test('rule vectors evaluate alike in both runtimes', async () => {
  const [{ verdicts }] = await runSidecar(standIn, [{ op: 'rules', vectors: VECTORS.map(v => ({ ...v, token: v.token || SCOUT })) }]);
  VECTORS.forEach((vector, index) => {
    const worker = evaluateRobotsRules(parseRobotsTxt(vector.robots), vector.url, vector.token || SCOUT);
    assert.equal(worker.allowed, vector.allowed, `Worker: ${vector.robots} -> ${vector.url}`);
    assert.deepEqual(verdicts[index], worker, `sidecar matches Worker: ${vector.robots} -> ${vector.url}`);
  });
});

test('a sidecar crawl reads robots.txt once, skips disallowed pages and fails closed when it is unreachable', async () => {
  const mark = standIn.log.length;
  const [complete, outage, missing] = await runSidecar(standIn, [
    { op: 'crawl', url: 'http://shop.example/', pages: { 'http://shop.example/': ['/private/plan', '/private/open/menu', '/contact'] } },
    { op: 'crawl', url: 'http://outage.example/' },
    { op: 'crawl', url: 'http://norobots.example/' },
  ]);
  const requests = host => standIn.log.slice(mark).filter(entry => entry.host === host).map(entry => entry.path);
  assert.equal(complete.status, 'complete');
  assert.deepEqual(complete.fetchedPages.sort(), ['http://shop.example/', 'http://shop.example/contact', 'http://shop.example/private/open/menu']);
  assert.deepEqual([complete.robotsDecision.availability, complete.robotsDecision.allowed], ['available', true]);
  assert.equal(complete.robots.status, 'available');
  assert.deepEqual(complete.robots.sitemapReferences, ['http://shop.example/sitemap.xml']);
  assert.equal(requests('shop.example').filter(path => path === '/robots.txt').length, 1, 'robots.txt is read once per origin');
  assert.ok(!requests('shop.example').includes('/private/plan'), 'no probe touches a disallowed page');

  assert.equal(outage.status, 'blocked');
  assert.match(outage.reason, /robots\.txt could not be retrieved/);
  assert.deepEqual([outage.robotsStatus, outage.robotsDecision.availability, outage.robotsDecision.reason], ['blocked', 'unreachable', 'http-503']);
  assert.deepEqual([outage.fetchedPages, outage.pageUrls, outage.maxPagesApplied], [[], [], 0]);
  assert.deepEqual(requests('outage.example'), ['/robots.txt'], 'nothing but robots.txt is requested');

  assert.equal(missing.status, 'complete');
  assert.deepEqual([missing.robots.status, missing.robotsDecision.availability, missing.robotsDecision.reason], ['missing', 'unavailable', 'http-404']);
});

test('the Worker website collector reads robots.txt once, skips disallowed pages and fails closed', async () => {
  testBindings.PUBLIC_WEB_FETCHER = standInCollectorBinding(standIn);
  const { collectSurgicalWebsiteEvidence } = await import('../../../lib/providers.ts');
  const mark = standIn.log.length;
  const requests = host => standIn.log.slice(mark).filter(entry => entry.host === host).map(entry => entry.path);

  const audit = await collectSurgicalWebsiteEvidence('http://shop.example/');
  assert.equal(audit.evidence.preflight.robotsStatus, 'available');
  assert.ok(audit.observed.includes('robots.txt'));
  assert.equal(requests('shop.example').filter(path => path === '/robots.txt').length, 1, 'robots.txt is read once per origin');
  assert.ok(requests('shop.example').includes('/contact'));
  assert.ok(!requests('shop.example').includes('/private/plan'), 'disallowed pages are neither read nor link-checked');

  await assert.rejects(collectSurgicalWebsiteEvidence('http://outage.example/'), /robots\.txt could not be retrieved \(http-503\)/);
  assert.deepEqual(requests('outage.example'), ['/robots.txt'], 'nothing but robots.txt is requested');

  const open = await collectSurgicalWebsiteEvidence('http://norobots.example/');
  assert.equal(open.evidence.preflight.robotsStatus, 'missing');
  assert.ok(requests('norobots.example').includes('/contact'));
});

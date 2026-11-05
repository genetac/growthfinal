import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const root = new URL('../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const py = (code) => execFileSync('python3', ['-c', code], { cwd: root, encoding: 'utf8' });
const zipNames = (file) => JSON.parse(py(`import zipfile,json;print(json.dumps(zipfile.ZipFile(${JSON.stringify(file)}).namelist()))`));
const zipText = (file, re) => py(`import zipfile,re,sys
z=zipfile.ZipFile(${JSON.stringify(file)})
print('\\n'.join(n for n in z.namelist() if n.endswith('.js') and re.search(${JSON.stringify(re)},z.read(n).decode('utf8','ignore'))))`).trim();

test('the tracked PHP pages export is the one its manifest describes and was built from the current Node source', () => {
  const manifest = JSON.parse(read('client-runtime-adapters/php-member-pages/manifest.json'));
  assert.equal(sha(read('client-runtime-adapters/php-member-pages/public_html.zip')), manifest.archiveSha256);
  const current = JSON.parse(execFileSync('python3', ['scripts/upgrade-client-kits.py', '--member-pages-digest'], { cwd: root, encoding: 'utf8' })).sha256;
  assert.equal(manifest.sourceSha256, current, 'rebuild with node scripts/build-php-member-pages.mjs');
  assert.equal(zipNames('client-runtime-adapters/php-member-pages/public_html.zip').length, manifest.files);
});

test('both PHP kits serve the rebuilt pages with the member features, and keep their own API', () => {
  const registry = JSON.parse(read('public/client-kits/registry.json'));
  const pages = zipNames('client-runtime-adapters/php-member-pages/public_html.zip');
  for (const row of registry.packages.filter((r) => r.runtime === 'php')) {
    const file = 'public/client-kits/' + row.file;
    const names = new Set(zipNames(file));
    for (const p of pages) assert.ok(names.has('public_html/' + p), `${row.file}: ${p}`);
    for (const p of ['public_html/api/index.php', 'public_html/.htaccess', 'public_html/mano.html']) assert.ok(names.has(p), `${row.file}: ${p}`);
    assert.ok(![...names].some((n) => n.includes('__nera')), 'no build placeholders');
    // The member page's code: a friend's code at joining, the newsletter switch, the tier box.
    assert.ok(zipText(file, 'Draugo kodas \\(nebūtina\\)'), 'friend code box');
    assert.ok(zipText(file, '/api/me/newsletter'), 'newsletter switch');
    assert.ok(zipText(file, 'Narystės lygis'), 'tier box');
  }
});

test('every member API call in the rebuilt pages has a PHP route', () => {
  const routes = read('client-runtime-adapters/overlays/php/almachaab-app/routes.php').toString();
  const used = py(`import zipfile,re
z=zipfile.ZipFile('client-runtime-adapters/php-member-pages/public_html.zip')
s=set()
for n in z.namelist():
  if n.endswith('.js'):s|=set(re.findall(r'"(/api/me/[a-z/-]+)',z.read(n).decode('utf8','ignore')))
print('\\n'.join(sorted(s)))`).trim().split(/\r?\n/); // Revision 2026-11-04: Python prints CRLF on Windows.
  assert.ok(used.length >= 5);
  for (const u of used) assert.ok(routes.includes(`'#^${u}$#'`), `PHP route for ${u}`);
});

test('the PHP kit declares the member page capabilities only now that the page is built and checked', () => {
  const caps = JSON.parse(read('client-runtime-adapters/kit-capabilities.json')).runtimes;
  for (const c of ['member_page_tiers', 'member_page_referrals', 'member_page_newsletter']) assert.ok(caps.php.includes(c) && caps.node.includes(c), c);
  const browser = read('tests/client-runtime/php-member-page-browser.mjs').toString();
  for (const s of ["devices['Pixel 7']", 'width: 1280', 'Draugo kodas priimtas', 'Pakviesta: 1 · apdovanota: 1', "isChecked()", "'pageerror'"]) assert.ok(browser.includes(s), s);
});

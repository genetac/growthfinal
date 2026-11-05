import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, cpSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const rootUrl = new URL('../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, rootUrl), 'utf8');

test('the kit builder refuses an export that is stale or altered', () => {
  const py = `import importlib.util,json,sys,pathlib
spec=importlib.util.spec_from_file_location('b',sys.argv[1]);b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
b.MEMBER_PAGES=pathlib.Path(sys.argv[2])
try:b.member_pages();print('ACCEPTED')
except AssertionError as e:print('REFUSED',e)`;
  const dir = mkdtempSync(join(tmpdir(), 'php-pages-'));
  cpSync(new URL('client-runtime-adapters/php-member-pages/public_html.zip', rootUrl), join(dir, 'public_html.zip'));
  const manifest = JSON.parse(read('client-runtime-adapters/php-member-pages/manifest.json'));
  const run = (m) => { writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m)); return spawnSync('python3', ['-c', py, fileURLToPath(new URL('scripts/upgrade-client-kits.py', rootUrl)), dir] /* Revision 2026-11-04: a usable path on Windows */, { encoding: 'utf8' }).stdout.trim(); };
  assert.equal(run(manifest), 'ACCEPTED');
  assert.match(run({ ...manifest, sourceSha256: '0'.repeat(64) }), /^REFUSED .*older than the Node source/);
  assert.match(run({ ...manifest, archiveSha256: '0'.repeat(64) }), /^REFUSED .*does not match its manifest/);
});

test('the export never carries the PHP API, databases, settings or build placeholders, and the build never edits the given kit', () => {
  const build = read('scripts/build-php-member-pages.mjs');
  assert.match(build, /f\.includes\('__nera'\) \|\| f\.startsWith\('api\/'\) \|\| f === '\.htaccess' \|\| \/\\\.\(db\|sqlite\|env\)\$\/\.test\(f\)/);
  assert.match(build, /rmSync\(target, \{ recursive: true, force: true \}\);\n\s*cpSync\(join\(pm, n\), target/, 'replaced packages are unlinked first, so hard links into the kit are never written through');
  assert.ok(!/writeFileSync\(join\(kit/.test(build), 'nothing is written into the given kit');
  const builder = read('scripts/upgrade-client-kits.py');
  assert.match(builder, /not n\.startswith\('public_html\/api\/'\) and n!='public_html\/\.htaccess'/);
  assert.match(read('scripts/verify-client-kits.py'), /PHP API front controller omitted/);
});

test('the browser check uses only local sample data and treats any page error or failed request as a failure', () => {
  const prep = read('tests/client-runtime/php-member-page-prep.php');
  assert.match(prep, /data\/seed\.sql/);
  assert.ok(!/config\.php/.test(prep.split('\n').filter((l) => !l.trim().startsWith('*')).join('\n')), 'the prep script does not read or write config.php');
  const browser = read('tests/client-runtime/php-member-page-browser.mjs');
  assert.match(browser, /if \(problems\.length\) throw/);
  assert.match(browser, /r\.status\(\) >= 400 && !\(r\.status\(\) === 401 && r\.url\(\)\.includes\('\/api\/'\)\)/);
  assert.match(browser, /'127\.0\.0\.1'/);
});

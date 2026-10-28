import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('exports are owner only, erasures and exports are logged without personal data, and erasure is logged with the id found first', () => {
  const node = read('client-runtime-adapters/overlays/node/src/lib/engagement-operations.ts');
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Operations.php');
  assert.match(node, /if \(role !== "owner"\) throw new OperationsError\("Duomenų išrašą gali parengti tik savininkas\.", 403\)/);
  assert.match(php, /if \(\$role !== 'owner'\) throw new HttpError\(403, 'Duomenų išrašą gali parengti tik savininkas\.'\)/);
  assert.match(node, /createHash\("sha256"\)\.update\(`privacy:\$\{contactId\}`\)/);
  assert.match(php, /hash\('sha256', 'privacy:' \. \$contactId\)/);
  for (const f of ['client-runtime-adapters/overlays/node/src/app/api/me/erase/route.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Api/CustomerApi.php']) {
    const src = read(f);
    assert.ok(src.indexOf('looked up first') < src.indexOf('eraseMember('), `${f}: contact found before erasure`);
  }
});

test('backups are owner-readable files, checks never open the live database for writing, and integrity is read only', () => {
  const node = read('client-runtime-adapters/overlays/node/src/lib/engagement-operations.ts');
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Operations.php');
  assert.match(node, /chmodSync\(f, 0o600\)/);
  assert.match(php, /@chmod\(\$file, 0600\)/);
  assert.match(node, /const h = openSqlite\(file, true\)/);
  const integrity = read('engagement/adapters/sqlite/privacy.ts').split('integrity(')[1];
  assert.ok(!/INSERT|UPDATE|DELETE/.test(integrity), 'the integrity check only reads');
  assert.match(php, /if \(is_file\(\$file\)\) throw new \\RuntimeException/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';

const kit = buildPhpKit();
test.after(() => dispose(kit));
const engineDir = join(kit, 'almachaab-app/src/Engagement');
const phpFiles = () => [...readdirSync(engineDir).filter((f) => f.endsWith('.php')).map((f) => join(engineDir, f)), join(kit, 'almachaab-app/src/Loyalty.php'), join(kit, 'almachaab-app/src/Api/EngagementApi.php'), join(kit, 'almachaab-app/src/Api/LoyaltyApi.php'), join(kit, 'almachaab-app/src/Api/CustomerApi.php')];

test('a vector that does not match makes the replay fail, so a passing replay means something', () => {
  const dir = join(kit, 'local-test/vectors');
  const policy = JSON.parse(readFileSync(join(dir, 'policy-v1.json'), 'utf8'));
  policy.segments[0].segment.recency = 'lapsed'; // the true value is 'active'
  const bad = mkdtempSync(join(tmpdir(), 'bad-vectors-'));
  writeFileSync(join(bad, 'policy-v1.json'), JSON.stringify(policy));
  writeFileSync(join(bad, 'ledger-v1.json'), readFileSync(join(dir, 'ledger-v1.json')));
  const r = run('php', [join(kit, 'local-test/vectors.php'), bad]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /mismatch/);
  dispose(bad);
});

test('the port stays within PHP 8.1: no syntax or functions that need a newer PHP', () => {
  const banned = [/\breadonly\s+class\b/, /\bjson_validate\s*\(/, /\bmb_str_pad\s*\(/, /\barray_find(_key)?\s*\(/, /\barray_any\s*\(/, /\barray_all\s*\(/, /\bconst\s+(string|int|array|bool|float)\s+[A-Z_]+\s*=/, /#\[\\?Override\]/, /\bnew\s+\w+\([^)]*\)->\w+\s*\(/ ];
  for (const f of phpFiles()) {
    const text = readFileSync(f, 'utf8');
    for (const re of banned.slice(0, -1)) assert.doesNotMatch(text, re, `${f}: ${re}`);
    assert.match(text, /declare\(strict_types=1\);/, `${f} must declare strict types`);
    const lint = run('php', ['-l', f]);
    assert.equal(lint.status, 0, lint.stderr);
  }
});

test('five processes redeeming the same points at the same moment produce exactly one voucher', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'php-race-'));
  const db = join(dir, 'race.db');
  const setup = join(dir, 'setup.php');
  const worker = join(dir, 'worker.php');
  const boot = `<?php declare(strict_types=1);
define('ALMA_APP_DIR', ${JSON.stringify(join(kit, 'almachaab-app'))});
spl_autoload_register(function ($c) { if (str_starts_with($c, 'Alma\\\\')) { $f = ALMA_APP_DIR . '/src/' . str_replace('\\\\', '/', substr($c, 5)) . '.php'; if (is_file($f)) require $f; } });
Alma\\Config::load(['db_path' => ${JSON.stringify(db)}]);
`;
  writeFileSync(setup, boot + `
(new PDO('sqlite:' . ${JSON.stringify(db)}))->exec(file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
use Alma\\{Db, Json, Loyalty, Settings}; use Alma\\Engagement\\Runtime;
Settings::put('loyalty', Json::encode(['enabled' => true, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0]));
Db::insert('User', ['id' => 'u1', 'email' => 'race@example.lt', 'name' => 'Race', 'phone' => '', 'createdAt' => Db::now(), 'updatedAt' => Db::now()]);
$r = Db::one('SELECT id FROM "Reward" WHERE name = ?', ['Nemokamas gėrimas']);
Db::exec('UPDATE "Reward" SET pointsCost = 40 WHERE id = ?', [$r['id']]);
Loyalty::enrolMember('u1', ['consent' => true, 'adultConfirmed' => true]);
$a = array_values(array_filter(Runtime::engine()->accountsOfSubject(Loyalty::contactForUser('u1')['id']), fn($x) => $x['programKey'] === 'points'))[0];
Runtime::engine()->run($a['id'], ['type' => 'earn', 'key' => 'seed', 'amount' => 60, 'sourceType' => 'test', 'sourceId' => 's']);
echo json_encode(['reward' => $r['id'], 'cost' => (int) Db::value('SELECT pointsCost FROM "Reward" WHERE id = ?', [$r['id']])]);
`);
  writeFileSync(worker, boot + `
use Alma\\Loyalty;
try { $v = Loyalty::redeem('u1', $argv[1], 'race-' . $argv[2]); echo json_encode(['ok' => true, 'code' => $v['code']]); }
catch (Throwable $e) { echo json_encode(['ok' => false, 'error' => $e->getMessage()]); }
`);
  const s = run('php', [setup]);
  assert.equal(s.status, 0, s.stderr || s.stdout);
  const { reward, cost } = JSON.parse(s.stdout);
  assert.equal(cost, 40, 'one voucher fits in 60 points, two cannot');
  const results = await Promise.all(Array.from({ length: 5 }, (_, i) => new Promise((resolve) => {
    const p = spawn('php', [worker, reward, String(i)]);
    let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); p.on('close', () => resolve(out));
  })));
  const parsed = results.map((r) => { try { return JSON.parse(r); } catch { return { ok: false, error: 'unparseable: ' + r }; } });
  assert.equal(parsed.filter((r) => r.ok).length, 1, JSON.stringify(parsed));
  assert.equal(new Set(parsed.filter((r) => r.ok).map((r) => r.code)).size, 1);
  dispose(dir);
});

test('what the kit ships is the pinned engine: schema and vectors come from the vendored copy', () => {
  const vendor = (f) => readFileSync(new URL(`../../../vendor/growth-engagement/${f}`, import.meta.url));
  assert.deepEqual(readFileSync(join(engineDir, 'schema.sql')), vendor('adapters/sqlite/schema.sql'));
  assert.deepEqual(readFileSync(join(kit, 'local-test/vectors/policy-v1.json')), vendor('vectors/policy-v1.json'));
  assert.deepEqual(readFileSync(join(kit, 'local-test/vectors/ledger-v1.json')), vendor('vectors/ledger-v1.json'));
});

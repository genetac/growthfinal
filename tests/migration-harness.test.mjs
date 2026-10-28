/*
 * tests/migration-harness.test.mjs — B0 fix §C.5.6.
 *
 * Asserts that migration-harness.js's runMigrations(), createSnapshot(),
 * and runDiagnostics() functions work correctly:
 *   - runMigrations applies a chain of migration functions to an array of records
 *   - createSnapshot produces a stable JSON string
 *   - runDiagnostics reports ok: true when all canonical record factories exist
 *
 * Run: node tests/migration-harness.test.mjs
 */
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const { runMigrations, createSnapshot, runDiagnostics, validateCanonicalRecord } = await import(pathToFileURL(join(root, 'migration-harness.js')).href);

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// --- runMigrations: applies a single migration ---
const input1 = [{ value: 1 }, { value: 2 }];
const migrate1 = (record) => ({ ...record, migrated: true });
const output1 = runMigrations(input1, [migrate1]);
ok('runMigrations applies single migration', output1.length === 2 && output1[0].migrated === true && output1[1].migrated === true);
ok('runMigrations preserves original fields', output1[0].value === 1 && output1[1].value === 2);

// --- runMigrations: applies a chain of migrations in order ---
const input2 = [{ count: 0 }];
const migrations2 = [
  (r) => ({ ...r, count: r.count + 1 }),
  (r) => ({ ...r, count: r.count + 10 }),
  (r) => ({ ...r, label: `final-${r.count}` })
];
const output2 = runMigrations(input2, migrations2);
ok('runMigrations applies chain in order (count = 11)', output2[0].count === 11);
ok('runMigrations chain sees prior mutations', output2[0].label === 'final-11');

// --- runMigrations: empty input ---
ok('runMigrations handles empty input', runMigrations([], []).length === 0);
ok('runMigrations handles null input', runMigrations(null, []).length === 0);
ok('runMigrations handles undefined input', runMigrations(undefined, []).length === 0);

// --- runMigrations: empty migration chain ---
const input3 = [{ value: 'preserved' }];
const output3 = runMigrations(input3, []);
ok('runMigrations with empty chain preserves records', output3.length === 1 && output3[0].value === 'preserved');

// --- createSnapshot: produces a stable JSON string ---
const snap1 = createSnapshot({ foo: 'bar', nested: { value: 42 } });
ok('createSnapshot returns a string', typeof snap1 === 'string');
ok('createSnapshot produces valid JSON', (() => { try { JSON.parse(snap1); return true; } catch (_) { return false; } })());
ok('createSnapshot includes input fields', snap1.includes('"foo"') && snap1.includes('"bar"') && snap1.includes('"value"') && snap1.includes('42'));

// --- createSnapshot: same input produces same output (stable) ---
const snap2 = createSnapshot({ foo: 'bar', nested: { value: 42 } });
ok('createSnapshot is stable (same input → same output)', snap1 === snap2);

// --- createSnapshot: empty input ---
const snap3 = createSnapshot();
ok('createSnapshot handles undefined input', typeof snap3 === 'string');

// --- runDiagnostics: reports ok when factories exist ---
const diag = runDiagnostics();
ok('runDiagnostics returns an object', typeof diag === 'object' && diag !== null);
ok('runDiagnostics has ok field', typeof diag.ok === 'boolean');
ok('runDiagnostics has timestamp', typeof diag.timestamp === 'string' && diag.timestamp.endsWith('Z'));
ok('runDiagnostics has failures array', Array.isArray(diag.failures));
ok('runDiagnostics has canonicalModels field', typeof diag.canonicalModels === 'boolean');
ok('runDiagnostics has migrations field', typeof diag.migrations === 'boolean');
// The canonical-models.js should provide all factories, so this should pass.
ok('runDiagnostics reports ok: true (all factories exist)', diag.ok === true);
ok('runDiagnostics reports canonicalModels: true', diag.canonicalModels === true);
ok('runDiagnostics reports migrations: true', diag.migrations === true);

// --- validateCanonicalRecord is re-exported ---
ok('validateCanonicalRecord is re-exported', typeof validateCanonicalRecord === 'function');

console.log(`tests/migration-harness.test.mjs — ${passed} assertions passed.`);

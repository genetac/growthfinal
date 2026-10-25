import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

const evidenceRegistry = await import(pathToFileURL(path.join(ROOT, 'lib/evidence-field-registry.ts')).href);

// Evidence field semantics are explicit and UNKNOWN fields remain visible/unclassified.
{
  const rating = evidenceRegistry.evidenceFieldPolicy('local.rating');
  assert.equal(rating.family, 'local-reputation');
  assert.equal(rating.aiInferenceCanResolveFact, false);
  const legal = evidenceRegistry.evidenceFieldPolicy('identity.companyCode');
  assert.equal(legal.family, 'legal-identity');
  const unknown = evidenceRegistry.evidenceFieldPolicy('future.new.field');
  assert.equal(unknown.family, 'generic');
  const oldRating = evidenceRegistry.evaluateEvidenceFreshness({ field: 'local.rating', observedAt: '2026-01-01T00:00:00.000Z', now: Date.parse('2026-09-14T00:00:00.000Z') });
  assert.equal(oldRating.state, 'STALE');
  const verification = evidenceRegistry.evaluateEvidenceFreshness({ field: 'verification.observation', observedAt: '2024-01-01T00:00:00.000Z', now: Date.parse('2026-09-14T00:00:00.000Z') });
  assert.equal(verification.state, 'NO_EXPIRY');
}

// Canonical execution receipts and RC34 compatibility receipts must not share a physical table.
{
  const schema = fs.readFileSync(path.join(ROOT, 'db/schema.ts'), 'utf8');
  assert.match(schema, /export const verificationReceipts = sqliteTable\(\s*"verification_receipts"/s);
  assert.match(schema, /export const rc34VerificationReceipts = sqliteTable\("rc34_verification_receipts"/);
  assert.doesNotMatch(schema, /export const rc34VerificationReceipts = sqliteTable\("verification_receipts"/);
  const migration53 = fs.readFileSync(path.join(ROOT, 'drizzle/0053_rc34_competitive_intelligence.sql'), 'utf8');
  assert.match(migration53, /CREATE TABLE IF NOT EXISTS rc34_verification_receipts/);
  assert.match(migration53, /ON rc34_verification_receipts \(business_id, verify_run_id\)/);
  const migration65 = fs.readFileSync(path.join(ROOT, 'drizzle/0065_verification_receipt_schema_convergence.sql'), 'utf8');
  assert.match(migration65, /CREATE TABLE IF NOT EXISTS rc34_verification_receipts/);
}

// Targeted fresh migration execution proves the two receipt shapes can coexist.
{
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE execution_workflows (id text PRIMARY KEY)');
  for (const rel of [
    'drizzle/0026_formal_verification_receipts.sql',
    'drizzle/0053_rc34_competitive_intelligence.sql',
    'drizzle/0065_verification_receipt_schema_convergence.sql',
  ]) db.exec(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  const formal = db.prepare('PRAGMA table_info(verification_receipts)').all().map((row) => row.name);
  const legacy = db.prepare('PRAGMA table_info(rc34_verification_receipts)').all().map((row) => row.name);
  assert.ok(formal.includes('workflow_id'));
  assert.ok(!formal.includes('verify_run_id'));
  assert.ok(legacy.includes('verify_run_id'));
  assert.ok(!legacy.includes('workflow_id'));
  db.close();
}

// Canonical-state documentation exists and declares current precedence.
{
  const canonical = fs.readFileSync(path.join(ROOT, 'docs/current/CANONICAL-STATE.md'), 'utf8');
  assert.match(canonical, /Read this file first/i);
  assert.match(canonical, /CSI-15/);
  assert.match(canonical, /rc34_verification_receipts/);
}

// Source Reach carries governance metadata on every normalized observation and blocks disallowed purpose.
await import(pathToFileURL(path.join(ROOT, 'scout-oil-ledger.js')).href);
await import(pathToFileURL(path.join(ROOT, 'scout-source-reach.js')).href);
{
  const api = globalThis.ScoutSourceReachV3700;
  assert.ok(api);
  assert.ok(api.SOURCE_PURPOSES.includes('business-intelligence'));
  const collections = new Map();
  const rows = (name) => collections.get(name) || [];
  const store = {
    put(name, row) {
      const list = rows(name).filter((item) => item.id !== row.id);
      list.push(structuredClone(row));
      collections.set(name, list);
      return row;
    },
    get(name, id) { return rows(name).find((row) => row.id === id) || null; },
    list(name, filter) { const all = rows(name); return typeof filter === 'function' ? all.filter(filter) : [...all]; },
  };
  const ledger = { append() {} };
  const registry = api.createRegistry();
  registry.register({
    id: 'web.test', source: 'web', capabilities: ['READ'], reliability: 0.9, costClass: 'FREE', freshnessClass: 'LIVE',
    probe: () => ({ status: 'HEALTHY', authState: 'READY', availableCapabilities: ['READ'], latencyMs: 1 }),
    read: () => [{ sourceUrl: 'https://example.com/', value: 'ok' }],
    normalize: () => [{ subject: 'business:test', predicate: 'website.title', value: 'Example', extractionMethod: 'dom', extractionConfidence: 0.95, readDepth: 'summary' }],
    governance: { allowedPurpose: ['business-intelligence'], storagePolicy: 'normalized-observation', redistributionPolicy: 'derived-only', customerVisibility: 'summary-only' },
  });
  const sourceReach = api.createSourceReach({ registry, store, ledger, idFactory: (prefix) => `${prefix}_1`, now: () => Date.parse('2026-09-14T00:00:00.000Z') });
  const ok = sourceReach.fetch({ workspaceId: 'ws_1', capability: 'READ', source: 'web', purpose: 'business-intelligence' });
  assert.equal(ok.status, 'OK');
  assert.equal(ok.observations.length, 1);
  assert.deepEqual(ok.observations[0].allowedPurpose, ['business-intelligence']);
  assert.equal(ok.observations[0].storagePolicy, 'normalized-observation');
  assert.equal(ok.observations[0].redistributionPolicy, 'derived-only');
  assert.equal(ok.observations[0].customerVisibility, 'summary-only');
  const denied = sourceReach.fetch({ workspaceId: 'ws_1', capability: 'READ', source: 'web', purpose: 'customer-reporting' });
  assert.equal(denied.status, 'FAILED');
  assert.equal(denied.errorClass, 'POLICY_DENIAL');
}

console.log('Canonical convergence v1: PASS');

/* ESM migration/diagnostic helper. Durable snapshot storage belongs to Phase A.2. */
import { CANONICAL_RECORD_TYPES, stableStringify, validateCanonicalRecord } from './contracts/canonical-contracts.js';
import { Records } from './canonical-models.js';

export function runMigrations(records = [], migrations = []) {
  return (Array.isArray(records) ? records : []).map((record) => (migrations || []).reduce((next, migrate) => migrate({ ...next }), { ...record }));
}

export function createSnapshot(state = {}) {
  return stableStringify(state);
}

export function runDiagnostics() {
  const failures = [];
  let canonicalModels = true;
  for (const type of CANONICAL_RECORD_TYPES) {
    const factory = Records[type];
    if (typeof factory !== 'function') {
      canonicalModels = false;
      failures.push(`Missing factory for ${type}.`);
    }
  }
  const migrationSmoke = runMigrations([{ value: 1 }], [(record) => ({ ...record, migrated: true })]);
  const migrations = Boolean(migrationSmoke[0]?.migrated);
  if (!migrations) failures.push('Migration chain did not apply.');
  return { ok: failures.length === 0, timestamp: new Date().toISOString(), failures, canonicalModels, migrations };
}

export { validateCanonicalRecord };

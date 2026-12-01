/**
 * Vault key rotation across every stored encrypted column.
 *
 * `vaultRotationStatus` counts stored values per key id (no secrets leave the
 * function). `rotateStoredCredentials` re-encrypts values that are not on the
 * current key, one compare-and-swap UPDATE per value, so a value changed by
 * someone else in the meantime is left alone and picked up by the next run.
 *
 * Customer project-status links are issued tokens, not stored values: links
 * issued under a retired key keep working while that key stays in
 * GROWTH_OS_CREDENTIAL_ENCRYPTION_PREVIOUS_KEYS, and are re-issued on renewal.
 */
import { credentialKeyId, rotateCredential, vaultKeyRing } from './credential-vault';

export type VaultColumn = { table: string; key: string; column: string };

export const VAULT_COLUMNS: readonly VaultColumn[] = Object.freeze([
  { table: 'workspace_outreach_email_connections', key: 'workspace_id', column: 'access_token_encrypted' },
  { table: 'workspace_outreach_email_connections', key: 'workspace_id', column: 'refresh_token_encrypted' },
  { table: 'workspace_integration_credentials', key: 'id', column: 'secret_encrypted' },
  { table: 'ai_provider_connections', key: 'id', column: 'secret_encrypted' },
  { table: 'ai_router_routes', key: 'id', column: 'secret_encrypted' },
  { table: 'provider_connections', key: 'id', column: 'access_token_encrypted' },
  { table: 'provider_connections', key: 'id', column: 'refresh_token_encrypted' },
  { table: 'webhook_subscriptions', key: 'id', column: 'secret_encrypted' },
]);

type RotationDb = {
  prepare(query: string): { bind(...args: unknown[]): { all<T>(): Promise<{ results: T[] }>; run(): Promise<{ meta?: { changes?: number } }> } };
};

const IDENTIFIER = /^[a-z_]+$/;
function assertColumn(spec: VaultColumn) {
  if (![spec.table, spec.key, spec.column].every(name => IDENTIFIER.test(name))) throw new Error('Invalid vault column.');
}

export async function vaultRotationStatus(db: RotationDb) {
  const ring = await vaultKeyRing();
  const byKey: Record<string, number> = {};
  let unreadable = 0;
  for (const spec of VAULT_COLUMNS) {
    assertColumn(spec);
    const { results } = await db.prepare(`SELECT ${spec.column} AS value FROM ${spec.table} WHERE ${spec.column} <> ''`).bind().all<{ value: string }>();
    for (const row of results) {
      const id = credentialKeyId(String(row.value || ''));
      if (!id) unreadable += 1;
      else byKey[id] = (byKey[id] || 0) + 1;
    }
  }
  const pending = Object.entries(byKey).filter(([id]) => id !== ring.current).reduce((sum, [, n]) => sum + n, 0);
  return { currentKey: ring.current, previousKeys: ring.previous, valuesByKey: byKey, pending, unreadable };
}

export async function rotateStoredCredentials(db: RotationDb, options: { limit?: number } = {}) {
  const limit = Math.max(1, Math.min(500, options.limit || 200));
  const ring = await vaultKeyRing();
  let rotated = 0, skipped = 0, failed = 0;
  for (const spec of VAULT_COLUMNS) {
    assertColumn(spec);
    if (rotated + failed >= limit) break;
    const { results } = await db.prepare(`SELECT ${spec.key} AS id, ${spec.column} AS value FROM ${spec.table} WHERE ${spec.column} <> ''`).bind().all<{ id: string; value: string }>();
    for (const row of results) {
      if (rotated + failed >= limit) break;
      if (credentialKeyId(row.value) === ring.current) continue;
      try {
        const next = await rotateCredential(row.value);
        const result = await db.prepare(`UPDATE ${spec.table} SET ${spec.column} = ? WHERE ${spec.key} = ? AND ${spec.column} = ?`).bind(next, row.id, row.value).run();
        if (Number(result?.meta?.changes ?? 1) === 1) rotated += 1; else skipped += 1;
      } catch {
        // A value under a key that is no longer configured cannot be rotated; it is reported, never cleared.
        failed += 1;
      }
    }
  }
  return { currentKey: ring.current, rotated, skipped, failed };
}

import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { configureTestDb } from './helpers/stub-db.mjs';
import { createD1Shim } from './helpers/d1-shim.mjs';
import { registerHooks } from 'node:module';
// Resolve the real Next package entry as Node ESM requires its .js suffix;
// Vite handles the source repository's conventional next/server import.
registerHooks({ resolve(specifier, context, next) { return next(specifier === 'next/server' ? 'next/server.js' : specifier, context); } });
const shim = createD1Shim();
for (const name of readdirSync(new URL('../drizzle/', import.meta.url)).filter(f => f.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../drizzle/' + name, import.meta.url), 'utf8'));
configureTestDb(shim);
const route = await import('../app/api/research-requests/route.ts');
const { ensureWorkspaceIdentity } = await import('../lib/product-data.ts');
const post = (body, headers = {}) => route.POST(new Request('http://localhost/api/research-requests', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
process.env.GROWTH_OS_LOCAL_OWNER_EMAIL = 'api-fixture@growth-os.local';
process.env.GROWTH_OS_REQUIRE_AUTH = 'false';

test('actual API pins the actor to trusted identity rather than spoofable client headers', async () => {
  const response = await post({ operation: 'create', id: 'api_request_owner', business: 'Synthetic API' }, { 'oai-authenticated-user-email': 'spoofed@example.com', 'oai-authenticated-user-full-name': 'Spoofed name' });
  assert.equal(response.status, 200); const value = await response.json();
  assert.equal(value.request.created_by, 'api-fixture@growth-os.local');
  assert.equal(value.request.identity_state, 'unconfirmed'); assert.equal(value.request.jobs.length, 0);
});
test('actual API rejects unauthenticated requests when strict authentication is required', async () => {
  process.env.GROWTH_OS_REQUIRE_AUTH = 'true';
  try {
    const response = await post({ operation: 'create', id: 'api_request_spoofed', business: 'Synthetic API' }, { 'oai-authenticated-user-email': 'api-fixture@growth-os.local' });
    assert.equal(response.status, 400); assert.match((await response.json()).error, /Authentication is required/);
  } finally { process.env.GROWTH_OS_REQUIRE_AUTH = 'false'; }
});
test('actual API enforces viewer permission and refuses workspace-wide observations to scoped members', async () => {
  const workspace = await ensureWorkspaceIdentity('api-fixture@growth-os.local');
  const at = new Date().toISOString();
  shim.sqlite.prepare("INSERT INTO workspace_members(id,workspace_id,email,role,business_scope_json,status,invited_by,created_at,updated_at) VALUES(?,?,?,'viewer','[\"*\"]','active','test',?,?)").run('api_viewer', workspace.id, 'viewer@example.com', at, at);
  process.env.GROWTH_OS_LOCAL_OWNER_EMAIL = 'viewer@example.com';
  try {
    const response = await post({ operation: 'create', id: 'api_request_viewer', business: 'Synthetic API' });
    assert.equal(response.status, 400); assert.match((await response.json()).error, /read-only/);
    shim.sqlite.prepare("UPDATE workspace_members SET role='admin',business_scope_json='[\"assigned-business\"]' WHERE id='api_viewer'").run();
    const read = await route.GET(new Request('http://localhost/api/research-requests'));
    assert.equal(read.status, 400); assert.match((await read.json()).error, /workspace-wide permission/);
  } finally { process.env.GROWTH_OS_LOCAL_OWNER_EMAIL = 'api-fixture@growth-os.local'; }
});

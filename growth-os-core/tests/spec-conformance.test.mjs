import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANONICAL_EVIDENCE_STATES } from '../packages/contracts/runtime.mjs';
import { CANONICAL_EVENTS, LEGACY_EVENT_ALIASES } from '../packages/event-system/runtime.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('master specification is the retained source of truth', () => {
  const spec = read('docs/MASTER_SOFTWARE_SPECIFICATION.md');
  assert.match(spec, /Document ID: SPEC-USEO-2025-001/);
  assert.match(spec, /Architecture: Extension \+ Dashboard \+ SaaS/);
  assert.match(spec, /## 23\. Metric Truth Policy/);
});

test('canonical metric truth states exactly match the specification', () => {
  assert.deepEqual([...CANONICAL_EVIDENCE_STATES].sort(), ['calculated','measured','not-measured','observed']);
});

test('canonical events and compatibility aliases are present', () => {
  for (const name of ['lead.captured','evidence.captured','evidence.bundle_locked','analysis.local_completed','final_review.requested','final_review.completed','approved_fact.approved','artifact.created','provider_query.completed','audit.recorded']) assert.ok(CANONICAL_EVENTS[name], name);
  assert.equal(Object.keys(LEGACY_EVENT_ALIASES).length, 15);
});

test('four architectural surfaces and adapters exist', () => {
  for (const relative of ['packages/core-engine/runtime.mjs','packages/chrome-adapter/src/index.ts','apps/dashboard/src/app/page.tsx','packages/saas/src/index.ts','packages/storage-adapters/src/index.ts']) assert.ok(fs.existsSync(path.join(root, relative)), relative);
});

test('specification REST surface is implemented by local inspection adapter', () => {
  const api = read('apps/local-cloud/spec-api.mjs');
  for (const route of ['/api/businesses','/api/scans','/api/ai/generate','/api/ai/jobs','/api/reviews/','/api/content-plan/','/api/competitors/analyze','/api/settings']) assert.ok(api.includes(route), route);
});

test('dashboard navigation and mobile inspection surfaces match product modules', () => {
  const shell = read('apps/dashboard/src/components/app-shell.tsx');
  for (const label of ['Scan','Dossiers','Controls']) assert.ok(shell.includes(label), label);
  const mobile = read('../app/mobile-operator-workspace.tsx');
  for (const view of ['Control','Evidence','AI','Business']) assert.ok(mobile.includes(`label: "${view}"`), view);
  const pwa = JSON.parse(read('../public/mobile.webmanifest'));
  assert.equal(pwa.start_url, '/mobile');
});

test('Prisma target schema includes the specification core tables and tenant scope', () => {
  const prisma = read('infra/prisma/schema.prisma');
  for (const model of ['Tenant','User','Business','Scan','Evidence','EvidenceBundle','Finding','Task','AIGeneration','Artifact','Review','Workflow']) assert.match(prisma, new RegExp(`model ${model}\\b`));
  assert.match(prisma, /tenantId/);
  assert.ok(fs.existsSync(path.join(root, 'infra/postgres/rls.sql')));
});

test('extension release manifest is clean', () => {
  const manifest = JSON.parse(read('../manifest.json'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(String(manifest.description || '').length <= 132);
  assert.equal(Object.hasOwn(manifest, '_key_purpose_note'), false);
  assert.equal(String(manifest.privacy_policy_url || '').includes('placeholder'), false);
});

test('security controls are visible in the local adapter', () => {
  const server = read('apps/local-cloud/server.mjs');
  for (const marker of ['scryptSync','timingSafeEqual','rateLimit','allowedOrigins','content-security-policy','validateWorkspaceSnapshot']) assert.ok(server.includes(marker), marker);
});

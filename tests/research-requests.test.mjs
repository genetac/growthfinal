import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { configureTestDb } from './helpers/stub-db.mjs';
import { createD1Shim } from './helpers/d1-shim.mjs';
let interruptQueue = false;
const shim = createD1Shim({ enforceD1Limits: true, failOn: ({ sql }) => interruptQueue && /INSERT OR IGNORE INTO research_jobs\(/.test(sql) });
for (const name of readdirSync(new URL('../drizzle/', import.meta.url)).filter(f => f.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../drizzle/' + name, import.meta.url), 'utf8'));
configureTestDb(shim);
const workflow = await import('../lib/research-requests.ts');
const { researchRequestSchema } = await import('../db/research-request-schema.ts');
const { runScan, runProductAction, createBusiness, importExtensionResult } = await import('../lib/product-data.ts');
const row = (key, website = '') => ({ name: 'Synthetic Branch', address: 'Fixture Street ' + key, placeId: key, mapsUrl: 'https://www.google.com/maps/place/' + key, website, observedAt: '2026-10-19T00:00:00.000Z' });
async function setup(key, website = '') {
  const owner = key + '@growth-os.local', id = 'request_' + key;
  await workflow.createResearchRequest(owner, owner, { id, business: 'Synthetic Branch', city: 'Hint City', country: 'Hint Country' });
  const saved = await workflow.captureResearchCandidates(owner, owner, id, [row(key, website)]);
  await workflow.selectResearchCandidate(owner, owner, id, saved.candidates[0].id);
  return { owner, id, businessId: saved.candidates[0].id };
}
const count = (table, id) => shim.sqlite.prepare(`SELECT COUNT(*) n FROM ${table} WHERE request_id=?`).get(id).n;

test('additive migration exactly matches runtime schema', () => assert.equal(readFileSync(new URL('../drizzle/0068_research_requests.sql', import.meta.url), 'utf8'), researchRequestSchema));
test('query/capture/edit/select never confirms; query hints are not observed fields', async () => {
  const { owner, id, businessId } = await setup('unconfirmed');
  const current = (await workflow.researchSnapshot(owner, id))[0];
  assert.equal(current.identity_state, 'unconfirmed'); assert.equal(count('research_jobs', id), 0);
  assert.equal(current.candidates[0].observation.city, '');
  assert.equal(current.candidates[0].observation.websiteVerification, 'unknown');
  await assert.rejects(workflow.processResearchJob(owner, id), /confirmation/);
  await assert.rejects(runScan(owner, owner, businessId), /Confirm/);
});
test('confirmation without a website queues exactly once across double-clicks and lost acknowledgements', async () => {
  const { owner, id, businessId } = await setup('idempotent');
  await Promise.all([workflow.confirmResearchIdentity(owner, 'operator-one', id, businessId, 1), workflow.confirmResearchIdentity(owner, 'operator-two', id, businessId, 1)]);
  await workflow.confirmResearchIdentity(owner, 'retry-after-lost-response', id, businessId, 1);
  const current = (await workflow.researchSnapshot(owner, id))[0];
  assert.equal(count('research_jobs', id), 1); assert.equal(current.identity_state, 'confirmed');
  assert.ok(['operator-one', 'operator-two'].includes(current.confirmed_by));
  assert.equal(current.events.filter(e => e.event_type === 'identity-confirmed').length, 1);
  assert.equal(shim.sqlite.prepare("SELECT COUNT(*) n FROM usage_events WHERE business_id=? AND meter='business'").get(businessId).n, 1);
  await runProductAction(owner, owner, 'run-scan', businessId);
  await runProductAction(owner, owner, 'run-scan', businessId);
  assert.equal(count('research_jobs', id), 1, 'legacy Scan actions observe/reuse the server job rather than spawning parallel research');
});
test('interruption between confirmation persistence and queue insertion rolls back; retry recovers', async () => {
  const { owner, id, businessId } = await setup('interrupted');
  interruptQueue = true;
  try { await assert.rejects(workflow.confirmResearchIdentity(owner, owner, id, businessId, 1)); } finally { interruptQueue = false; }
  let current = (await workflow.researchSnapshot(owner, id))[0];
  assert.equal(current.identity_state, 'unconfirmed'); assert.equal(count('research_jobs', id), 0);
  assert.equal(shim.sqlite.prepare('SELECT status FROM businesses WHERE id=?').get(businessId).status, 'pending-approval');
  current = await workflow.confirmResearchIdentity(owner, owner, id, businessId, 1);
  assert.equal(current.jobs.length, 1); assert.equal(current.identity_state, 'confirmed');
});
test('two branch confirmations race to one accepted identity and one job', async () => {
  const { owner, id, businessId } = await setup('race');
  const current = await workflow.captureResearchCandidates(owner, owner, id, [row('race-other')]);
  const other = current.candidates.find(c => c.id !== businessId).id;
  const results = await Promise.allSettled([workflow.confirmResearchIdentity(owner, owner, id, businessId, 1), workflow.confirmResearchIdentity(owner, owner, id, other, 1)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(count('research_jobs', id), 1);
});
test('rejection preserves observation, creates no job and requires a new explicit selection', async () => {
  const { owner, id, businessId } = await setup('reject');
  const current = await workflow.rejectResearchIdentity(owner, owner, id, businessId);
  assert.equal(current.identity_state, 'unconfirmed'); assert.equal(current.candidates[0].decision, 'rejected');
  assert.equal(count('research_jobs', id), 0);
  await assert.rejects(workflow.confirmResearchIdentity(owner, owner, id, businessId, 2), /Select this captured candidate/);
});
test('changing identity invalidates queued work and rejects stale confirmation retries', async () => {
  const { owner, id, businessId } = await setup('change');
  await workflow.confirmResearchIdentity(owner, owner, id, businessId, 1);
  const current = await workflow.rejectResearchIdentity(owner, owner, id);
  assert.equal(current.jobs[0].status, 'cancelled');
  await assert.rejects(workflow.confirmResearchIdentity(owner, owner, id, businessId, 1), /Identity changed/);
  await assert.rejects(workflow.processResearchJob(owner, id), /confirmation/);
});
test('unknown website completes the public profile without inventing measurements or invoking paid providers', async () => {
  const { owner, id, businessId } = await setup('unknown');
  await workflow.confirmResearchIdentity(owner, owner, id, businessId, 1);
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; throw Error('No network expected'); };
  try {
    await Promise.all([workflow.processResearchJob(owner, id), workflow.processResearchJob(owner, id)]);
    const current = (await workflow.researchSnapshot(owner, id))[0];
    assert.equal(current.jobs[0].status, 'completed'); assert.equal(calls, 0);
    assert.match(current.jobs[0].result.missingEvidence, /unknown/);
    assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM scans WHERE business_id=?').get(businessId).n, 1, 'An observed Maps profile is evidence even when the official website is unknown.');
    assert.ok(shim.sqlite.prepare("SELECT id FROM evidence_claims WHERE business_id=? AND field='local.mapsUrl'").get(businessId));
  } finally { globalThis.fetch = original; }
});
test('cross-workspace requests and candidates cannot be confirmed', async () => {
  const { owner, id } = await setup('scope');
  await assert.rejects(workflow.researchSnapshot('other@growth-os.local', id), /not found/);
  await assert.rejects(workflow.confirmResearchIdentity(owner, owner, id, 'foreign_business', 1), /Select this captured candidate/);
});
test('newly added or edited records and Scout-local flags do not grant research authority', async () => {
  const owner = 'manual@growth-os.local';
  const id = await createBusiness(owner, owner, { name: 'Manual', category: 'Fixture', city: 'Fixture City', country: 'Fixture Country' });
  await assert.rejects(runScan(owner, owner, id), /Confirm/);
  await assert.rejects(importExtensionResult(owner, owner, { lead: { ...row('local-flags'), operatorApproved: true, identityLocked: true } }), /explicitly confirm/);
});

test('editing an observation resets persisted selection and preserves source time without creating a job', async () => {
  const { owner, id, businessId } = await setup('edit');
  const edited = await workflow.editResearchObservation(owner, owner, id, businessId, 1, { name: 'Corrected Synthetic', address: 'Corrected Fixture Street' });
  assert.equal(edited.revision, 2); assert.equal(edited.chosen_business_id, '');
  assert.equal(edited.candidates[0].observation.observedAt, '2026-10-19T00:00:00.000Z');
  assert.equal(edited.candidates[0].observation.name, 'Corrected Synthetic');
  assert.equal(count('research_jobs', id), 0);
  await assert.rejects(workflow.confirmResearchIdentity(owner, owner, id, businessId, 2), /Select/);
});
test('expired worker leases resume the same job; a lost completion acknowledgement cannot duplicate its scan', async () => {
  const { owner, id, businessId } = await setup('lease', 'https://synthetic.example/');
  await workflow.confirmResearchIdentity(owner, owner, id, businessId, 1);
  shim.sqlite.prepare("UPDATE research_jobs SET status='running',lease_token='dead-worker',lease_until='2020-01-01T00:00:00.000Z' WHERE request_id=?").run(id);
  const original = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(String(input)); assert.equal(url.hostname, 'synthetic.example', 'paid/provider hosts never called');
    if (url.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /');
    if (url.pathname !== '/') return new Response('Not found', { status: 404 });
    return new Response('<html><head><title>Synthetic Website</title></head><body><h1>Synthetic Website</h1><p>Controlled public source.</p></body></html>', { headers: { 'content-type': 'text/html' } });
  };
  try {
    let current = await workflow.processResearchJob(owner, id);
    assert.equal(current.jobs[0].status, 'partial', JSON.stringify(current.jobs[0].result));
    assert.equal(current.jobs[0].result.planStatus,'action-required','A collection receipt must not hide an unbound plan.');
    const scanId = current.jobs[0].result.scanId; assert.ok(scanId);
    shim.sqlite.prepare("UPDATE research_jobs SET status='running',lease_token='lost-ack-worker',lease_until='2020-01-01T00:00:00.000Z' WHERE request_id=?").run(id);
    current = await workflow.processResearchJob(owner, id);
    assert.equal(current.jobs[0].result.scanId, scanId);
    assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM scans WHERE business_id=?').get(businessId).n, 1);
    assert.equal(count('research_jobs', id), 1);
  } finally { globalThis.fetch = original; }
});
test('an identity change during collection cancels the job and atomically prevents stale evidence writes', async () => {
  const { owner, id, businessId } = await setup('cancel_inflight', 'https://synthetic.example/');
  await workflow.confirmResearchIdentity(owner, owner, id, businessId, 1);
  const original = globalThis.fetch; let changed = false;
  globalThis.fetch = async input => {
    const url = new URL(String(input)); assert.equal(url.hostname, 'synthetic.example');
    if (url.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /');
    if (url.pathname !== '/') return new Response('Not found', { status: 404 });
    if (!changed) { changed = true; await workflow.rejectResearchIdentity(owner, owner, id); }
    return new Response('<html><head><title>Synthetic</title></head><body><h1>Synthetic</h1></body></html>', { headers: { 'content-type': 'text/html' } });
  };
  try {
    const current = await workflow.processResearchJob(owner, id);
    assert.equal(current.jobs[0].status, 'cancelled'); assert.equal(current.identity_state, 'unconfirmed');
    assert.equal(changed, true); assert.match(shim.lastError?.message || '', /research_commit_checks.allowed/);
    assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM scans WHERE business_id=?').get(businessId).n, 0);
    assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM evidence_claims WHERE business_id=?').get(businessId).n, 0);
  } finally { globalThis.fetch = original; }
});

test('discovery cancellation retains observations, rejects late source callbacks and resumes without duplicate records', async () => {
  const { owner, id, businessId } = await setup('cancel_discovery');
  const cancelled = await workflow.cancelResearchDiscovery(owner, owner, id);
  assert.equal(cancelled.discovery_state, 'action-required'); assert.equal(cancelled.candidates.length, 1);
  await assert.rejects(workflow.captureResearchCandidates(owner, owner, id, [row('late')], 1), /interrupted or changed/);
  const resumed = await workflow.captureResearchCandidates(owner, owner, id, [row('cancel_discovery')], cancelled.revision);
  assert.equal(resumed.candidates.length, 1); assert.equal(resumed.candidates[0].id, businessId); assert.equal(resumed.jobs.length, 0);
});
test('website-only research failure retries the same job after a source recovers', async () => {
  const { owner, id, businessId } = await setup('retry_source', 'https://synthetic.example/');
  shim.sqlite.prepare('UPDATE research_candidates SET observation_json=? WHERE request_id=?').run(JSON.stringify({ name: 'Synthetic Branch', website: 'https://synthetic.example/', sourceUrl: 'https://synthetic.example/', observedAt: '2026-10-19T00:00:00.000Z' }), id);
  await workflow.confirmResearchIdentity(owner, owner, id, businessId, 1);
  const original = globalThis.fetch; let unavailable = true;
  globalThis.fetch = async input => {
    const url = new URL(String(input)); assert.equal(url.hostname, 'synthetic.example');
    if (unavailable) throw Error('Controlled unavailable website');
    if (url.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /');
    if (url.pathname !== '/') return new Response('Not found', { status: 404 });
    return new Response('<html><head><title>Synthetic</title></head><body><h1>Synthetic</h1></body></html>', { headers: { 'content-type': 'text/html' } });
  };
  try {
    const failed = await workflow.processResearchJob(owner, id); assert.equal(failed.jobs[0].status, 'failed');
    unavailable = false;
    await workflow.retryResearchJob(owner, owner, id);
    const retried = await workflow.processResearchJob(owner, id);
    assert.equal(retried.jobs[0].id, failed.jobs[0].id); assert.equal(retried.jobs[0].status, 'partial',JSON.stringify(retried.jobs[0].result));assert.equal(retried.jobs[0].result.planStatus,'action-required');
    assert.equal(count('research_jobs', id), 1); assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM scans WHERE business_id=?').get(businessId).n, 1);
  } finally { globalThis.fetch = original; }
});

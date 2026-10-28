import test from 'node:test';
import assert from 'node:assert/strict';
import { as, asOwner, adminEmail, viewerEmail, intakeId, lib, engine, req, reset, rows, activity, setCategory } from '../../helpers/engagement-blueprints-fixture.mjs';
const { POST, GET } = await import('../../../app/api/engagement-blueprint/route.ts');
const post = (body, headers = {}) => new Request('http://localhost/api/engagement-blueprint', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('an invalid configuration is rejected with paths and nothing is stored', async () => {
  reset();
  const d = await lib.createDraft(req(), { intakeId });
  const reward = { key: 'glass', name: 'Glass of wine', cost: 50, stock: null, perMemberLimit: null, fulfilment: 'counter', approvalAbove: null };
  const programs = structuredClone(d.config.programs);
  programs[0].rewards = [{ ...reward, restricted: true }, { ...reward, key: 'cash', cashValue: true }, { ...reward, key: 'donate', fulfilment: 'donation' }, { ...reward, key: 'spin', luckBased: true }];
  programs[0].expiry = { mode: 'after_days', days: 99999 };
  await assert.rejects(lib.saveDraft(req(), { id: d.id, revision: d.revision, programs }), (e) => {
    assert.equal(e.status, 422);
    for (const path of ['programs[0].rewards[0].restricted', 'programs[0].rewards[1].cashValue', 'programs[0].rewards[2].fulfilment', 'programs[0].rewards[3].luckBased', 'programs[0].expiry.days']) assert.ok(e.errors.some((m) => m.startsWith(path)), path + ' in ' + e.errors.join(' | '));
    return true;
  });
  assert.equal(rows()[0].revision, d.revision, 'a rejected save changes nothing');
  assert.deepEqual(activity().map((a) => a.action), ['engagement.blueprint.created']);
  // a fixed purchase award that would pay on an alcohol-only order is invalid as well
  const noGuard = structuredClone(d.config.programs); noGuard[1].rules[0].when = [];
  await assert.rejects(lib.saveDraft(req(), { id: d.id, revision: d.revision, programs: noGuard }), (e) => e.errors.some((m) => /eligibleAmountMinor/.test(m)));
  // segments and thresholds
  await assert.rejects(lib.saveDraft(req(), { id: d.id, revision: d.revision, segments: { regularCount: 1, atRiskDays: 30, lapsedDays: 20 } }), (e) => e.errors.some((m) => m.startsWith('segments:')));
  await assert.rejects(lib.saveDraft(req(), { id: d.id, revision: d.revision, adjustEuro: -5 }), (e) => e.errors.some((m) => m.startsWith('thresholds')));
  await assert.rejects(lib.saveDraft(req(), { id: d.id, revision: d.revision, businessType: 'zoo' }), /Unknown business type/);
});

test('a health draft cannot be approved without the adviser\'s written confirmation', async () => {
  reset();
  const d = await lib.createDraft(req(), { intakeId, businessType: 'health' });
  const s = await lib.saveDraft(req(), { id: d.id, revision: d.revision, confirmType: true });
  as(adminEmail);
  await assert.rejects(lib.approveBlueprint(req(), { id: s.id, revision: s.revision }), (e) => e.status === 422 && /adviser/.test(e.message));
  asOwner();
  const incomplete = await lib.saveDraft(req(), { id: s.id, revision: s.revision, regulatedConfirmation: { confirmedBy: 'Dr A', role: '', at: '2026-10-01T00:00:00.000Z', scope: 'visits' } });
  as(adminEmail);
  await assert.rejects(lib.approveBlueprint(req(), { id: incomplete.id, revision: incomplete.revision }), /adviser/);
  asOwner();
  const ok = await lib.saveDraft(req(), { id: s.id, revision: incomplete.revision, regulatedConfirmation: { confirmedBy: 'Dr A. Example', role: 'practice adviser', at: '2026-10-01T09:00:00.000Z', scope: 'visit stamps only, no discounts on treatments' } });
  as(adminEmail);
  const approved = await lib.approveBlueprint(req(), { id: ok.id, revision: ok.revision });
  assert.equal(approved.status, 'approved');
  assert.deepEqual(approved.regulatedConfirmation.confirmedBy, 'Dr A. Example');
  const { envelope } = await lib.exportBlueprint(req(), { id: approved.id });
  assert.equal(envelope.payload.regulatedConfirmation.role, 'practice adviser');
  assert.ok(envelope.payload.programs.every((p) => p.regulatedConfirmation?.confirmedBy === 'Dr A. Example'));
});

test('the same operator cannot approve their own draft; the type must be confirmed; stale and repeated actions are refused', async () => {
  reset();
  const d = await lib.createDraft(req(), { intakeId });
  as(adminEmail);
  await assert.rejects(lib.approveBlueprint(req(), { id: d.id, revision: d.revision }), (e) => e.status === 422 && /Confirm the business type/.test(e.message));
  asOwner();
  const s = await lib.saveDraft(req(), { id: d.id, revision: d.revision, confirmType: true });
  await assert.rejects(lib.approveBlueprint(req(), { id: s.id, revision: s.revision }), (e) => e.status === 403);
  await assert.rejects(lib.saveDraft(req(), { id: s.id, revision: d.revision, adjustEuro: 5 }), (e) => e.status === 409, 'a stale revision is refused');
  as(adminEmail);
  await assert.rejects(lib.approveBlueprint(req(), { id: s.id, revision: d.revision }), (e) => e.status === 409);
  const a = await lib.approveBlueprint(req(), { id: s.id, revision: s.revision });
  await assert.rejects(lib.approveBlueprint(req(), { id: a.id, revision: a.revision }), (e) => e.status === 409, 'already approved');
  asOwner();
  await assert.rejects(lib.saveDraft(req(), { id: a.id, revision: a.revision, adjustEuro: 5 }), (e) => e.status === 409 && /cannot be edited/.test(e.message));
  const another = await lib.newVersion(req(), { id: a.id });
  await assert.rejects(lib.exportBlueprint(req(), { id: another.id }), (e) => e.status === 409, 'a draft cannot be exported');
});

test('a viewer cannot draft, approve or read the verification key', async () => {
  reset();
  const d = await lib.createDraft(req(), { intakeId });
  as(viewerEmail);
  await assert.rejects(lib.createDraft(req(), { intakeId }), /read-only/);
  await assert.rejects(lib.saveDraft(req(), { id: d.id, revision: d.revision, adjustEuro: 5 }), /read-only/);
  await assert.rejects(lib.approveBlueprint(req(), { id: d.id, revision: d.revision }), /owner or admin/);
  await assert.rejects(lib.kitVerificationKey(req()), /owner or admin/);
  assert.equal((await lib.engagementState(req(), intakeId)).blueprints.length, 1, 'reading is allowed');
});

test('another workspace can neither read nor approve this workspace\'s blueprints', async () => {
  reset();
  const d = await lib.createDraft(req(), { intakeId });
  as('other-agency@growth-os.local');
  await assert.rejects(lib.engagementState(req(), intakeId), (e) => e.status === 404);
  await assert.rejects(lib.approveBlueprint(req(), { id: d.id, revision: d.revision }), (e) => e.status === 404);
  await assert.rejects(lib.exportBlueprint(req(), { id: d.id }), (e) => e.status === 404);
  await assert.rejects(lib.saveDraft(req(), { id: d.id, revision: d.revision, adjustEuro: 5 }), (e) => e.status === 404);
});

test('a tampered or foreign export is rejected by the kit', async () => {
  reset();
  const d = await lib.createDraft(req(), { intakeId });
  const s = await lib.saveDraft(req(), { id: d.id, revision: d.revision, confirmType: true });
  as(adminEmail);
  const a = await lib.approveBlueprint(req(), { id: s.id, revision: s.revision });
  const { envelope } = await lib.exportBlueprint(req(), { id: a.id });
  const key = await lib.kitVerificationKey(req());
  const pub = engine.fromB64url(key.publicKey);
  const edited = JSON.parse(JSON.stringify(envelope));
  edited.payload.programs[0].approvals.adjustFreeUpTo = 999999;
  assert.equal((await engine.verifyEnvelope(edited, pub)).failure, 'hash_mismatch');
  edited.payloadSha256 = await engine.sha256Hex(engine.canonicalJson(edited.payload));
  assert.equal((await engine.verifyEnvelope(edited, pub)).failure, 'bad_signature');
  // a kit configured for another agency's key does not trust this file
  const foreign = await engine.keypairFromSeed(Uint8Array.from({ length: 32 }, (_, i) => i + 7));
  assert.equal((await engine.verifyEnvelope(envelope, foreign.publicKeyRaw)).failure, 'unknown_key');
  // the public key cannot sign
  assert.ok(!('d' in JSON.parse(JSON.stringify(key))));
});

test('the route refuses cross-origin writes and unknown actions, and the export carries no keys or personal data', async () => {
  reset();
  asOwner();
  assert.equal((await POST(post({ action: 'create-draft', intakeId }, { origin: 'https://evil.example' }))).status, 403);
  assert.equal(rows().length, 0);
  assert.equal((await POST(post({ action: 'nope' }))).status, 400);
  const made = await (await POST(post({ action: 'create-draft', intakeId }))).json();
  assert.equal(made.version, 1);
  const saved = await (await POST(post({ action: 'save-draft', id: made.id, revision: made.revision, confirmType: true }))).json();
  as(adminEmail);
  const approved = await (await POST(post({ action: 'approve', id: saved.id, revision: saved.revision }))).json();
  const res = await POST(post({ action: 'export', id: approved.id }));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /engagement-config-v1\.json/);
  const text = await res.text();
  assert.ok(!/@example|Controlled|contact|phone|secret|private|seed/i.test(text.replace(/"keyId"/g, '')), 'no contact details, names or key material in the file');
  const key = await (await GET(req('?kitKey=1'))).json();
  assert.equal(key.algorithm, 'Ed25519');
  const err = await POST(post({ action: 'save-draft', id: saved.id, revision: 999, adjustEuro: 5 }));
  assert.equal(err.status, 409);
});

test('the workspace key must exist before anything is signed', async () => {
  reset();
  const d = await lib.createDraft(req(), { intakeId });
  const s = await lib.saveDraft(req(), { id: d.id, revision: d.revision, confirmType: true });
  as(adminEmail);
  const a = await lib.approveBlueprint(req(), { id: s.id, revision: s.revision });
  const saved = process.env.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY;
  delete process.env.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY;
  try {
    await assert.rejects(lib.exportBlueprint(req(), { id: a.id }), (e) => e.status === 503);
    assert.equal(rows()[0].status, 'approved', 'a failed export does not mark the blueprint exported');
  } finally { process.env.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY = saved; }
});

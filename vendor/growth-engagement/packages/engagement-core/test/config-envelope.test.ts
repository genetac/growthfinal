import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blueprintFor, canonicalJson, keypairFromSeed, signEnvelope, verifyEnvelope, validateConfigPayload, type EngagementConfigPayload } from '../src/index.ts';

const seed = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
const other = Uint8Array.from({ length: 32 }, (_, i) => 200 - i);
const payload = (): EngagementConfigPayload => {
  const bp = blueprintFor('restaurant');
  return { schema: 1, kind: 'engagement-config', issuedAt: '2026-10-28T09:00:00.000Z', source: { intakeId: 'intake-1', blueprintId: 'bp-1', version: 1 }, businessType: 'restaurant', programs: bp.programs, segments: bp.segments, restrictedKeywords: ['arakas'], regulatedConfirmation: null };
};

test('canonical JSON sorts keys and is stable', () => {
  assert.equal(canonicalJson({ b: 1, a: [2, { d: 1, c: 2 }], u: undefined }), '{"a":[2,{"c":2,"d":1}],"b":1}');
  assert.equal(canonicalJson({ a: 1, b: 2 }), canonicalJson({ b: 2, a: 1 }));
  assert.throws(() => canonicalJson({ n: Infinity }));
});

test('a signed configuration verifies against the public key and nothing else', async () => {
  const { publicKeyRaw, keyId } = await keypairFromSeed(seed);
  const env = await signEnvelope(payload(), seed);
  assert.equal(env.keyId, keyId);
  const ok = await verifyEnvelope(JSON.parse(JSON.stringify(env)), publicKeyRaw);
  assert.ok(ok.ok);
  const wrong = await keypairFromSeed(other);
  const r = await verifyEnvelope(env, wrong.publicKeyRaw);
  assert.deepEqual([r.ok, !r.ok && r.failure], [false, 'unknown_key']);
});

test('a tampered configuration is rejected before anything is read from it', async () => {
  const { publicKeyRaw } = await keypairFromSeed(seed);
  const env = await signEnvelope(payload(), seed);
  const edited = JSON.parse(JSON.stringify(env));
  edited.payload.programs[0].approvals.adjustFreeUpTo = 1_000_000;
  const a = await verifyEnvelope(edited, publicKeyRaw);
  assert.deepEqual([a.ok, !a.ok && a.failure], [false, 'hash_mismatch']);
  // fixing the hash does not help without the private key
  const { sha256Hex } = await import('../src/index.ts');
  edited.payloadSha256 = await sha256Hex(canonicalJson(edited.payload));
  const b = await verifyEnvelope(edited, publicKeyRaw);
  assert.deepEqual([b.ok, !b.ok && b.failure], [false, 'bad_signature']);
  const c = await verifyEnvelope({ ...env, signature: env.signature.slice(0, -2) + 'AA' }, publicKeyRaw);
  assert.equal(c.ok, false);
  assert.equal((await verifyEnvelope({}, publicKeyRaw)).ok, false);
  assert.equal((await verifyEnvelope(null, publicKeyRaw)).ok, false);
});

test('a correctly signed but invalid configuration is rejected with paths', async () => {
  const { publicKeyRaw } = await keypairFromSeed(seed);
  const p = payload();
  p.programs[0].rewards = [{ key: 'wine', name: 'Wine', cost: 10, stock: null, perMemberLimit: null, fulfilment: 'counter', approvalAbove: null, restricted: true }];
  p.segments = { regularCount: 1, atRiskDays: 30, lapsedDays: 20 };
  const r = await verifyEnvelope(await signEnvelope(p, seed), publicKeyRaw);
  assert.ok(!r.ok && r.failure === 'invalid_config');
  assert.ok(!r.ok && r.errors.some((e) => e.startsWith('programs[0].rewards[0].restricted')));
  assert.ok(!r.ok && r.errors.some((e) => e.startsWith('segments:')));
});

test('an active health program needs the adviser confirmation in the payload', () => {
  const p = payload();
  p.businessType = 'health';
  p.programs = [{ ...p.programs[0], businessType: 'health', status: 'active', regulatedConfirmation: { confirmedBy: 'A', role: 'adviser', at: '2026-10-01T00:00:00.000Z', scope: 'visits' } }];
  assert.ok(validateConfigPayload(p).some((e) => e.startsWith('regulatedConfirmation')));
  p.regulatedConfirmation = p.programs[0].regulatedConfirmation;
  assert.deepEqual(validateConfigPayload(p), []);
});

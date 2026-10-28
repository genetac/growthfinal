import test from 'node:test';
import assert from 'node:assert/strict';
import { as, asOwner, adminEmail, owner, intakeId, lib, engine, req, reset, rows, activity, setCategory } from '../../helpers/engagement-blueprints-fixture.mjs';

test('a detected business type becomes a draft that is edited, approved by a second operator, exported and verified', async () => {
  reset();
  const state = await lib.engagementState(req(), intakeId);
  assert.equal(state.suggestedType, 'restaurant');
  assert.equal(state.restrictions.fit, 'fits');
  assert.ok(state.restrictions.reasons.some((r) => /Alcohol and tobacco/.test(r)));
  const loyalty = state.units.find((u) => u.id === 'VALUE-CORE-1');
  assert.deepEqual([loyalty.fit.fit, state.units.find((u) => u.id === 'KIT-CRM-2').fit.fit, state.units.find((u) => u.id === 'HOSTED-1').fit.fit], ['fits', 'fits', 'internal']); // KIT-CRM-2 built on 28 October 2026

  // draft: the type's blueprint with approval limits converted from euros (1 point per euro → 20 and 100 points)
  const draft = await lib.createDraft(req(), { intakeId });
  assert.deepEqual([draft.version, draft.status, draft.businessType, draft.typeConfirmed], [1, 'draft', 'restaurant', false]);
  assert.deepEqual(draft.config.programs.map((p) => p.key), ['points', 'stamps']);
  assert.deepEqual(draft.config.programs[0].approvals, { mode: 'solo', adjustFreeUpTo: 20, redemptionApprovalAbove: 100, coolOffHours: 24 });
  assert.deepEqual(draft.errors, []);

  // edit: confirm the type, a team of two, €30 free adjustments, a restricted word of the client's own
  const saved = await lib.saveDraft(req(), { id: draft.id, revision: draft.revision, confirmType: true, mode: 'team', adjustEuro: 30, restrictedKeywords: ['Arakas'] });
  assert.equal(saved.revision, draft.revision + 1);
  assert.deepEqual(saved.config.programs[0].approvals, { mode: 'team', adjustFreeUpTo: 30, redemptionApprovalAbove: 100, coolOffHours: 0 });
  assert.deepEqual(saved.config.restrictedKeywords, ['arakas']);
  assert.equal(saved.typeConfirmed, true);
  assert.ok(saved.config.programs.every((p) => p.terms.cashValue === false && p.terms.transferable === false));

  // the person who last edited cannot approve; a second operator can
  await assert.rejects(lib.approveBlueprint(req(), { id: saved.id, revision: saved.revision }), /Another operator must approve/);
  as(adminEmail);
  const approved = await lib.approveBlueprint(req(), { id: saved.id, revision: saved.revision });
  assert.deepEqual([approved.status, approved.approvedBy], ['approved', adminEmail]);

  // export: signed with the workspace key; the kit trusts only the public key
  const key = await lib.kitVerificationKey(req());
  const { envelope, filename } = await lib.exportBlueprint(req(), { id: approved.id });
  assert.equal(filename, 'engagement-config-v1.json');
  assert.equal(envelope.keyId, key.keyId);
  const pub = engine.fromB64url(key.publicKey);
  const checked = await engine.verifyEnvelope(JSON.parse(JSON.stringify(envelope)), pub);
  assert.ok(checked.ok, JSON.stringify(checked));
  assert.deepEqual(checked.payload.programs[0].rules, saved.config.programs[0].rules, 'the kit gets exactly the approved rules');
  assert.equal(checked.payload.source.version, 1);
  assert.deepEqual(checked.payload.restrictedKeywords, ['arakas']);
  assert.equal(rows()[0].status, 'exported');
  assert.equal(rows()[0].export_hash, envelope.payloadSha256);
  const again = await lib.exportBlueprint(req(), { id: approved.id });
  assert.deepEqual(again.envelope, envelope, 'exporting the same version again gives the same signed file');

  // a new version leaves the approved one untouched
  asOwner();
  const v2 = await lib.newVersion(req(), { id: approved.id });
  assert.deepEqual([v2.version, v2.status, v2.typeConfirmed], [2, 'draft', true]);
  await assert.rejects(lib.createDraft(req(), { intakeId }), /already has an open draft/);
  const v2s = await lib.saveDraft(req(), { id: v2.id, revision: v2.revision, adjustEuro: 10 });
  assert.equal(v2s.config.programs[0].approvals.adjustFreeUpTo, 10);
  assert.equal(rows()[0].status, 'exported');
  assert.equal(JSON.parse(rows()[0].config_json).programs[0].approvals.adjustFreeUpTo, 30);

  // every step is audited with a diff summary and no customer data
  const log = activity();
  assert.deepEqual(log.map((l) => l.action), ['engagement.blueprint.created', 'engagement.blueprint.saved', 'engagement.blueprint.approved', 'engagement.blueprint.exported', 'engagement.blueprint.exported', 'engagement.blueprint.created', 'engagement.blueprint.saved']);
  assert.ok(JSON.parse(log[1].detail).changes.some((c) => /approval limits changed/.test(c)));
  assert.equal(JSON.parse(log[2].detail).lastEditor, owner, 'the audit names the last editor the approval was independent of');
  assert.equal(log[2].actor, adminEmail);
  assert.ok(log.every((l) => !/phone|customer|contact/i.test(l.detail)), 'the audit holds ids and configuration, not people');
});

test('changing the business type restarts from that type\'s blueprint; a health type begins as a draft', async () => {
  reset();
  const d = await lib.createDraft(req(), { intakeId, businessType: 'fitness' });
  assert.equal(d.businessType, 'fitness');
  const s = await lib.saveDraft(req(), { id: d.id, revision: d.revision, businessType: 'health', confirmType: true });
  assert.equal(s.businessType, 'health');
  assert.deepEqual(s.config.programs.map((p) => [p.key, p.status]), [['stamps', 'draft']]);
  assert.ok(s.config.programs[0].rules.every((r) => r.kind === 'visit'), 'nothing in a health program earns on a purchase');
});

test('a sector with no blueprint is offered nothing until an operator reviews it', async () => {
  reset();
  setCategory('Casino and betting');
  const state = await lib.engagementState(req(), intakeId);
  assert.deepEqual([state.suggestedType, state.noBlueprintSector], [null, 'gambling']);
  assert.equal(state.restrictions.noBlueprint, true);
  await assert.rejects(lib.createDraft(req(), { intakeId }), /no blueprint/);
  assert.equal(rows().length, 0);
});

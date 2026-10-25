import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('v9.32 persists formal receipts/attempts and freezes the exact action snapshot on new workflows', () => {
  const schema = read('db/schema.ts');
  const migration = read('drizzle/0026_formal_verification_receipts.sql');
  const bootstrap = [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n');
  for (const source of [schema, migration, bootstrap]) {
    assert.match(source, /verification_receipts/);
    assert.match(source, /verification_attempts/);
  }
  assert.match(schema, /actionSnapshotJson/);
  assert.match(migration, /ADD COLUMN action_snapshot_json/);
  const product = read('lib/product-data.ts');
  assert.match(product, /actionSnapshotJson: JSON\.stringify\(lockedActionContractFromRow\(action\)\)/);
  assert.match(product, /authorizationSnapshotHash/);
});

test('v9.32 verification evaluation never treats unknown evidence as success', () => {
  const moduleUrl = pathToFileURL(path.join(root, 'lib/verification-engine.ts')).href;
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { evaluateVerificationChecks, resolveVerificationObservationKind } from ${JSON.stringify(moduleUrl)};
    const c=(state,id='c')=>({id,label:id,state,required:true,expected:'x',observed:'x',note:''});
    assert.equal(evaluateVerificationChecks([c('pass')]).status,'verified');
    assert.equal(evaluateVerificationChecks([c('pass'),c('fail','f')]).status,'failed');
    assert.equal(evaluateVerificationChecks([c('pass'),c('unknown','u')]).status,'inconclusive');
    assert.equal(evaluateVerificationChecks([]).status,'inconclusive');
    assert.equal(resolveVerificationObservationKind({connectorId:'wordpress',actionType:'website.post.draft.create'}),'wordpress-post');
    assert.equal(resolveVerificationObservationKind({connectorId:'google-business-profile',actionType:'gbp.post.publish'}),'gbp-local-post');
    assert.equal(resolveVerificationObservationKind({connectorId:'manual-operator',actionType:'x',verificationPlan:{method:'rerun-surgical-website-evidence'}}),'public-website');
    assert.equal(resolveVerificationObservationKind({connectorId:'manual-operator',actionType:'x',verificationPlan:{method:'rerun-search-console-after-defined-window'}}),'manual-unverifiable');
  `;
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', script], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
});

test('v9.32 observers independently GET exact external resources instead of trusting publish responses', () => {
  const providers = read('lib/providers.ts');
  assert.match(providers, /export async function getWordPressPost/);
  assert.match(providers, /wp-json\/wp\/v2\/posts\/\$\{encodeURIComponent\(safeId\)\}\?context=edit/);
  assert.match(providers, /export async function getGoogleBusinessProfilePost/);
  assert.match(providers, /method: "GET"/);
  assert.match(providers, /export async function getGoogleBusinessProfileReview/);
  const observers = read('lib/verification-observers.ts');
  assert.match(observers, /getWordPressPost\(postId\)/);
  assert.match(observers, /getGoogleBusinessProfilePost\(postName, credential\)/);
  assert.match(observers, /getGoogleBusinessProfileReview\(review\.providerReviewName, credential\)/);
  assert.match(observers, /Fresh authenticated GET/);
  assert.doesNotMatch(observers, /publishWordPressDraft|publishGoogleBusinessProfilePost|publishGoogleBusinessProfileReviewReply/);
});

test('v9.32 managed-site verifier reads fresh state and validates activate/rollback postconditions', () => {
  const observers = read('lib/verification-observers.ts');
  assert.match(observers, /site\.activeReleaseId === releaseId/);
  assert.match(observers, /release\?\.status === "active"/);
  assert.match(observers, /revision\?\.status === "deployed"/);
  assert.match(observers, /active\.websiteRevisionId === target\.websiteRevisionId/);
  assert.match(observers, /rollbackOfReleaseId/);
});

test('v9.32 manual completion is not self-verifying and unsupported plans remain inconclusive', () => {
  const observers = read('lib/verification-observers.ts');
  assert.match(observers, /Execution success and operator notes are not accepted as verification evidence/);
  assert.match(observers, /No independent verifier is implemented/);
  const product = read('lib/product-data.ts');
  const start = product.indexOf('export async function verifyExecutionWorkflow');
  const end = product.indexOf('export async function listExecutionOutbox', start);
  const segment = product.slice(start, end);
  assert.match(segment, /observeVerificationPostcondition/);
  assert.match(segment, /evaluateVerificationChecks/);
  assert.doesNotMatch(segment, /resultJson.*verified|verification.*=\s*true/);
});

test('v9.32 receipt captures precondition evidence, exact hashes and longer-term measurement boundary', () => {
  const product = read('lib/product-data.ts');
  assert.match(product, /actionEvidence: preconditionRows\.map/);
  assert.match(product, /actionContractHash: workflow\.actionContractHash/);
  assert.match(product, /authorizationSnapshotHash: workflow\.authorizationSnapshotHash/);
  assert.match(product, /Outcome\/measurement verification is separate from immediate implementation postcondition verification/);
  assert.match(product, /No causal uplift is claimed by this receipt/);
});

test('v9.32 canonical evidence and Digital Twin v12 project only the receipt for the current workflow/action', () => {
  const engine = read('lib/verification-engine.ts');
  const canonical = read('lib/canonical-evidence.ts');
  assert.match(engine, /field: "verification\.receipt"/);
  assert.match(engine, /field: "verification\.attempt"/);
  assert.match(canonical, /latestResolvedFact\(resolved, "verification\.receipt"\)/);
  assert.match(canonical, /verificationStaleForCurrentWorkflow/);
  assert.match(canonical, /implementationPostconditionVerified/);
  assert.match(canonical, /verificationStatus !== "verified"/);
  assert.match(canonical, /schemaVersion: 13/);
});

test('v9.32 verification API is observation-only and does not expose execution/publish mutations', () => {
  const route = read('app/api/verifications/route.ts');
  assert.match(route, /verify-workflow/);
  assert.match(route, /listVerificationReceipts/);
  assert.match(route, /verifyExecutionWorkflow/);
  assert.match(route, /assertRequestPermission\(request, "operate"/);
  assert.doesNotMatch(route, /publish|execute-once|rollback|approve-action/);
});

test('v9.32 registers verification lifecycle events and UI keeps implementation proof separate from outcome measurement', () => {
  const events = read('growth-os-core/packages/event-system/runtime.mjs');
  for (const event of ['verification.requested','verification.verified','verification.failed','verification.inconclusive']) {
    assert.match(events, new RegExp(event.replaceAll('.', '\\.'), 'i'));
  }
  const app = read('app/growth-os-app.tsx');
  assert.match(app, /Formal Verification Receipts · v9\.32/);
  assert.match(app, /Verify successful workflow/);
  assert.match(app, /execution response was not accepted as proof/i);
  assert.match(app, /Longer-term impact remains separate from implementation proof/i);
});

test('v9.32 Scout remains outside the verification engine', () => {
  for (const file of ['background.js']) {
    const scout = read(file);
    assert.doesNotMatch(scout, /\/api\/verifications|verifyExecutionWorkflow|growth-os-verification-engine/);
  }
});

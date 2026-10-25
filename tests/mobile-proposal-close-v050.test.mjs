import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('v0.50 Scout retains a bounded proposal-import evidence packet and forces a one-time resync key', async () => {
  const background = await read('background.js');
  assert.match(background, /hostedProspectImportLeadV0500/);
  assert.match(background, /hostedProspectBoundedValueV0500/);
  assert.match(background, /depth >= 4/);
  for (const field of ['seoAudit','pageSpeed','gbpAudit','reviewAudit','localSeoAudit','registryEvidence','companyResearch']) {
    assert.match(background, new RegExp(`${field}:hostedProspectBoundedValueV0500\\(item\\?\\.${field}`));
  }
  assert.match(background, /importLead:hostedProspectImportLeadV0500\(item\)/);
  assert.match(background, /scout\.prospect\.upsert\.v0500:/);
});

test('v0.50 materializes hosted prospects through the existing canonical import and deterministic compiler', async () => {
  const bridge = await read('lib/hosted-prospect-sales-close.ts');
  assert.match(bridge, /importExtensionResult/);
  assert.match(bridge, /createBusiness/);
  assert.match(bridge, /markBusinessAsProspect/);
  assert.match(bridge, /compileNextBestAction/);
  assert.match(bridge, /Detailed Scout evidence is unavailable/);
  assert.match(bridge, /no rescan was required/);
});

test('v0.50 proposal close reuses immutable Agency Proposal primitives instead of creating a second proposal engine', async () => {
  const bridge = await read('lib/hosted-prospect-sales-close.ts');
  for (const primitive of ['createAgencyProposal','issueAgencyProposal','convertProspectToManagedClient']) {
    assert.match(bridge, new RegExp(primitive));
  }
  assert.match(bridge, /mobile-proposal:/);
  assert.match(bridge, /canonical evidence\/action graph/);
  assert.match(bridge, /grants no execution authority/);
});

test('v0.50 proposal email creates a fresh review link, remains Gmail-acceptance truthful, and cannot bypass suppression', async () => {
  const bridge = await read('lib/hosted-prospect-sales-close.ts');
  assert.match(bridge, /prospect\.doNotContact/);
  assert.match(bridge, /issueAgencyProposal/);
  assert.match(bridge, /\{proposalUrl\}/);
  assert.match(bridge, /sendHostedProspectEmail/);
  assert.match(bridge, /Delivery, reading and proposal response remain separate states/);
  assert.doesNotMatch(bridge, /sendAll|bulkSend|massSend/i);
});

test('shared proposal responses mirror into hosted phone stages and managed-client conversion is explicit', async () => {
  const sales = await read('lib/agency-sales-pipeline.ts');
  assert.match(sales, /stage: decision === "accepted" \? "proposal-accepted" : "proposal-declined"/);
  assert.match(sales, /Convert accepted prospect to managed client/);
  assert.match(sales, /stage: "won"/);
  assert.match(sales, /same Business Digital Twin, evidence and history were retained/);
});

test('hosted phone UI exposes materialize, service selection, evidence-backed opportunity selection, proposal link and conversion controls', async () => {
  const [component, route] = await Promise.all([
    read('app/hosted-prospect-queue.tsx'),
    read('app/api/prospects/mobile/route.ts'),
  ]);
  for (const label of [
    'Materialize + compile opportunities',
    'Set your first proposal service',
    'Select evidence-backed opportunities',
    'Prepare immutable proposal',
    'Create / rotate review link',
    'Send proposal via Gmail',
    'Convert to managed client',
  ]) assert.match(component, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  for (const action of ['materialize','prepare-proposal','issue-proposal-link','send-proposal-email','convert-client']) {
    assert.match(route, new RegExp(`action === "${action}"`));
  }
});

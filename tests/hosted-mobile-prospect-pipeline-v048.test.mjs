import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('v0.48 persists a hosted prospect queue and activity ledger', async () => {
  const [schema, bootstrap, migration, product] = await Promise.all([
    read('db/schema.ts'),
    Promise.all([read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')]).then(parts=>parts.join('\n')),
    read('drizzle/0037_hosted_mobile_prospect_pipeline.sql'),
    read('lib/product-data.ts'),
  ]);
  assert.match(schema, /hostedMobileProspects/);
  assert.match(schema, /hostedMobileProspectActivities/);
  assert.match(schema, /hosted_mobile_prospect_workspace_lead_idx/);
  assert.match(schema, /workflowUpdatedAt/);
  assert.match(bootstrap, /CREATE TABLE IF NOT EXISTS hosted_mobile_prospects/);
  assert.match(bootstrap, /CREATE TABLE IF NOT EXISTS hosted_mobile_prospect_activities/);
  assert.match(migration, /CREATE TABLE `hosted_mobile_prospects`/);
  assert.match(migration, /CREATE TABLE `hosted_mobile_prospect_activities`/);
  assert.match(migration, /hosted_mobile_prospect_workspace_lead_idx/);
  assert.match(migration, /hosted_mobile_prospect_activity_idempotency_idx/);
  assert.match(product, /listHostedMobileProspects/);
  assert.match(product, /updateHostedMobileProspect/);
  assert.match(product, /recordHostedMobileOutreachIntent/);
});

test('Scout ingress supports idempotent prospect snapshots, workflow updates, outreach and suppression', async () => {
  const product = await read('lib/product-data.ts');
  for (const event of [
    'scout.prospect.upsert',
    'scout.prospect.workflow_updated',
    'scout.prospect.outreach_intent',
    'scout.prospect.suppression_changed',
  ]) assert.match(product, new RegExp(event.replaceAll('.', '\\.')));
  assert.match(product, /workflowIngressEvents\.idempotencyKey/);
  assert.match(product, /hosted-prospect-not-synced/);
  assert.match(product, /retryable/);
  assert.match(product, /mayApplyWorkflow/);
  assert.match(product, /incomingWorkflowTime >= existingWorkflowTime/);
});

test('Scout scan completion and lead changes queue hosted prospect events without claiming delivery', async () => {
  const background = await read('background.js');
  assert.match(background, /queueHostedProspectSnapshotsV0480/);
  assert.match(background, /queueHostedProspectSnapshotV0480/);
  assert.match(background, /scout\.prospect\.workflow_updated/);
  assert.match(background, /scout\.prospect\.outreach_intent/);
  assert.match(background, /scout\.prospect\.suppression_changed/);
  assert.match(background, /call completion is not confirmed/);
  assert.match(background, /sending is not confirmed/);
  assert.match(background, /open-hosted-prospect-queue-v48/);
  assert.match(background, /growth-os-apply-hosted-prospect-state-v0480/);
  assert.match(background, /remoteTime <= localTime/);
  assert.match(background, /workflowUpdatedAt/);
});

test('hosted phone page drains Scout outbox and exposes reviewable contact/follow-up actions', async () => {
  const [page, component, route, panel] = await Promise.all([
    read('app/prospects/page.tsx'),
    read('app/hosted-prospect-queue.tsx'),
    read('app/api/prospects/mobile/route.ts'),
    read('sidepanel.html'),
  ]);
  assert.match(page, /HostedProspectQueue/);
  assert.match(component, /growth-os-pull-outbox-v9310/);
  assert.match(component, /growth-os-ack-outbox-v9310/);
  assert.match(component, /record-outreach-intent/);
  assert.match(component, /Do not contact/);
  assert.match(component, /datetime-local/);
  assert.match(component, /window\.open\(href, "_blank", "noopener,noreferrer"\)/);
  assert.match(component, /Contact provenance/);
  assert.match(component, /safeHttpHref/);
  assert.match(component, /doNotContactAt: prospect\.doNotContactAt/);
  assert.match(route, /listHostedMobileProspects/);
  assert.match(route, /recordHostedMobileOutreachIntent/);
  assert.match(panel, /Open prospect pipeline/);
});

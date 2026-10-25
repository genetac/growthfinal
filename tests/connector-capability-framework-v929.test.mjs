import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('v9.29 defines a connector capability contract without enabling framework execution', () => {
  const contracts = read('growth-os-core/packages/contracts/src/index.ts');
  const source = read('lib/connector-framework.ts');
  assert.match(contracts, /ConnectorCapabilityMode/);
  assert.match(contracts, /GrowthConnectorState/);
  assert.match(contracts, /ConnectorActionMatch/);
  assert.match(source, /CONNECTOR_FRAMEWORK_VERSION = "9\.29"/);
  assert.match(source, /frameworkExecutionEnabled: false/);
  assert.match(source, /automationReady: false/);
  assert.match(source, /cannot execute, publish, deploy, send, approve, or roll back/);
});

test('v9.29 foundation retains legacy capabilities while v9.46 adds exact governed WordPress content contracts', () => {
  const source = read('lib/connector-framework.ts');
  assert.match(source, /website\.release\.prepare/);
  assert.match(source, /website\.release\.activate/);
  assert.match(source, /website\.release\.rollback/);
  assert.match(source, /website\.post\.draft\.create/);
  assert.match(source, /gbp\.post\.publish/);
  assert.match(source, /gbp\.review\.reply\.publish/);
  assert.match(source, /gbp\.review\.reply\.verify/);
  assert.match(source, /manual\.handoff/);
  assert.match(source, /Create private WordPress post draft/);
  assert.match(source, /website\.wordpress\.content\.write/);
  assert.match(source, /exact WordPress page\/post contract/);
  assert.doesNotMatch(source, /shopify|webflow|woocommerce/i);
});

test('v9.29 discovery does not import or call existing publisher/deployer functions', () => {
  const source = read('lib/connector-framework.ts');
  assert.doesNotMatch(source, /publishWordPressDraft|publishGoogleBusinessProfilePost|publishGoogleBusinessProfileReviewReply|activateManagedSiteRelease|rollbackManagedSiteRelease|prepareManagedSiteRelease/);
  assert.doesNotMatch(source, /fetch\(/);
});

test('broad website actions are partial managed-site matches, not falsely executable', () => {
  const source = read('lib/connector-framework.ts');
  assert.match(source, /connector\.id === "growth-os-managed-site"/);
  assert.match(source, /cannot itself perform this page\/technical edit/);
  assert.match(source, /new immutable revision containing the approved change must be generated and reviewed first/);
  assert.match(source, /state: "partial"/);
});

test('v9.29 connector refresh is an operate-only discovery API with no execute verb', () => {
  const route = read('app/api/connectors/route.ts');
  assert.match(route, /refreshConnectorCapabilityFramework/);
  assert.match(route, /assertRequestPermission\(request, "operate"/);
  assert.match(route, /export async function POST/);
  assert.doesNotMatch(route, /export async function PATCH|execute|publish|activate|rollback/);
});

test('connector states and action matches become canonical calculated evidence and Digital Twin v11', () => {
  const source = read('lib/connector-framework.ts');
  const canonical = read('lib/canonical-evidence.ts');
  assert.match(source, /field: "connector\.state"/);
  assert.match(source, /field: "connector\.action\.match"/);
  assert.match(source, /field: "connector\.discovery\.run"/);
  assert.match(source, /provenance: "calculated"/);
  assert.match(canonical, /connector\.discovery\.run/);
  assert.match(canonical, /connector\.action\.match/);
  assert.match(canonical, /connectors,/);
  assert.match(canonical, /connectorStaleForCurrentAction/);
  assert.match(canonical, /Connector discovery belongs to an older canonical action/);
  assert.match(canonical, /schemaVersion: 13/);
});

test('existing governed delivery paths remain intact and approval-gated', () => {
  const product = read('lib/product-data.ts');
  const siteRoute = read('app/api/site/releases/route.ts');
  const gbpPost = read('app/api/local-profile/posts/route.ts');
  const gbpReview = read('app/api/local-profile/reviews/route.ts');
  assert.match(product, /export async function activateManagedSiteRelease/);
  assert.match(product, /export async function rollbackManagedSiteRelease/);
  assert.match(product, /export async function runGoogleBusinessProfilePostAction/);
  assert.match(product, /export async function runGoogleBusinessProfileReviewReplyAction/);
  assert.match(siteRoute, /ownerFromRequest\(request, "approve"\)/);
  assert.match(gbpPost, /ownerFromRequest\(request, "approve"\)/);
  assert.match(gbpReview, /ownerFromRequest\(request, "approve"\)/);
});

test('Scout stays acquisition-only and has no canonical connector execution/discovery path', () => {
  const background = read('background.js');
  const app = read('app/growth-os-app.tsx');
  for (const source of [background]) {
    assert.doesNotMatch(source, /\/api\/connectors|growth-os-connector-framework|refreshConnectorCapabilityFramework/);
  }
  assert.match(app, /Connector Capability Framework · v9\.29/);
  assert.match(app, /Refresh connector capabilities/);
  assert.match(app, /execution disabled/);
});

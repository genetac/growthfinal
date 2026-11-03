/** Layer review of the restored source checkpoint. Plans and source references are not client acceptance. */
import { backboneModules } from './client-backbone.ts';
import { moduleContract } from './module-contract.ts';
import { moduleDeliveryScope } from './module-delivery-scopes.ts';
import { moduleRunbookPlans, moduleRunbookSourceSha256 } from './module-runbook-plan.generated.ts';
import { solutionCatalogVersion, solutions } from './solution-catalog.ts';

export const moduleLayerPlanVersion = '2026-11-03.3';
export const moduleLayerIds = ['scope', 'data', 'behavior', 'security', 'node', 'php', 'connections', 'design', 'tests', 'operations'] as const;
export type ModuleLayerId = typeof moduleLayerIds[number];
export type LayerState = 'documented' | 'outline' | 'source-mapped' | 'controlled-slice' | 'adapter-missing' | 'not-reviewed';
type Binding = { audience: 'public' | 'staff'; method: 'GET' | 'POST'; path: string; purpose: string };
type SourceSlice = { sources: string[]; pairs: string[]; node: string; php: string; fields: string[]; states: string[]; bindings: Binding[] };
type Layer = { id: ModuleLayerId; title: string; state: LayerState; summary: string; items: string[]; references: string[]; next: string };

// References below are limited to source and test receipts in this restored checkpoint.
const sourceSlices: Record<string, SourceSlice> = {
  'online-intake': {
    sources: ['client-runtime-adapters/standalone/intake-node.ts', 'client-runtime-adapters/standalone/intake-admin-route.ts', 'client-runtime-adapters/standalone/intake-public-form-route.ts', 'client-runtime-adapters/standalone/intake-public-submit-route.ts', 'client-runtime-adapters/standalone/intake-public.html', 'client-runtime-adapters/standalone/intake-admin.html', 'lib/client-project-builder.ts'],
    pairs: ['standalone-intake-store', 'intake-rate-limits', 'intake-http-boundaries', 'intake-inbox-pagination', 'standalone-intake-node', 'intake-runtime-persistence'],
    node: 'A selected Node package includes form and inbox source with controlled store, generated-route and SQLite backup-fixture tests. Full client build, browser, host and edge abuse controls remain open.',
    php: 'The standalone PHP intake adapter is not present in this checkpoint.',
    fields: ['Owner-defined fields and validation', 'Published notice and form revision', 'Submission token and inbox state'],
    states: ['Unpublished or available form', 'Invalid input or stale change', 'Saved or retry', 'Denied or unavailable'],
    bindings: [
      { audience: 'public', method: 'GET', path: '/api/intake/form', purpose: 'Read an available published form.' },
      { audience: 'public', method: 'POST', path: '/api/intake/submit', purpose: 'Submit bounded answers to the selected form.' },
      { audience: 'staff', method: 'GET', path: '/api/admin/intake', purpose: 'Read permitted forms or inbox entries.' },
      { audience: 'staff', method: 'POST', path: '/api/admin/intake', purpose: 'Manage permitted form or inbox state.' },
    ],
  },
  'product-catalog': {
    sources: ['client-runtime-adapters/standalone/catalog-node.ts', 'client-runtime-adapters/standalone/catalog-runtime.ts', 'client-runtime-adapters/standalone/catalog-public-route.ts', 'client-runtime-adapters/standalone/catalog-admin-route.ts', 'client-runtime-adapters/standalone/catalog-public.html', 'client-runtime-adapters/standalone/catalog-admin.html', 'lib/client-project-builder.ts'],
    pairs: ['standalone-catalog-store', 'standalone-catalog-node', 'catalog-runtime-persistence'],
    node: 'A selected Node package includes a catalog with controlled store, generated-route and SQLite backup-fixture checks. The full client build, browser and actual host remain unverified.',
    php: 'The standalone PHP catalog adapter is not present in this checkpoint.',
    fields: ['Owner-managed draft and published snapshots', 'Variant identifier, SKU, currency and integer minor-unit price', 'Business scope, revision and append-only history'],
    states: ['Draft or published revision', 'Archived or restored draft', 'Conflict, safe retry or denied access', 'Empty public catalog'],
    bindings: [
      { audience: 'public', method: 'GET', path: '/api/catalog/products', purpose: 'Read published product and service snapshots without staff metadata.' },
      { audience: 'staff', method: 'GET', path: '/api/admin/catalog', purpose: 'Read owner-authorized drafts and history.' },
      { audience: 'staff', method: 'POST', path: '/api/admin/catalog', purpose: 'Save, publish, archive or restore a revision with a stable command key.' },
    ],
  },
  crm: {
    sources: ['lib/client-project-crm.ts', 'lib/client-project-pipeline.ts', 'engagement/adapters/sqlite/contacts.ts'],
    pairs: ['standalone-crm', 'crm-pipeline', 'merged-contact-privacy'],
    node: 'Node contact and basic pipeline slices have controlled SQLite checks; assignment, follow-up and actual-host acceptance remain open.',
    php: 'PHP contact source exists, but native execution of the privacy repair and the pipeline port remain open.',
    fields: ['Business-scoped contacts and matching review', 'Opportunity stage, revision and history', 'Consent kept separate from contact creation'],
    states: ['Empty directory or pipeline', 'Ambiguous contact match', 'Saved, stale or retry', 'Denied or unavailable'],
    bindings: [
      { audience: 'staff', method: 'GET', path: '/api/admin/crm/contacts', purpose: 'Read permitted contacts.' },
      { audience: 'staff', method: 'POST', path: '/api/admin/crm/contacts', purpose: 'Create or review a permitted contact.' },
      { audience: 'staff', method: 'GET', path: '/api/admin/crm/pipeline', purpose: 'Read permitted opportunities.' },
      { audience: 'staff', method: 'POST', path: '/api/admin/crm/pipeline', purpose: 'Change a permitted opportunity with revision checks.' },
    ],
  },
};

// Do not change historic quotes or infer that every contradiction has been found.
const knownFindings: Record<string, string[]> = {
  'online-intake': ['The Node form and inbox are a controlled generated-source slice; client-host acceptance, PHP, retention, a real browser and trusted edge abuse controls remain open.'],
  appointments: ['The previously reported local appointment draft is not present in this restored checkpoint and has not been recovered from GitHub.'],
  'product-catalog': ['The Node slice does not yet include categories, images, import/export, availability or external stock and price synchronization. PHP, real client build, browser, host and restore acceptance remain open.'],
  esign: ['The current selector requires intake, while the runbook allows document preparation independently.'],
  invoicing: ['The selector requires accounting and the acceptance gate requires provider evidence, while the runbook permits a manual invoice mode. Keep the gate fail-closed until mode-specific checks exist.'],
  payments: ['The existing acceptance gate always requires provider evidence, including manual-payment mode. Keep it fail-closed until checks are separated by mode.'],
  ecommerce: ['The runbook allows manual payment, but the selector and older commercial scope require or bundle a gateway. Review new scope without changing existing agreements.'],
  inventory: ['The runbook allows item identifiers without a catalogue connection, while the current selector requires a separate catalogue.'],
  classes: ['The runbook allows a standalone class schedule, while the current selector requires appointments.'],
  memberships: ['The runbook permits manual plans, while the current selector and older commercial scope assume a portal and billing.'],
  'check-in': ['Guest check-in can be manual according to the runbook, while the current selector requires memberships.'],
  'door-access': ['The runbook permits manually managed controller rules, while the current selector requires memberships. Hardware and safety checks remain mandatory.'],
  'member-mobile': ['The current selector requires a customer portal, while the runbook calls for only the selected supported mobile capabilities.'],
  'point-of-sale': ['The runbook allows a scoped local till, while the current selector and acceptance gate assume extra catalogue/provider work. Fiscal and device requirements still need review.'],
};

export function moduleLayerPlan(id: string) {
  const solution = solutions.find(row => row.id === id), runbook = moduleRunbookPlans[id];
  if (!solution || !runbook) throw Error('Unknown module or missing runbook card.');
  const contract = moduleContract(id), scope = moduleDeliveryScope(id), slice = sourceSlices[id];
  const mapped = solution.modules.map(moduleId => backboneModules.find(row => row.id === moduleId)).filter((value): value is NonNullable<typeof value> => !!value);
  const runtime = (kind: 'node' | 'php') => {
    if (slice) return { state: (kind === 'node' ? 'controlled-slice' : id === 'crm' ? 'source-mapped' : 'adapter-missing') as LayerState, note: slice[kind] };
    const supports = mapped.map(row => row[kind]);
    if (!supports.length) return { state: 'not-reviewed' as LayerState, note: 'No current client-runtime mapping has been reviewed for this area.' };
    if (supports.some(row => row.status === 'adapter-required')) return { state: 'adapter-missing' as LayerState, note: supports.map(row => row.note).join(' ') };
    return { state: 'source-mapped' as LayerState, note: supports.map(row => row.note).join(' ') + ' This is a source mapping, not a runtime test.' };
  };
  const node = runtime('node'), php = runtime('php'), controlled = slice ? 'controlled-slice' as const : 'not-reviewed' as const;
  const sources = slice?.sources || [], pairs = slice?.pairs.map(pair => 'tests/pairs/' + pair + '/') || [];
  const layers: Layer[] = [
    { id: 'scope', title: 'Outcome and standalone mode', state: 'documented', summary: runbook.standaloneResult, items: runbook.buildSteps, references: ['docs/current/MODULE-IMPLEMENTATION-RUNBOOK.md'], next: 'Confirm the client-specific scope and reconcile conflicting offer or historical descriptions.' },
    { id: 'data', title: 'Data and source of truth', state: slice ? controlled : 'outline', summary: contract.authority, items: scope.inputs, references: sources, next: 'Specify exact records, fields, ownership, migrations, retention and cross-business isolation.' },
    { id: 'behavior', title: 'Backend behavior and state', state: slice ? controlled : 'outline', summary: 'Target flow: ' + contract.flow.join(' → '), items: [runbook.criticalProof], references: sources, next: contract.nextBuild },
    { id: 'security', title: 'Permissions and privacy', state: controlled, summary: slice ? 'Selected controlled tests cover only part of the workflow; actual host authentication and wider privacy are not certified.' : 'Permission, tenant, privacy and abuse behavior need an implementation-specific review.', items: ['Check server authorization, tenant isolation and sensitive fields.', 'Review export, erasure, retention and misuse for the selected workflow.'], references: pairs, next: 'Run authorized, denied, cross-business, privacy and abuse checks against the chosen runtime.' },
    { id: 'node', title: 'Node runtime', state: node.state, summary: node.note, items: [], references: sources, next: 'Verify the actual generated build and authenticated client host.' },
    { id: 'php', title: 'PHP runtime', state: php.state, summary: php.note, items: [], references: [], next: 'Implement any missing adapter and run native PHP/PDO tests on the intended host before claiming parity.' },
    { id: 'connections', title: 'Optional connections', state: 'outline', summary: 'A proposed provider or related service is not an activated integration.', items: [...solution.requires.map(value => 'Current selector prerequisite: ' + value), ...scope.relatedServices.map(value => value.id + ' · ' + value.kind + ' · ' + value.when), ...solution.providers.map(value => 'Provider option: ' + value)], references: ['lib/solution-catalog.ts', 'lib/module-delivery-scopes.ts'], next: 'Confirm the chosen mode, actual dependencies, data authority and provider evidence; keep optional services optional.' },
    { id: 'design', title: 'Website and design binding', state: slice?.bindings.length ? 'source-mapped' : 'outline', summary: slice?.bindings.length ? 'The listed Node routes are source references; another design must retain server validation and permissions.' : 'The target workflow is outlined; a reusable design-to-backend binding has not been independently verified.', items: slice ? [...slice.fields, ...slice.states] : contract.flow, references: sources, next: 'Define exact read/write models, error and empty states, accessibility and runtime parity before adapting the client design.' },
    { id: 'tests', title: 'Behavior and failure checks', state: controlled, summary: 'Critical proof: ' + runbook.criticalProof, items: contract.checks.map(row => row.expected), references: pairs, next: 'Run paired behavior and failure tests for the selected version, runtime and integration; retain actual results.' },
    { id: 'operations', title: 'Host, recovery and acceptance', state: 'not-reviewed', summary: 'A local test or generated source does not prove the actual client host, backup, restore or acceptance.', items: ['Record the selected build and configuration.', 'Verify deployment, recovery and applicable provider or device receipts.'], references: ['docs/current/VALIDATION.md'], next: 'Run relevant actual-host and recovery checks, then record client acceptance separately.' },
  ];
  return { id, title: solution.title, group: solution.group, layerPlanVersion: moduleLayerPlanVersion,
    scopeVersion: contract.scopeVersion, contractVersion: contract.version, solutionCatalogVersion, runbookSourceSha256: moduleRunbookSourceSha256,
    standaloneResult: runbook.standaloneResult, buildSteps: runbook.buildSteps, criticalProof: runbook.criticalProof,
    historicalMarker: runbook.historicalMarker, wave: runbook.wave, requiredSolutions: solution.requires,
    providerOptions: solution.providers, designBindings: slice?.bindings || [], findings: knownFindings[id] || [], layers,
    boundary: 'The runbook documents targets. Layer states and controlled source references do not certify a complete module, a real provider, an actual client host or client acceptance.' };
}
export function allModuleLayerPlans() { return solutions.map(row => moduleLayerPlan(row.id)); }

/** Project-scoped observations for individual layers; no observation implies module acceptance. */
import { moduleLayerIds, moduleLayerPlan, moduleLayerPlanVersion, type ModuleLayerId } from './module-layer-review.ts';
import { requiredText, text, timestamp, type ProjectEvent } from './project-operations-contract.ts';
export const layerEvidenceRuntimes = ['shared', 'node', 'php', 'external-service'] as const;
export const layerEvidenceKinds = ['controlled', 'intended-runtime', 'provider', 'manual-review'] as const;

export function normalizeModuleLayerCheck(raw: Record<string, unknown>, now: string) {
  const allowed = ['moduleId', 'layerId', 'layerPlanVersion', 'scopeVersion', 'contractVersion', 'solutionCatalogVersion', 'runbookSourceSha256', 'result', 'kind', 'runtime', 'build', 'configuration', 'system', 'observedAt', 'sourceReference', 'providerReference', 'actual', 'exceptions', 'failureOwner', 'recheckAfter'];
  if (Object.keys(raw).some(key => !allowed.includes(key))) throw Error('Layer check contains unsupported fields.');
  const moduleId = requiredText(raw.moduleId, 'Module', 100), plan = moduleLayerPlan(moduleId), layerId = String(raw.layerId || '');
  if (!moduleLayerIds.includes(layerId as ModuleLayerId)) throw Error('Choose a known module layer.');
  if (raw.layerPlanVersion !== moduleLayerPlanVersion || raw.scopeVersion !== plan.scopeVersion || raw.contractVersion !== plan.contractVersion || raw.solutionCatalogVersion !== plan.solutionCatalogVersion || raw.runbookSourceSha256 !== plan.runbookSourceSha256) throw Error('The module layer plan changed. Reload before recording a result.');
  const result = String(raw.result || ''), kind = String(raw.kind || ''), runtime = String(raw.runtime || '');
  if (!['passed', 'failed', 'blocked'].includes(result)) throw Error('Choose passed, failed or blocked.');
  if (!layerEvidenceKinds.includes(kind as typeof layerEvidenceKinds[number])) throw Error('Choose a known evidence environment.');
  if (!layerEvidenceRuntimes.includes(runtime as typeof layerEvidenceRuntimes[number])) throw Error('Choose a known runtime.');
  if (layerId === 'node' && runtime !== 'node' || layerId === 'php' && runtime !== 'php') throw Error('The runtime must match the runtime layer.');
  const observedAt = timestamp(raw.observedAt), recheckAfter = timestamp(raw.recheckAfter, true);
  if (Date.parse(observedAt) > Date.parse(now) + 300000) throw Error('A result cannot be observed in the future.');
  if (recheckAfter && recheckAfter <= observedAt) throw Error('A recheck must follow the observation.');
  return { moduleId, layerId, layerPlanVersion: plan.layerPlanVersion, scopeVersion: plan.scopeVersion, contractVersion: plan.contractVersion,
    solutionCatalogVersion: plan.solutionCatalogVersion, runbookSourceSha256: plan.runbookSourceSha256, result, kind, runtime,
    build: requiredText(raw.build, 'Tested build', 160), configuration: requiredText(raw.configuration, 'Tested configuration', 160),
    system: requiredText(raw.system, 'Tested system / environment', 200), observedAt, sourceReference: requiredText(raw.sourceReference, 'Source or execution receipt', 700),
    providerReference: kind === 'provider' ? requiredText(raw.providerReference, 'Provider receipt', 700) : text(raw.providerReference, 700),
    actual: requiredText(raw.actual, 'Actual observation', 1800), exceptions: result === 'passed' ? text(raw.exceptions, 1200) : requiredText(raw.exceptions, 'Failure / blocked disposition', 1200),
    failureOwner: requiredText(raw.failureOwner, 'Result / recovery owner', 254), recheckAfter,
    verification: 'Operator-recorded layer observation for this exact context; it does not certify the whole module or client acceptance.' };
}

export function moduleLayerEvidenceState(events: ProjectEvent[], moduleId: string, businessId: string, at = new Date().toISOString()) {
  if (!businessId) throw Error('A project business scope is required.');
  const plan = moduleLayerPlan(moduleId);
  const records = events.filter(event => event.type === 'module-layer-check' && event.payload.moduleId === moduleId && moduleLayerIds.includes(event.payload.layerId as ModuleLayerId) && layerEvidenceRuntimes.includes(event.payload.runtime as typeof layerEvidenceRuntimes[number]));
  const layers = plan.layers.map(layer => ({ ...layer, observations: layerEvidenceRuntimes.map(runtime => {
    const record = records.filter(event => event.payload.layerId === layer.id && event.payload.runtime === runtime).sort((a, b) => b.revision - a.revision)[0];
    if (!record) return null;
    const p = record.payload;
    const current = p.layerPlanVersion === plan.layerPlanVersion && p.scopeVersion === plan.scopeVersion && p.contractVersion === plan.contractVersion && p.solutionCatalogVersion === plan.solutionCatalogVersion && p.runbookSourceSha256 === plan.runbookSourceSha256 && p.businessId === businessId;
    const due = !!p.recheckAfter && String(p.recheckAfter) <= at;
    return { runtime, record, state: !current ? 'stale-plan' : due ? 'recheck-due' : 'recorded', result: String(p.result) };
  }).filter((value): value is NonNullable<typeof value> => value !== null) }));
  return { plan, layers, recordCount: records.length, boundary: 'Each result is an operator observation for its listed build, configuration, environment and runtime. It does not certify the module, match a running build automatically or record client acceptance.' };
}

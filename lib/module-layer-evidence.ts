/** Project-scoped observations for individual layers; no observation implies module acceptance. */
import { moduleLayerIds, moduleLayerPlan, moduleLayerPlanVersion, type ModuleLayerId } from './module-layer-review.ts';
import { requiredText, text, timestamp, type ProjectEvent } from './project-operations-contract.ts';
export const layerEvidenceRuntimes = ['shared', 'node', 'php', 'external-service'] as const;
export const layerEvidenceKinds = ['controlled', 'intended-runtime', 'provider', 'manual-review'] as const;

/** Stable public identifiers only. Do not put credentials or personal data in these fields. */
function evidenceId(value: unknown, label: string) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(value)) throw Error(label + ' must be a short identifier using letters, numbers, dot, dash, underscore or colon.');
  return value;
}

export function normalizeModuleLayerCheck(raw: Record<string, unknown>, now: string, historical?: Record<string, unknown>) {
  const allowed = ['moduleId', 'layerId', 'layerPlanVersion', 'scopeVersion', 'contractVersion', 'solutionCatalogVersion', 'runbookSourceSha256', 'result', 'kind', 'runtime', 'build', 'configuration', 'system', 'observedAt', 'sourceReference', 'providerReference', 'actual', 'exceptions', 'failureOwner', 'recheckAfter', 'checkId', 'integrationId'];
  if (Object.keys(raw).some(key => !allowed.includes(key))) throw Error('Layer check contains unsupported fields.');
  const moduleId = requiredText(raw.moduleId, 'Module', 100), plan = moduleLayerPlan(moduleId), layerId = String(raw.layerId || '');
  if (!moduleLayerIds.includes(layerId as ModuleLayerId)) throw Error('Choose a known module layer.');
  // Only the saved event for this command may supply historical versions. The
  // caller still compares the complete normalized fingerprint before replay.
  const versions = historical && historical.moduleId === moduleId && historical.layerId === layerId ? historical : plan;
  if (raw.layerPlanVersion !== versions.layerPlanVersion || raw.scopeVersion !== versions.scopeVersion || raw.contractVersion !== versions.contractVersion || raw.solutionCatalogVersion !== versions.solutionCatalogVersion || raw.runbookSourceSha256 !== versions.runbookSourceSha256) throw Error('The module layer plan changed. Reload before recording a result.');
  const result = String(raw.result || ''), kind = String(raw.kind || ''), runtime = String(raw.runtime || '');
  if (!['passed', 'failed', 'blocked'].includes(result)) throw Error('Choose passed, failed or blocked.');
  if (!layerEvidenceKinds.includes(kind as typeof layerEvidenceKinds[number])) throw Error('Choose a known evidence environment.');
  if (!layerEvidenceRuntimes.includes(runtime as typeof layerEvidenceRuntimes[number])) throw Error('Choose a known runtime.');
  if (layerId === 'node' && runtime !== 'node' || layerId === 'php' && runtime !== 'php') throw Error('The runtime must match the runtime layer.');
  // Preserve the exact legacy payload when these fields are absent: an old command
  // retry must continue to match its stored idempotency fingerprint.
  const scoped = Object.hasOwn(raw, 'checkId');
  const checkId = scoped ? evidenceId(raw.checkId, 'Check identifier') : undefined;
  const integrationId = raw.integrationId === undefined || raw.integrationId === '' ? undefined : evidenceId(raw.integrationId, 'Integration identifier');
  if (scoped && kind === 'provider' && !integrationId) throw Error('A provider result needs its integration identifier.');
  const observedAt = timestamp(raw.observedAt), recheckAfter = timestamp(raw.recheckAfter, true);
  if (Date.parse(observedAt) > Date.parse(now) + 300000) throw Error('A result cannot be observed in the future.');
  if (recheckAfter && recheckAfter <= observedAt) throw Error('A recheck must follow the observation.');
  return { moduleId, layerId, layerPlanVersion: versions.layerPlanVersion, scopeVersion: versions.scopeVersion, contractVersion: versions.contractVersion,
    solutionCatalogVersion: versions.solutionCatalogVersion, runbookSourceSha256: versions.runbookSourceSha256, result, kind, runtime,
    build: requiredText(raw.build, 'Tested build', 160), configuration: requiredText(raw.configuration, 'Tested configuration', 160),
    system: requiredText(raw.system, 'Tested system / environment', 200), observedAt, sourceReference: requiredText(raw.sourceReference, 'Source or execution receipt', 700),
    providerReference: kind === 'provider' ? requiredText(raw.providerReference, 'Provider receipt', 700) : text(raw.providerReference, 700),
    actual: requiredText(raw.actual, 'Actual observation', 1800), exceptions: result === 'passed' ? text(raw.exceptions, 1200) : requiredText(raw.exceptions, 'Failure / blocked disposition', 1200),
    failureOwner: requiredText(raw.failureOwner, 'Result / recovery owner', 254), recheckAfter,
    verification: 'Operator-recorded layer observation for this exact context; it does not certify the whole module or client acceptance.',
    ...(checkId ? { checkId } : {}), ...(integrationId ? { integrationId } : {}) };
}

export function moduleLayerEvidenceState(events: ProjectEvent[], moduleId: string, businessId: string, at = new Date().toISOString()) {
  if (!businessId) throw Error('A project business scope is required.');
  const plan = moduleLayerPlan(moduleId);
  const records = events.filter(event => event.type === 'module-layer-check' && event.payload.moduleId === moduleId && moduleLayerIds.includes(event.payload.layerId as ModuleLayerId) && layerEvidenceRuntimes.includes(event.payload.runtime as typeof layerEvidenceRuntimes[number]));
  const layers = plan.layers.map(layer => {
    const groups = new Map<string, ProjectEvent[]>();
    for (const record of records) {
      const p = record.payload;
      if (p.layerId !== layer.id) continue;
      // A different kind, business, check, integration, build, config, host or
      // plan is a different observation. It cannot supersede another result.
      const key = JSON.stringify([p.businessId ?? null, p.checkId ?? null, p.runtime, p.kind ?? null, p.integrationId ?? null, p.build ?? null, p.configuration ?? null, p.system ?? null, p.layerPlanVersion ?? null, p.scopeVersion ?? null, p.contractVersion ?? null, p.solutionCatalogVersion ?? null, p.runbookSourceSha256 ?? null]);
      const group = groups.get(key) || []; group.push(record); groups.set(key, group);
    }
    const observations = [...groups.entries()].map(([key, group]) => {
      const sorted = group.slice().sort((a, b) => b.revision - a.revision), record = sorted[0], p = record.payload;
      const current = p.layerPlanVersion === plan.layerPlanVersion && p.scopeVersion === plan.scopeVersion && p.contractVersion === plan.contractVersion && p.solutionCatalogVersion === plan.solutionCatalogVersion && p.runbookSourceSha256 === plan.runbookSourceSha256 && p.businessId === businessId;
      const due = !!p.recheckAfter && String(p.recheckAfter) <= at;
      return { key, runtime: String(p.runtime), kind: String(p.kind || 'unknown'), checkId: typeof p.checkId === 'string' ? p.checkId : '', integrationId: typeof p.integrationId === 'string' ? p.integrationId : '',
        businessMismatch: p.businessId !== businessId, legacyScope: !p.checkId || p.kind === 'provider' && !p.integrationId, record, history: sorted.slice(1), state: !current ? 'stale-plan' : due ? 'recheck-due' : 'recorded', result: String(p.result) };
    }).sort((a, b) => layerEvidenceRuntimes.indexOf(a.runtime as typeof layerEvidenceRuntimes[number]) - layerEvidenceRuntimes.indexOf(b.runtime as typeof layerEvidenceRuntimes[number]) || b.record.revision - a.record.revision);
    return { ...layer, observations };
  });
  return { plan, layers, recordCount: records.length, boundary: 'Each result is an operator observation for its listed check, integration, build, configuration, environment and runtime. It does not certify the module, match a running build automatically or record client acceptance.' };
}

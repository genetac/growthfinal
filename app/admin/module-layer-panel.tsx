'use client';
import { allModuleLayerPlans, moduleLayerPlan, type LayerState } from '@/lib/module-layer-review';
import { moduleLayerEvidenceState } from '@/lib/module-layer-evidence';
import type { ProjectDetail } from '@/lib/project-operations';
type Mutation = (operation: string, data: Record<string, unknown>) => Promise<boolean>;
const stateLabel: Record<LayerState, string> = { documented: 'Requirement documented', outline: 'Outline to verify', 'source-mapped': 'Source mapped', 'controlled-slice': 'Controlled checks on a slice', 'adapter-missing': 'Adapter needed', 'not-reviewed': 'Review needed' };
const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function ModuleLayerPanel({ id, project, mutate, onTask, busy = false }: { id: string; project?: ProjectDetail; mutate?: Mutation; onTask?: (title: string, note: string) => void; busy?: boolean }) {
  const plan = moduleLayerPlan(id), result = project ? moduleLayerEvidenceState(project.events, id, project.target.businessId || 'unconfirmed') : null;
  const layers = result?.layers || plan.layers.map(layer => ({ ...layer, observations: [] }));
  function exportPlans() {
    const blob = new Blob([JSON.stringify({ version: plan.layerPlanVersion, boundary: plan.boundary, modules: allModuleLayerPlans() }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = 'module-layer-plans.json'; link.click(); URL.revokeObjectURL(url);
  }
  return <section className="ma-review" aria-label="Module layer checks">
    <p className="ma-eyebrow">MODULE LAYERS · {plan.layerPlanVersion}</p><h3 tabIndex={-1}>{plan.title}</h3>
    <p>{plan.standaloneResult}</p>
    <p>Review data and rules first. A client design can change the presentation while server validation, permissions and recorded state remain authoritative.</p>
    <p className="po-boundary">{plan.boundary} The 61 cards describe target work; the layer list is not a claim that 610 checks have passed.</p>
    {plan.findings.length > 0 && <div className="ma-warning"><strong>Scope descriptions need reconciliation</strong><ul>{plan.findings.map(finding => <li key={finding}>{finding}</li>)}</ul></div>}
    {project?.historyLimited && <p className="ma-warning">Project history is truncated. Older observations may be outside this view.</p>}
    {!!project?.hiddenBusinessEvents && <p className="ma-warning">Some evidence is outside the current business scope or superseded by a different business qualification. It is retained but not shown here.</p>}
    <div className="ma-stages">{layers.map(layer => <article key={layer.id}>
      <header><small>{stateLabel[layer.state]}</small><h4>{layer.title}</h4></header><p>{layer.summary}</p>
      {layer.items.length > 0 && <details><summary>What to inspect</summary><ul>{layer.items.map((item, index) => <li key={index}>{item}</li>)}</ul></details>}
      {layer.id === 'design' && plan.designBindings.length > 0 && <details><summary>Observed Node route boundaries</summary><ul>{plan.designBindings.map((binding, index) => <li key={binding.audience + binding.method + binding.path + index}><code>{binding.method} {binding.path}</code> · {binding.audience} · {binding.purpose}</li>)}</ul><p>These describe source only. PHP parity and real authentication are separate checks.</p></details>}
      {layer.references.length > 0 && <details><summary>Source and test references</summary><ul>{layer.references.map(reference => <li key={reference}><code>{reference}</code></li>)}</ul><p>A reference does not mean every case or runtime passed.</p></details>}
      <p><strong>Next:</strong> {layer.next}</p>
      {layer.observations.length > 0 && <details><summary>Recorded project observations · {layer.observations.length}</summary>{layer.observations.map(observation => <article key={observation.key}>
        {observation.businessMismatch ? <p className="ma-warning">An observation belongs to a different or unconfirmed business scope. Its details are not shown here.</p> : <>
        <strong>{observation.runtime} · {observation.result} · {observation.state}</strong><p>{String(observation.record.payload.actual)}</p>
        <p>Check: {observation.checkId || 'Unspecified'} · integration: {observation.integrationId || 'Not specified'}</p>
        {observation.legacyScope && <p className="ma-warning">This older or unscoped observation does not identify its exact check or provider connection.</p>}
        <p>Build: {String(observation.record.payload.build)} · configuration: {String(observation.record.payload.configuration)} · environment: {String(observation.record.payload.system)}</p>
        <p>Evidence: {String(observation.record.payload.kind)} · observed: {String(observation.record.payload.observedAt)} · recorded by: {observation.record.actor}</p>
        <p>Receipt: {String(observation.record.payload.sourceReference)} · recovery owner: {String(observation.record.payload.failureOwner)}</p>
        {!!observation.record.payload.providerReference && <p>Provider receipt: {String(observation.record.payload.providerReference)}</p>}{!!observation.record.payload.recheckAfter && <p>Recheck after: {String(observation.record.payload.recheckAfter)}</p>}{!!observation.record.payload.exceptions && <p>Exception: {String(observation.record.payload.exceptions)}</p>}
        {observation.history.length > 0 && <details><summary>Earlier results for this exact context · {observation.history.length}</summary>{observation.history.map(previous => <article key={previous.id}>
          <strong>{String(previous.payload.result)} · {String(previous.payload.observedAt)}</strong><p>{String(previous.payload.actual)}</p>
          <p>Recorded by: {previous.actor} · receipt: {String(previous.payload.sourceReference)}</p>
          {!!previous.payload.providerReference && <p>Provider receipt: {String(previous.payload.providerReference)}</p>}{!!previous.payload.exceptions && <p>Exception: {String(previous.payload.exceptions)}</p>}
        </article>)}</details>}</>}
      </article>)}<p>{result?.boundary}</p></details>}
      {onTask && <button type="button" className="cui-secondary" onClick={() => onTask(plan.title + ' · ' + layer.title, layer.summary + '\nNext: ' + layer.next)}>Add this layer to project work</button>}
      {project && mutate && project.permissions.work && <details><summary>Record a result for this layer</summary><p>Record the exact context and receipt. Do not paste credentials or customer secrets. This does not accept a module or contact a provider.</p>
        <form key={id + ':' + layer.id + ':' + project.revision} onSubmit={event => {
          event.preventDefault(); const form = new FormData(event.currentTarget), recheck = String(form.get('recheckAfter') || '');
          void mutate('module-layer-check', { ...Object.fromEntries(form), moduleId: id, layerId: layer.id, layerPlanVersion: plan.layerPlanVersion, scopeVersion: plan.scopeVersion, contractVersion: plan.contractVersion, solutionCatalogVersion: plan.solutionCatalogVersion, runbookSourceSha256: plan.runbookSourceSha256, observedAt: new Date(String(form.get('observedAt'))).toISOString(), recheckAfter: recheck ? new Date(recheck).toISOString() : '' });
        }}><fieldset disabled={busy}><div className="po-fields">
          <label>Result<select name="result"><option value="blocked">Blocked</option><option value="failed">Failed</option><option value="passed">Passed</option></select></label>
          <label>Evidence type<select name="kind"><option value="manual-review">Manual review</option><option value="controlled">Controlled test</option><option value="intended-runtime">Intended client runtime</option><option value="provider">Provider result</option></select></label>
          <label>Runtime<select name="runtime" defaultValue={layer.id === 'node' ? 'node' : layer.id === 'php' ? 'php' : 'shared'}>{layer.id !== 'node' && layer.id !== 'php' && <option value="shared">Shared / planning</option>}{layer.id !== 'php' && <option value="node">Node.js</option>}{layer.id !== 'node' && <option value="php">PHP</option>}{layer.id !== 'node' && layer.id !== 'php' && <option value="external-service">External / human service</option>}</select></label>
          <label>Check identifier<input name="checkId" required maxLength={100} defaultValue="general" pattern="[A-Za-z0-9][A-Za-z0-9._:-]*"/></label>
          <label>Integration identifier · required for provider results<input name="integrationId" maxLength={100} pattern="[A-Za-z0-9][A-Za-z0-9._:-]*"/></label>
          <label>Observed at · local time<input name="observedAt" type="datetime-local" required defaultValue={localNow()}/></label>
          <label>Build / source revision<input name="build" required maxLength={160}/></label><label>Configuration revision<input name="configuration" required maxLength={160}/></label>
          <label>Environment<input name="system" required maxLength={200}/></label><label>Recheck after · optional<input name="recheckAfter" type="datetime-local"/></label>
          <label className="po-wide">What was observed<textarea name="actual" required maxLength={1800} rows={3}/></label><label className="po-wide">Source / execution receipt<input name="sourceReference" required maxLength={700}/></label>
          <label className="po-wide">Provider receipt · required for a provider result<input name="providerReference" maxLength={700}/></label><label className="po-wide">Exception or blocked-work disposition<textarea name="exceptions" maxLength={1200} rows={2}/></label>
          <label className="po-wide">Result / recovery owner<input name="failureOwner" required maxLength={254}/></label>
        </div><button className="cui-secondary">Record this layer result</button></fieldset></form>
      </details>}
    </article>)}</div><button type="button" className="cui-secondary ma-export" onClick={exportPlans}>Export all 61 layer plans</button>
  </section>;
}

'use client';
import {useState} from 'react';
import {solutions} from '@/lib/solution-catalog';
import {moduleEvidenceState} from '@/lib/module-delivery-evidence';
import type {ProjectDetail} from '@/lib/project-operations';
type Mutation=(operation:string,data:Record<string,unknown>)=>Promise<boolean>;
const localNow=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
export function ModuleEvidencePanel({project:p,mutate,busy}:{project:ProjectDetail;mutate:Mutation;busy:boolean}){
 const [id,setId]=useState(p.target.selection.flatMap(s=>s.solutionIds)[0]||'website'),state=moduleEvidenceState(p.events,id,new Date().toISOString(),p.target.businessId||'unconfirmed'),c=state.contract,q=state.qualification?.payload;
 const declared=Array.isArray(q?.providerRequirements)?q.providerRequirements.map(String).join(', '):'';
 const intendedCount=state.checks.filter(check=>check.state==='passed'&&check.record?.payload.kind==='intended-runtime'&&!check.record.payload.exceptions).length;
 return <details className="po-form me-evidence-panel"><summary>Transfer qualification, checks & client acceptance</summary>
  <label>Module<select value={id} onChange={e=>setId(e.target.value)}>{solutions.map(s=><option value={s.id} key={s.id}>{s.title}</option>)}</select></label>
  <p><strong>{state.state}</strong> · {intendedCount}/{state.checks.length} intended-runtime checks passed · {state.staleRecords} records from another scope/build/configuration</p>
  <p>{state.boundary}</p>
  {!state.providerEvidenceSatisfied&&<p className="ma-warning">Record a current result for every declared provider integration before client review. Older unscoped provider notes remain in history and cannot satisfy this gate.</p>}
  {p.historyLimited&&<p className="ma-warning">The event history is truncated. Review the full archive; provider recording and client acceptance are blocked.</p>}
  {!!p.hiddenBusinessEvents&&<p className="ma-warning">Some evidence is outside the current business scope or superseded by a different business qualification. It is retained but not shown here.</p>}
  {c.deferred?<p className="ma-warning">Reference only. General AI OS qualification and execution are excluded.</p>:<>
   <details><summary>Qualify this source for this client</summary><p>{c.quoteGate}</p>
    {p.permissions.approve?<form key={id+':qualification:'+p.revision} onSubmit={e=>{
     e.preventDefault();const f=new FormData(e.currentTarget),raw=String(f.get('providerRequirements')||'');
     const providerRequirements=raw.split(',').map(value=>value.trim()).filter(Boolean);
     void mutate('module-qualification',{moduleId:id,...Object.fromEntries(f),providerRequirements});
    }}><fieldset disabled={busy}><div className="po-fields">
     <label>Runtime<select name="runtime" defaultValue={String(q?.runtime||'node')}><option value="node">Node.js</option><option value="php">PHP</option><option value="external-service">External / human service</option></select></label>
     <label>Build / source revision<input name="build" required maxLength={160} defaultValue={String(q?.build||'')}/></label>
     <label>Configuration revision<input name="configuration" required maxLength={160} defaultValue={String(q?.configuration||'')}/></label>
     <label>Client system / environment<input name="system" required maxLength={200} defaultValue={String(q?.system||'')}/></label>
     {c.presetRequired&&<label className="po-wide">Working supported preset evidence<input name="presetReference" required maxLength={600}/></label>}
     {([['capacityReference','Approved scope / delivery capacity reference'],['isolationReference','Identity, data & permission isolation evidence'],['recoveryReference','Recovery & handover evidence']] as const).map(([key,label])=><label className="po-wide" key={key}>{label}<input name={key} required maxLength={600}/></label>)}
     <label className="po-wide">Provider and operation identifiers · comma-separated{c.requiresProviderEvidence?' · required':''}<input name="providerRequirements" required={c.requiresProviderEvidence} maxLength={2019} defaultValue={declared} placeholder="e.g. stripe:merchant-a:payment, stripe:merchant-a:refund"/></label>
     <p className="po-wide">List every selected provider, account, device and operation using nonsecret identifiers. This list is operator-declared and is not automatically compared with the running configuration. Manual-only modes keep the existing provider gate until mode-specific qualification is implemented.</p>
    </div><button className="cui-primary">Record qualification references</button></fieldset></form>:<p>Administrator approval is required for qualification.</p>}
   </details>
   <div className="me-check-ledger">{state.checks.map(check=><details key={check.id}><summary>{check.id} · {check.state}</summary><p><strong>Expected:</strong> {check.expected}</p>
    {check.record&&<><p><strong>Actual:</strong> {String(check.record.payload.actual)}</p><p>{String(check.record.payload.kind)} · {String(check.record.payload.observedAt)} · {check.record.actor}</p><p>Receipt: {String(check.record.payload.sourceReference)}</p>{!!check.record.payload.exceptions&&<p>Exception: {String(check.record.payload.exceptions)}</p>}{check.record.payload.kind!=='intended-runtime'&&<p className="ma-warning">A separate intended-runtime result is still required for this check.</p>}</>}
    {p.permissions.work&&<form key={id+check.id+p.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),observedAt=new Date(String(f.get('observedAt'))).toISOString();void mutate('module-check',{...Object.fromEntries(f),moduleId:id,checkId:check.id,contractVersion:c.version,scopeVersion:c.scopeVersion,observedAt});}}><fieldset disabled={busy}><div className="po-fields">
     <label>Result<select name="result"><option value="blocked">Blocked</option><option value="failed">Failed</option><option value="passed">Passed</option></select></label>
     <label>Evidence environment<select name="kind"><option value="controlled">Controlled / sample</option><option value="intended-runtime">Intended client runtime</option></select></label>
     <label>Runtime<select name="runtime" defaultValue={String(q?.runtime||'node')}><option value="node">Node.js</option><option value="php">PHP</option><option value="external-service">External / human service</option></select></label>
     <label>Observed at · local time<input name="observedAt" type="datetime-local" required defaultValue={localNow()}/></label>
     {([['build','Tested build',160],['configuration','Tested configuration',160],['system','Tested system / environment',200]] as const).map(([key,label,max])=><label key={key}>{label}<input name={key} required maxLength={max} defaultValue={String(q?.[key]||'')}/></label>)}
     <label className="po-wide">Actual observation<textarea name="actual" required maxLength={1800} rows={3}/></label>
     <label className="po-wide">Source / execution receipt<input name="sourceReference" required maxLength={700}/></label>
     <label className="po-wide">Exceptions / failure disposition<textarea name="exceptions" maxLength={1200} rows={2}/></label>
     <label className="po-wide">Result / recovery owner<input name="failureOwner" required maxLength={254}/></label>
    </div><button className="cui-secondary">Append this check result</button></fieldset></form>}
   </details>)}</div>
   {state.providers.length>0&&<div className="me-check-ledger"><h3>Declared provider integrations</h3>{state.providers.map(provider=><details key={provider.integrationId}>
    <summary>{provider.integrationId} · {provider.state}</summary>
    {provider.record&&<><p>{String(provider.record.payload.actual)}</p><p>Recorded by {provider.record.actor} · {String(provider.record.payload.observedAt)}</p><p>Execution receipt: {String(provider.record.payload.sourceReference)}</p>{!!provider.record.payload.providerReference&&<p>Provider receipt: {String(provider.record.payload.providerReference)}</p>}{!!provider.record.payload.exceptions&&<p>Exception: {String(provider.record.payload.exceptions)}</p>}</>}
    {p.permissions.work&&<form key={id+provider.integrationId+p.revision} onSubmit={e=>{
     e.preventDefault();const f=new FormData(e.currentTarget),recheck=String(f.get('recheckAfter')||'');
     void mutate('module-provider-check',{...Object.fromEntries(f),moduleId:id,qualificationId:state.qualification?.id,integrationId:provider.integrationId,observedAt:new Date(String(f.get('observedAt'))).toISOString(),recheckAfter:recheck?new Date(recheck).toISOString():''});
    }}><fieldset disabled={busy||!state.qualificationCurrent||!p.target.identityConfirmed||p.historyLimited}><div className="po-fields">
     <label>Result<select name="result"><option value="blocked">Blocked</option><option value="failed">Failed</option><option value="passed">Passed</option></select></label>
     <label>Observed at · local time<input name="observedAt" type="datetime-local" required defaultValue={localNow()}/></label>
     <label>Recheck after · optional<input name="recheckAfter" type="datetime-local"/></label>
     <label className="po-wide">Actual observation<textarea name="actual" required maxLength={1800} rows={3}/></label>
     <label className="po-wide">Source / execution receipt<input name="sourceReference" required maxLength={700}/></label>
     <label className="po-wide">Provider receipt · required for a passed result<input name="providerReference" maxLength={700}/></label>
     <label className="po-wide">Exceptions / failure disposition<textarea name="exceptions" maxLength={1200} rows={2}/></label>
     <label className="po-wide">Result / recovery owner<input name="failureOwner" required maxLength={254}/></label>
    </div><button className="cui-secondary">Record this integration result</button></fieldset></form>}
   </details>)}</div>}
   {p.permissions.approve&&<details><summary>Record separate client acceptance</summary><p>Every current check needs passing intended-runtime evidence without open exceptions, and each declared provider needs its own passing result. A controlled test, old build or legacy “accepted” note cannot satisfy this gate.</p><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void mutate('module-client-acceptance',{moduleId:id,acceptedAt:new Date(String(f.get('acceptedAt'))).toISOString(),clientReference:f.get('clientReference'),note:f.get('note')});}}><fieldset disabled={busy||!state.readyForClientReview||p.historyLimited}><label>Client approval date · local time<input name="acceptedAt" type="datetime-local" required defaultValue={localNow()}/></label><label>Exact client acceptance reference<input name="clientReference" required maxLength={700}/></label><label>Accepted boundaries and handover<textarea name="note" required maxLength={1500}/></label><button className="cui-primary">Record client approval reference</button></fieldset></form></details>}
  </>}<p className="po-boundary">Scope, build, configuration, provider or permissions changes require new evidence. Previous records remain in project history. No external request runs from these forms.</p>
 </details>;
}

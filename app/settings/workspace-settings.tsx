'use client';
import { useEffect, useState } from 'react';
import type { WorkspaceSnapshot } from '@/lib/types';
import { integrationPresentation, type DiscoveryReadiness } from '@/lib/settings-presentation';
import { IntegrationConnections } from './integration-connections';
import {ApiRecovery} from './api-recovery';
import { WorkspaceFrame } from '../ui/workspace-frame';
import { WorkspaceIcon as Icon } from '../ui/workspace-icon';
export function WorkspaceSettings({embedded=false}:{embedded?:boolean}={}) {
  const [discovery, setDiscovery] = useState<DiscoveryReadiness | null>(null);

  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => { const controller = new AbortController();
    void fetch('/api/workspace', { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]) }).then(async response => { const data = await response.json() as WorkspaceSnapshot & { error?: string }; if (!response.ok) throw Error(data.error || 'Settings unavailable.'); return data; }).then(data => { if (!controller.signal.aborted) {setWorkspace(data);setError('');} }).catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [retry]);
  useEffect(()=>{
    const controller=new AbortController();
    void fetch('/api/discovery/status?live=1',{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(7000)])}).then(async response=>{const data=await response.json() as DiscoveryReadiness & {error?:string};if(!response.ok)throw Error(data.error||'Source status unavailable.');return data as DiscoveryReadiness;}).then(data=>{if(!controller.signal.aborted)setDiscovery(data);}).catch(cause=>{if(!controller.signal.aborted)setDiscovery({configured:false,provider:'unknown',detail:cause.message});});
    return()=>controller.abort();
  },[retry]);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const fields = Object.fromEntries(new FormData(event.currentTarget)); setBusy(true); setError(''); setNotice('');
    try { const response = await fetch('/api/workspace', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(fields) }); const data = await response.json() as WorkspaceSnapshot & { error?: string }; if (!response.ok) throw Error(data.error || 'Settings could not be saved.'); setWorkspace(data); setNotice('Workspace branding saved.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Save failed.'); } finally { setBusy(false); }
  }
  return <WorkspaceFrame embedded={embedded} active="settings" businesses={workspace?.businesses.map(business=>({id:business.id,name:business.name}))||[]}>
    <section className="gw-page-heading"><div><p className="cui-eyebrow">WORKSPACE SETTINGS</p><h1>A clear view of your setup.</h1><p>Branding, research sources and account access — in one place.</p></div><button className="cui-secondary" onClick={()=>setRetry(value=>value+1)}>Refresh status</button></section>
    <div className="gw-settings-content">{error&&<p className="gw-settings-notice" role="alert">{error}<button onClick={()=>setRetry(value=>value+1)}>Retry loading</button></p>}{notice&&<p className="gw-settings-notice" role="status">{notice}</p>}{!workspace&&!error&&<p>Loading settings…</p>}
    {workspace&&<><div className="gw-settings-grid"><section className="gw-settings-card"><header><span><Icon name="grid"/></span><div><h2>Workspace branding</h2><p>Agency and report identity</p></div></header>{workspace.access.canManageTeam?<form className="gw-settings-form" onSubmit={save}><label>Brand name<input name="brandName" defaultValue={workspace.branding.brandName} required/></label><div><label>Accent colour<input type="color" name="accentColor" defaultValue={workspace.branding.accentColor||'#7160df'}/></label><label>Logo URL<input type="url" name="logoUrl" defaultValue={workspace.branding.logoUrl}/></label></div><button className="cui-primary" disabled={busy}>{busy?'Saving…':'Save settings'}</button></form>:<p>Your role can read settings. An administrator can change branding.</p>}</section>
    <section className="gw-settings-card"><header><span><Icon name="research"/></span><div><h2>Research sources</h2><p>Actual source configuration</p></div></header><div className="gw-connection-row"><div><strong>Maps discovery</strong><small>{discovery?.provider==='growth-os-browser'?'Growth OS browser collector':discovery?.provider==='google-places'?'Optional Places adapter':'No Maps source configured'}</small></div><span className={'dw-badge '+(discovery?.configured&&discovery.reachable!==false?'dw-observed':'dw-missing')}>{discovery?.reachable===true?'Reachable':discovery?.reachable===false?'Unavailable':discovery?.configured?'Configured':'Needs setup'}</span></div><div className="gw-connection-row"><div><strong>Public website research</strong><small>Website crawling and public-evidence plans</small></div><span className="dw-badge dw-observed">Included</span></div><p>{discovery?.detail||'Checking source configuration…'}</p><details className="gw-settings-detail"><summary>Local and hosted setup instructions</summary><p>Local: run <code>npm.cmd run local:start</code>. It starts the app and collector together. Scout and Google Places are optional.</p><p>Hosted: connect an HTTPS collector using server-side <code>GROWTH_OS_COLLECTOR_URL</code> and <code>GROWTH_OS_COLLECTOR_TOKEN</code>. The hosted app cannot reach your PC’s localhost collector.</p><p>Google Places can be enabled separately with a server key and <code>GROWTH_OS_PLACES_ENABLED=true</code>. Its requests can incur provider charges.</p></details></section></div>
    <IntegrationConnections businesses={workspace.businesses} onChanged={()=>setRetry(value=>value+1)}/><section className="gw-settings-card"><header><span><Icon name="analysis"/></span><div><h2>AI interpretation</h2><p>Optional model access for ideas and plan reviews</p></div><a className="cui-secondary" href="/admin?view=ai">Open AI Router <Icon name="arrow" size={14}/></a></header><div className="gw-connection-row"><div><strong>Primary AI route</strong><small>Credentials are stored server-side. Provider usage follows your account pricing.</small></div><span className="dw-badge dw-optional">{workspace.aiProviderConnection?.status||'Not connected'}</span></div></section>
    <section className="gw-settings-card"><header><span><Icon name="folder"/></span><div><h2>Business access & controls</h2><p>Manage each business’s accounts and implementation permissions</p></div></header>{workspace.businesses.length?workspace.businesses.map(business=><div className="gw-connection-row" key={business.id}><div><strong>{business.name}</strong><small>{[business.city,business.country].filter(Boolean).join(' · ')}</small></div><a href={'/app?view=analysis&businessId='+encodeURIComponent(business.id)}>Dossier ↗</a><a href={'/app/advanced?view=controls&businessId='+encodeURIComponent(business.id)}>Manage access ↗</a></div>):<p>No businesses yet. <a href="/app?view=scan">Start research</a> when you are ready.</p>}</section>
    {workspace.access.canManageTeam&&<ApiRecovery/>}
    <details className="gw-settings-card gw-integration-catalog"><summary><span><Icon name="integrations"/>Available integrations</span><small>{workspace.integrations.length} options · expand to inspect</small><Icon name="chevron" size={17}/></summary><p>A catalog entry does not mean an account is connected. Configuration and verification are shown separately.</p><div className="gw-settings-catalog-grid">{workspace.integrations.map(integration=>{const state=integrationPresentation(integration,discovery);return <article key={integration.id}><strong>{integration.label}</strong><span className={'dw-badge '+(state.ready?'dw-observed':'dw-optional')}>{state.label}</span><p>{integration.description}</p></article>;})}</div></details>
    </>}
    </div>
  </WorkspaceFrame>;
}

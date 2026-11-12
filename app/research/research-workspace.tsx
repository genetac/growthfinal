'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { businessLinkLabels, classifyBusinessLink } from '@/lib/business-link-classification';
import { currentResearchJob, researchInbox, researchState, researchStateLabels, researchTitle, websiteResearchPrefill, type ResearchRequest } from '@/lib/research-workspace-model';
import { UnifiedDossier } from '../unified-dossier';
import { MapsWorkspace } from './maps-workspace';
import { browserRequestId } from '@/lib/browser-request-id';
import { WorkspaceIcon as Icon } from '../ui/workspace-icon';
import {confirmResearchSelection} from '@/lib/research-batch-confirmation';

type Summary = { pending: number; running: number; attention: number };
type SourceStatus = { configured: boolean; workspaceView?: boolean; detail: string; progress?: { stage: string; detail: string } | null };
const freshQuery = { mode: 'business', business: '', category: '', website: '', city: '', country: '' };
async function api(body: Record<string, unknown>): Promise<ResearchRequest> {
  const response = await fetch('/api/research-requests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(body.operation === 'run' ? 330000 : body.operation === 'discover' ? 125000 : 20000) });
  const result = await response.json() as { request?: ResearchRequest; error?: string };
  if (!response.ok || !result.request?.id) throw Error(result.error || 'The server did not acknowledge this action. Reload the saved search before retrying.');
  return result.request;
}
export function ResearchWorkspace({ embedded = false, onSummaryChange, onOpenDossier }: { embedded?: boolean; onSummaryChange?: (summary: Summary) => void; onOpenDossier?: (businessId: string) => void }) {
  const [current, setCurrent] = useState<ResearchRequest | null>(null), [requests, setRequests] = useState<ResearchRequest[]>([]);
  const [query, setQuery] = useState(freshQuery), [busy, setBusy] = useState(''), [error, setError] = useState('');
  const [source, setSource] = useState<SourceStatus | null>(null), [hydrated, setHydrated] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(true), [showSourceTools, setShowSourceTools] = useState(false);
  const [report, setReport] = useState<{ id: string; url: string } | null>(null);
  const [batch,setBatch]=useState({requestId:'',revision:0,ids:[] as string[]});
  const selectedCandidates=batch.requestId===current?.id&&batch.revision===current.revision?batch.ids.filter(id=>current.candidates.some(row=>row.id===id&&row.decision==='pending')):[];
  const activeId = useRef(''), epoch = useRef(0), generation = useRef(0), inFlight = useRef(false);
  const freshSearch = useRef(false);
  const runningJobs = useRef(new Set<string>()), mounted = useRef(true);
  const save = useCallback((request: ResearchRequest) => {
    if (!mounted.current) return;
    setRequests(previous => [request, ...previous.filter(row => row.id !== request.id)]);
    if (activeId.current === request.id) { epoch.current++; setCurrent(request); }
  }, []);
  const choose = useCallback((request: ResearchRequest) => {
    activeId.current = request.id; epoch.current++; setCurrent(request);
    setQuery({ ...freshQuery, ...request.query }); setError(''); setShowSourceTools(false);
    localStorage.setItem('growthResearchLastRequest', request.id);
    const url = new URL(location.href); url.searchParams.set('requestId', request.id); url.searchParams.set('view', 'scan'); url.searchParams.delete('businessId'); url.searchParams.delete('website');
    history.replaceState({}, '', url.pathname + url.search);
  }, []);
  const refresh = useCallback(async () => {
    const id = activeId.current, version = epoch.current;
    const read = async (suffix: string) => {
      const response = await fetch('/api/research-requests' + suffix, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
      const payload = await response.json() as { requests: ResearchRequest[]; error?: string };
      if (!response.ok) throw Error(payload.error || 'Saved research could not be loaded.');
      return payload.requests;
    };
    const [index, selected] = await Promise.all([read(''), id ? read('?requestId=' + encodeURIComponent(id)) : Promise.resolve([])]);
    if (!mounted.current || version !== epoch.current) return;
    setRequests(index);
    if (id && activeId.current === id && selected[0]) setCurrent(selected[0]);
  }, []);
  const refreshSource = useCallback(async () => {
    try {
      const response = await fetch('/api/discovery/status?live=1', { cache: 'no-store', signal: AbortSignal.timeout(7000) });
      if (response.ok && mounted.current) setSource(await response.json() as SourceStatus);
    } catch { /* A source health check must not replace the persisted result. */ }
  }, []);
  useEffect(() => {
    mounted.current = true;
    const params=new URL(location.href).searchParams,website=websiteResearchPrefill(location.search);
    activeId.current = params.get('requestId') || (website?'':localStorage.getItem('growthResearchLastRequest') || '');
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (website && website.length <= 1500) setQuery({ ...freshQuery, mode: 'website', website });
      setHydrated(true);
    });
    const initial=setTimeout(()=>{void refresh().catch(cause=>setError(cause.message));void refreshSource();},0);
    const timer = setInterval(() => void refresh().catch(cause => { if (mounted.current) setError(cause.message); }), 5000);
    const focus = () => { void refresh().catch(() => {}); void refreshSource(); };
    window.addEventListener('focus', focus);
    return () => { active = false; mounted.current = false; clearTimeout(initial);clearInterval(timer); window.removeEventListener('focus', focus); };
  }, [refresh, refreshSource]);
  useEffect(() => {const timer=setTimeout(()=>{if(current?.candidates.length)setSearchExpanded(false);},0);return()=>clearTimeout(timer);},[current?.id,current?.candidates.length]);
  useEffect(() => {
    const sync = () => { const id = new URL(location.href).searchParams.get('requestId'); if (id && id !== activeId.current) { activeId.current = id; epoch.current++; void refresh().catch(cause => setError(cause.message)); } };
    window.addEventListener('popstate',sync); return ()=>window.removeEventListener('popstate',sync);
  }, [refresh]);
  useEffect(() => {
    const timer = setTimeout(() => { if (current && !inFlight.current) setQuery({ ...freshQuery, ...current.query }); }, 0);
    return () => clearTimeout(timer);
  }, [current?.id]);
  useEffect(() => {
    if (busy !== 'discover' && !requests.some(request => request.identity_state === 'confirmed' && ['queued','running'].includes(researchState(request)))) return;
    const timer = setInterval(() => void refreshSource(), 3000);
    return () => clearInterval(timer);
  }, [busy, requests, refreshSource]);
  const inbox = researchInbox(requests);
  useEffect(() => { onSummaryChange?.({ pending: inbox.pendingCount, running: inbox.running.length, attention: inbox.attention.length }); }, [inbox.pendingCount, inbox.running.length, inbox.attention.length, onSummaryChange]);
  // The server owns each job lease. The workspace keeps accepted jobs moving
  // even while another saved search or the Businesses view is open.
  const workKey = requests.filter(request => request.identity_state === 'confirmed' && ['queued', 'running'].includes(researchState(request))).map(request => request.id).sort().join('|');
  useEffect(() => {
    const tick = () => {
      for (const id of workKey.split('|').filter(Boolean)) {
        if (runningJobs.current.has(id) || runningJobs.current.size >= 1) continue;
        runningJobs.current.add(id);
        void api({ operation: 'run', requestId: id }).then(save).catch(cause => { if (mounted.current && activeId.current === id) setError(cause.message); }).finally(() => runningJobs.current.delete(id));
      }
    };
    const start = setTimeout(tick, 250), timer = setInterval(tick, 15000);
    return () => { clearTimeout(start); clearInterval(timer); };
  }, [workKey, save]);
  useEffect(() => () => { if (report) URL.revokeObjectURL(report.url); }, [report]);

  async function act(operation: string, extra: Record<string, unknown> = {}) {
    if (!current || inFlight.current) return;
    inFlight.current = true; setBusy(operation); setError('');
    try { const accepted = await api({ operation, requestId: current.id, revision: current.revision, ...extra }); save(accepted); await refresh(); if (operation === 'confirm-candidate' && accepted.identity_state === 'confirmed' && accepted.selected_business_id) onOpenDossier?.(accepted.selected_business_id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Action failed.'); }
    finally { inFlight.current = false; setBusy(''); }
  }
  async function confirmSelected(){
    if(!current||inFlight.current)return;
    inFlight.current=true;setBusy('confirm-selected');setError('');
    try{await confirmResearchSelection(current,selectedCandidates,api,save);setBatch({requestId:'',revision:0,ids:[]});}
    catch(cause){setError(cause instanceof Error?cause.message:'Some confirmations need review. Reload the saved results.');}
    finally{inFlight.current=false;setBusy('');await refresh().catch(cause=>setError(cause.message));}
  }
  async function discover(resume?: ResearchRequest, fromCurrentView = false) {
    if (inFlight.current) return;
    const input = resume?.query || { ...query, business: query.mode === 'business' ? query.business : '', category: query.mode === 'market' ? query.category : '', website: query.mode === 'website' ? query.website : '' }, key = 'growthResearchQuery:' + JSON.stringify(input);
    const id = resume?.id || (!freshSearch.current && localStorage.getItem(key)) || 'request_' + browserRequestId();
    freshSearch.current = false;
    localStorage.setItem(key, id);
    const version = ++generation.current;
    inFlight.current = true; setBusy('discover'); setError('');
    if (!resume) { activeId.current = ''; epoch.current++; setCurrent(null); }
    try {
      const created = await api({ operation: 'create', id, ...input });
      if (version !== generation.current) return;
      choose(created); save(created);
      if (created.identity_state !== 'confirmed') {
        const result = await api({ operation: 'discover', requestId: created.id, revision: created.revision, retry: true, sourceMode: fromCurrentView ? 'current-view' : 'search' });
        if (version === generation.current) save(result);
      }
    } catch (cause) { if (version === generation.current) setError(cause instanceof Error ? cause.message : 'Discovery failed.'); }
    finally { if (version === generation.current) { inFlight.current = false; setBusy(''); void refreshSource(); } }
  }
  async function cancel() {
    generation.current++; inFlight.current = true; setBusy('cancel');
    if (!current) { activeId.current = ''; epoch.current++; inFlight.current = false; setBusy(''); return; }
    try { save(await api({ operation: 'cancel-discovery', requestId: current.id })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Cancellation failed.'); }
    finally { inFlight.current = false; setBusy(''); }
  }
  function newSearch() {
    if (inFlight.current) return;
    activeId.current = ''; epoch.current++; setCurrent(null); setQuery(freshQuery); setError(''); setSearchExpanded(true); setShowSourceTools(false);
    freshSearch.current = true;
    localStorage.removeItem('growthResearchLastRequest');
    const url = new URL(location.href); url.searchParams.delete('requestId'); url.searchParams.delete('businessId'); url.searchParams.set('view', 'scan'); history.replaceState({}, '', url.pathname + url.search);
  }
  async function prepareReport() {
    if (!current || inFlight.current) return;
    setBusy('report'); setError('');
    try {
      const response = await fetch('/api/research-requests/report?requestId=' + encodeURIComponent(current.id), { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw Error('The saved report could not be prepared.');
      setReport({ id: current.id, url: URL.createObjectURL(await response.blob()) });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Report unavailable.'); }
    finally { setBusy(''); }
  }
  const state = busy === 'discover' ? 'discovering' : current ? researchState(current) : 'not-started';
  const job = current ? currentResearchJob(current) : undefined;
  const candidates = current?.candidates.filter(candidate => candidate.decision !== 'rejected') || [];
  const confirmed = current?.identity_state === 'confirmed', hasResults = candidates.length > 0;
  const pendingCount = candidates.filter(candidate => candidate.decision === 'pending').length;
  const phase = current?.identity_state === 'confirmed' ? (['partial', 'completed'].includes(state) ? 3 : 2) : candidates.length ? 1 : 0;
  const sourceQuery = current?.query || query;
  const mapsUrl = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([sourceQuery.mode === 'market' ? sourceQuery.category : sourceQuery.business, sourceQuery.city, sourceQuery.country].filter(Boolean).join(', '));
  return <section className={`research-workspace${embedded ? ' research-embedded' : ''}`} data-testid="research-workspace">
    {!embedded && <nav className="research-nav"><a href="/app">Growth OS</a><a href="/settings">Settings</a></nav>}
    <div className="research-heading"><div><p className="research-eyebrow">YOUR RESEARCH DESK</p>{embedded ? <h2>Your next business, understood.</h2> : <h1>Your next business, understood.</h1>}<p>Find the right business. Confirm it. Open one clear dossier.</p></div>{current && <button className="research-secondary" disabled={!!busy} onClick={newSearch}>+ New search</button>}</div>
    <div className="research-desk">
      <div className="research-main">
        {confirmed && <button className="research-secondary research-tools-toggle" aria-expanded={showSourceTools} onClick={()=>setShowSourceTools(value=>!value)}>{showSourceTools?'Hide search & source tools':'Show saved search & source tools'}</button>}
        {confirmed && error && <p role="alert">{error}</p>}
        <div hidden={confirmed && !showSourceTools}>
        {hasResults && <div className="research-query-summary"><div><Icon name="search" size={18}/><span><strong>{current?researchTitle(current):'Saved search'}</strong><small>{[sourceQuery.city,sourceQuery.country].filter(Boolean).join(' · ')} · saved search</small></span></div><button className="research-secondary" disabled={!!busy} onClick={()=>setSearchExpanded(value=>!value)}>{searchExpanded?'Minimize':'Edit search'}</button></div>}
        <div hidden={hasResults && !searchExpanded}>
        <form className="research-query" onSubmit={event => { event.preventDefault(); void discover(); }}>
          <div className="research-modes" role="tablist" aria-label="Search type">{[['business','One business'],['market','Businesses in an area'],['website','Website audit']].map(([value, title]) => <button key={value} id={'mode-'+value} type="button" role="tab" aria-selected={query.mode === value} aria-controls="research-query-panel" disabled={!!busy} onClick={() => setQuery(previous => ({ ...previous, mode: value }))}>{title}</button>)}</div>
          <fieldset id="research-query-panel" role="tabpanel" aria-labelledby={'mode-'+query.mode} disabled={!hydrated || !!busy}>
            <label className="research-query-primary">{query.mode === 'business' ? 'Business name' : query.mode === 'market' ? 'What kind of business?' : 'Website address'}<input name={query.mode === 'website' ? 'website' : query.mode === 'market' ? 'category' : 'business'} type={query.mode === 'website' ? 'url' : 'text'} placeholder={query.mode === 'business' ? 'Alma Chaab' : query.mode === 'market' ? 'Restaurants, dentists, car repair…' : 'https://example.com'} value={query[query.mode === 'website' ? 'website' : query.mode === 'market' ? 'category' : 'business']} onChange={event => { const field = query.mode === 'website' ? 'website' : query.mode === 'market' ? 'category' : 'business'; setQuery(previous => ({ ...previous, [field]: event.target.value })); }} required /></label>
            {query.mode !== 'website' && <><label>City or area<input name="city" placeholder="Kėdainiai" value={query.city} onChange={event => setQuery(previous => ({ ...previous, city: event.target.value }))} required={query.mode === 'market'} /></label><label>Country<input name="country" placeholder="Lithuania" value={query.country} onChange={event => setQuery(previous => ({ ...previous, country: event.target.value }))} /></label></>}
            <button className="research-search-button" type="submit">{busy === 'discover' ? 'Searching…' : query.mode === 'website' ? 'Find this website' : query.mode === 'market' ? 'Find businesses' : 'Find business'}<span aria-hidden="true">↗</span></button>
          </fieldset>
          <p className="research-helper">{query.mode === 'market' ? 'Up to 10 observed listings per search. Confirm the businesses you want to research; the area list stays saved.' : query.mode === 'website' ? 'Reads a public page first. You confirm the business before the website audit starts.' : 'Checks public Maps listings. You choose the exact branch before research starts.'}</p>
        </form></div>
        <ol className="research-steps" aria-label="Research progress">{['Search', 'Confirm', 'Research', 'Dossier'].map((title, index) => <li key={title} className={index === phase ? 'current' : index < phase ? 'done' : ''} aria-current={index === phase ? 'step' : undefined}><span>{index < phase ? '✓' : index + 1}</span><strong>{title}</strong></li>)}</ol>
        <section className={'research-status research-status-'+state} aria-live="polite" data-testid="workflow-state"><div><span className="research-status-dot" /><strong>{state === 'discovering' && source?.progress?.stage === 'waiting-consent' ? 'Google needs your consent choice' : state === 'failed' && current?.identity_state === 'confirmed' ? 'Research needs attention' : researchStateLabels[state] || state}</strong></div><p>{state === 'discovering' ? source?.progress?.detail || 'Opening the source and reading a bounded set of public results. Found businesses will appear below.' : error || current?.last_error || (pendingCount ? `${pendingCount} ${pendingCount === 1 ? 'business needs' : 'businesses need'} your confirmation. Research starts after you accept.` : state === 'no-matches' ? 'The source completed this search without a matching listing. Try a different name or area.' : current?.identity_state === 'confirmed' ? job?.error || job?.result.planError || job?.result.missingEvidence || 'Identity accepted. Public research starts automatically and saves to the unified dossier.' : 'Choose a search type and enter the business, area, or website.')}</p>
          {error && <span role="alert" className="research-helper">The action was not acknowledged. Saved work remains in the inbox.</span>}
          {state === 'discovering' ? <button className="research-secondary" disabled={busy === 'cancel'} onClick={() => void cancel()}>Stop search</button> : current && current.identity_state !== 'confirmed' && ['failed','action-required','no-matches','not-started'].includes(state) ? <button disabled={!!busy} onClick={() => void discover(current)}>Retry saved search</button> : null}
          {current?.identity_state === 'confirmed' && ['failed','planning-blocked'].includes(state) && <button disabled={!!busy} onClick={() => void act('retry')}>{state === 'planning-blocked' ? 'Retry planning' : 'Retry research'}</button>}
          {state === 'rejected' && <button disabled={!!busy} onClick={newSearch}>Start a new search</button>}
        </section>
        {query.mode !== 'website' && <MapsWorkspace enabled={source?.workspaceView === true} searching={busy === 'discover'} autoMinimize={busy !== 'discover' && (hasResults || !current)} canContinue={!!current && current.identity_state !== 'confirmed' && ['failed','action-required','no-matches','not-started'].includes(state)} onContinue={() => { if (current) void discover(current, true); }} onSourceChange={refreshSource} />}
        </div>
        {current && current.identity_state !== 'confirmed' && <section className="research-results" aria-label="Found businesses"><header><div><p className="research-eyebrow">SEARCH RESULTS</p><h2>{candidates.length ? `${candidates.length} ${candidates.length === 1 ? 'business' : 'businesses'} found` : 'Waiting for results'}</h2></div>{current.candidates.some(candidate => candidate.decision === 'rejected') && <small>{current.candidates.filter(candidate => candidate.decision === 'rejected').length} rejected</small>}</header>
          {current.query.mode==='market'&&pendingCount>0&&<div className="research-batch"><strong>Surface results → selected business research</strong><p>Review each name, address and source. Select up to ten exact businesses, then explicitly confirm this batch. Unselected businesses stay at surface review.</p><p>{selectedCandidates.length?selectedCandidates.map(id=>current.candidates.find(row=>row.id===id)?.observation.name||id).join(' · '):'No businesses selected.'}</p><button disabled={!!busy||!selectedCandidates.length} onClick={()=>void confirmSelected()}>{busy==='confirm-selected'?'Confirming selected businesses…':`Confirm ${selectedCandidates.length} selected & start research`}</button></div>}
          <div className="research-candidates">{candidates.map(candidate => {
            const observed = candidate.observation, website = classifyBusinessLink(observed.website);
            return <article key={candidate.id} data-testid="candidate-card">{current.query.mode==='market'&&candidate.decision==='pending'&&<label className="research-batch-choice"><input type="checkbox" checked={selectedCandidates.includes(candidate.id)} disabled={!!busy||selectedCandidates.length>=10&&!selectedCandidates.includes(candidate.id)} onChange={event=>setBatch({requestId:current.id,revision:current.revision,ids:event.target.checked?[...selectedCandidates,candidate.id]:selectedCandidates.filter(id=>id!==candidate.id)})}/>Select for deep research</label>}<p className="research-eyebrow">{candidate.decision === 'confirmed' ? 'CONFIRMED · RESEARCH SAVED' : 'IS THIS THE RIGHT BUSINESS?'}</p><h3>{observed.name || 'Name unavailable'}</h3><p>{[observed.category, observed.address || observed.city].filter(Boolean).join(' · ') || 'Address not observed'}</p><div className="research-facts"><span>{observed.rating != null ? `★ ${observed.rating} / 5` : 'Rating unknown'}{observed.reviewCount != null ? ` · ${observed.reviewCount} reviews` : ''}</span><span>{observed.phone || 'Phone not observed'}</span></div><p className="research-site-label">{website ? <a href={website.url} target="_blank" rel="noopener noreferrer">{businessLinkLabels[website.kind]} ↗</a> : 'Official website not observed'}{website && <small>{website.kind === 'website-candidate' ? 'Ownership unverified' : 'Official website remains unverified'}</small>}</p>
              <details className="research-observation"><summary>Source and observed details</summary><p>{observed.mapsUrl || observed.sourceUrl ? <a href={observed.mapsUrl || observed.sourceUrl} target="_blank" rel="noopener noreferrer">View observed source ↗</a> : 'Source URL unavailable'}</p><p>{observed.observedAt || 'Observation time unavailable'}</p><p>{observed.identityUncertainty || 'Confirm the exact location. A search query is not identity evidence.'}</p>{current.query.mode !== 'market' && candidate.decision === 'pending' && <form onSubmit={event => { event.preventDefault(); void act('edit', { businessId: candidate.id, patch: Object.fromEntries(new FormData(event.currentTarget)) }); }}><p>Correct only fields you observed; saving does not confirm the business.</p>{(['name','address','city','country','category','phone','website'] as const).map(field => <label key={field}>{field}<input name={field} defaultValue={observed[field] || ''} /></label>)}<button disabled={!!busy}>Save correction</button></form>}</details>
              <div className="research-candidate-actions">{candidate.decision === 'confirmed' ? <button disabled={!!busy || !candidate.researchRequestId} onClick={() => { if (onOpenDossier) { onOpenDossier(candidate.id); return; } const linked = requests.find(request => request.id === candidate.researchRequestId); if (linked) choose(linked); else { activeId.current = candidate.researchRequestId || ''; epoch.current++; void refresh().catch(cause => setError(cause.message)); } }}>Open research & dossier</button> : <><button disabled={!!busy} onClick={() => void act('confirm-candidate', { businessId: candidate.id })}>{busy === 'confirm-candidate' ? 'Confirming…' : 'Confirm & start research'}</button><button className="research-secondary" disabled={!!busy} onClick={() => void act('reject', { businessId: candidate.id })}>Reject</button></>}</div>
            </article>;
          })}</div>
          {!candidates.length && state !== 'discovering' && <p className="research-empty">No business is waiting for confirmation. Retry with another query or use an observed source below.</p>}
        </section>}
        {current?.identity_state === 'confirmed' && <><section className="research-confirmed" data-testid="accepted-research"><p className="research-eyebrow">IDENTITY CONFIRMED</p><h2>{researchTitle(current)}</h2><p>{job ? researchStateLabels[job.status] || job.status : 'The research queue is being acknowledged.'}</p>{onOpenDossier && <button className="dw-button" onClick={()=>onOpenDossier(current.selected_business_id)}>Open unified dossier <Icon name="arrow" size={16}/></button>}{['failed','planning-blocked'].includes(state) && <button className="research-secondary" disabled={!!busy} onClick={()=>void act('retry')}>{state==='planning-blocked'?'Retry planning':'Retry research'}</button>}{current.marketParentId && <button className="research-secondary" disabled={!!busy} onClick={() => { const parent = requests.find(request => request.id === current.marketParentId); if (parent) choose(parent); }}>← Back to area results</button>}<details><summary>Change the confirmed business</summary><p>This cancels current research and requires a new explicit confirmation.</p><button disabled={!!busy} onClick={() => void act('change-identity')}>Change identity</button></details></section>{!onOpenDossier && <UnifiedDossier key={current.selected_business_id} businessId={current.selected_business_id} />}</>}
        {current && <details className="research-activity"><summary>Activity & saved report <span>{current.events.length} events</span></summary><p className="research-request-id">Search {current.id} · revision {current.revision}</p><ol>{current.events.map(event => <li key={event.id}><time>{event.created_at}</time><strong>{event.event_type.replace(/-/g, ' ')}</strong><span>{event.detail}</span></li>)}</ol><button disabled={!!busy} onClick={() => void prepareReport()}>Prepare report</button>{report?.id === current.id && <a href={report.url} target="_blank" rel="noopener noreferrer" download="growth-os-research-report.json">Download saved report ↗</a>}</details>}
        {current && current.identity_state !== 'confirmed' && state !== 'discovering' && <details className="research-manual"><summary>Add a business from a source you observed</summary><p>Use this if the source requires manual access. It still needs your confirmation.</p><form onSubmit={event => { event.preventDefault(); void act('capture', { candidates: [{ ...Object.fromEntries(new FormData(event.currentTarget)), observedAt: new Date().toISOString() }] }); }}>{[['name','Business name'],['address','Address'],['city','City'],['category','Category'],['phone','Public business phone'],['sourceUrl','Source URL'],['website','Website or ordering link']].map(([name,title]) => <label key={name}>{title}<input name={name} type={['sourceUrl','website'].includes(name) ? 'url' : 'text'} required={['name','sourceUrl'].includes(name)} /></label>)}<button disabled={!!busy}>Save for confirmation</button></form></details>}
      </div>
      <aside className="research-inbox" aria-label="Research inbox"><header><p className="research-eyebrow">ALWAYS IN VIEW</p><h2>Research inbox</h2><div className="research-inbox-counts"><span><strong>{inbox.pendingCount}</strong> to confirm</span><span><strong>{inbox.running.length}</strong> researching</span></div></header>
        <div className="research-source"><strong>{source?.progress?.stage === 'waiting-consent' ? 'Choose consent in the Maps panel' : source?.progress?.stage === 'collecting' ? 'Reading Maps' : 'Research source'}</strong><p>{source?.progress?.detail || (source?.configured ? 'Maps research is configured. Live availability is checked when you search.' : 'Maps research needs a connected source. Website audits can read public pages directly.')}</p>{!source?.configured && <a href="/settings" target="_blank" rel="noopener noreferrer">Set up Maps research ↗</a>}{query.mode !== 'website' && <a href={mapsUrl} target="_blank" rel="noopener noreferrer">Open a separate Google Maps tab ↗</a>}<small>{source?.workspaceView ? 'The live Maps panel shows the browser used for this search. Confirm found businesses here to start research.' : 'A separate Maps tab does not share the collector’s session. The local launcher enables Maps inside this workspace.'}</small></div>
        <div className="research-inbox-list">{inbox.visible.length ? inbox.visible.map(request => <button key={request.id} className={'research-inbox-item' + (current?.id === request.id ? ' active' : '')} disabled={!!busy} onClick={() => choose(request)}><span>{researchTitle(request)}</span><small>{request.identity_state !== 'confirmed' && request.candidates.some(candidate => candidate.decision === 'pending') ? `${request.candidates.filter(candidate => candidate.decision === 'pending').length} awaiting confirmation` : researchStateLabels[researchState(request)] || researchState(request)}</small></button>) : <p className="research-empty">Your searches, found businesses, and research jobs will appear here.</p>}</div><button className="research-secondary" disabled={!!busy} onClick={() => void refresh().catch(cause => setError(cause.message))}>Refresh saved work</button>
      </aside>
    </div>
  </section>;
}

"use client";

import {ScanArchivePanel} from './admin/scan-archive-panel';
import { WorkspaceFrame } from "./ui/workspace-frame";
import { UnifiedDossier } from "./unified-dossier";
import { WorkspaceIcon as Icon } from "./ui/workspace-icon";
import { ResearchWorkspace } from "./research/research-workspace";
import {SystemConsole} from './admin/system-console';
import {WorkspaceSettings} from './settings/workspace-settings';
import {AIRouterWorkspace} from './ai-router-workspace';
import {EngineApprovalsWorkspace} from './admin/engine-approvals-workspace';
import {ProjectWorkspace} from './admin/project-workspace';
import {CRMWorkspace} from './admin/crm-workspace';
import {proposalBusinessFromLocation} from '@/lib/proposal-opportunities';
import {ModuleLab} from './admin/module-lab';
import {ModuleSystemWorkspace} from './module-system-workspace';
import {CaseBar,type CaseStepView} from './ui/case-bar';
import {WelcomeAdmin} from './admin/welcome-admin';
import {ServiceIntentNotice} from "./dossier/service-intent";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  commercialLeadSummary,
  projectCommercialLeadCards,
  type CommercialLeadCard,
} from "@/lib/commercial-ui-model";

import type {WorkspaceView} from './ui/workspace-frame';
type ApiPayload = { error?: string; businessId?: string };

async function responseJson(response: Response): Promise<ApiPayload> {
  const payload = (await response.json().catch(() => ({}))) as ApiPayload;
  if (!response.ok) {
    const error = new Error(String(payload?.error || `Request failed (${response.status}).`));
    // Shared AI_ROUTE_REQUIRED shape (lib/ai-route-response.ts): carry the
    // existing /ai-router affordance path so the UI can link the operator there.
    if (payload && (payload as { code?: unknown }).code === "AI_ROUTE_REQUIRED") {
      (error as Error & { aiRouterPath?: string }).aiRouterPath =
        String((payload as { routerPath?: unknown }).routerPath || "/ai-router");
    }
    throw error;
  }
  return payload;
}

function scoreTone(value: number | null) {
  if (value === null) return "unknown";
  if (value >= 75) return "high";
  if (value >= 50) return "medium";
  return "low";
}

function stateLabel(value: string) {
  return value.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function CommercialWorkspace() {
  const [initialized,setInitialized]=useState(false);
  const [assessmentDraft,setAssessmentDraft]=useState<{businessId:string;website:string;name:string;category:string;location:string;open:boolean;tab?:'map'|'assess'|'review'}>({businessId:'',website:'',name:'',category:'',location:'',open:false});
  const [view, setView] = useState<WorkspaceView>("modules");
  const [leads, setLeads] = useState<CommercialLeadCard[]>([]);
  const [selectedBusinessId, setSelectedBusinessId] = useState("");
  const [crmBusinessId,setCrmBusinessId]=useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [researchSummary, setResearchSummary] = useState({ pending: 0, running: 0, attention: 0 });


  const summary = useMemo(() => commercialLeadSummary(leads), [leads]);

  const loadLeads = useCallback(async () => {
    setBusy((current) => current || "leads");
    setError("");
    try {
      const payload = await responseJson(await fetch("/api/lead-intelligence", { cache: "no-store", signal: AbortSignal.timeout(20000) }));
      setLeads(projectCommercialLeadCards(payload));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lead intelligence could not be loaded.");
    } finally {
      setBusy((current) => current === "leads" ? "" : current);
    }
  }, []);

  const navigate = useCallback((next: WorkspaceView) => {
    setView(next);
    if (next === 'crm') setCrmBusinessId('');
    if (next === 'leads') void loadLeads();
    const url = new URL(location.href); url.searchParams.set('view', next);
    if(next!=='projects'&&next!=='requests')url.searchParams.delete('projectKey');
    if (next !== 'scan') url.searchParams.delete('requestId');
    if (next !== 'analysis') url.searchParams.delete('businessId');
    else if (selectedBusinessId) url.searchParams.set('businessId', selectedBusinessId);
    history.pushState({}, '', url.pathname + url.search);
  }, [loadLeads, selectedBusinessId]);
  function planSelectedBusiness(){
    if(!selectedBusinessId){navigate('modules');return;}
    setAssessmentDraft({businessId:selectedBusinessId,website:'',name:'',category:'',location:'',open:true});
    setView('modules');
    const url=new URL(location.href);
    for(const key of ['requestId','businessId','website','name','category','location','projectKey'])url.searchParams.delete(key);
    url.searchParams.set('view','modules');url.searchParams.set('assess','1');url.searchParams.set('researchBusinessId',selectedBusinessId);
    history.pushState({},'',url.pathname+url.search);
  }
  /** Business Case steps open the existing screens for the business in focus. */
  function openCaseStep(caseBusinessId:string,step:CaseStepView){
    if(step==='scan'){navigate('scan');return;}
    if(step==='analysis'){loadDossier(caseBusinessId);return;}
    const tab=step==='assess'?'assess':step==='review'?'review':'map';
    setAssessmentDraft({businessId:caseBusinessId,website:'',name:'',category:'',location:'',open:tab==='assess',tab});
    setView('modules');
    const url=new URL(location.href);
    for(const key of ['requestId','businessId','website','name','category','location','projectKey','assess'])url.searchParams.delete(key);
    url.searchParams.set('view','modules');url.searchParams.set('researchBusinessId',caseBusinessId);if(tab==='assess')url.searchParams.set('assess','1');
    history.pushState({},'',url.pathname+url.search);
  }
  const loadDossier = useCallback((businessId: string) => {
    setSelectedBusinessId(businessId); setView('analysis');
    const url = new URL(location.href); url.searchParams.set('businessId', businessId); url.searchParams.set('view','analysis'); url.searchParams.delete('requestId');
    history.pushState({}, '', url.pathname + url.search);
    void loadLeads();
  }, [loadLeads]);
  useEffect(() => {
    const sync = () => {
      const params = new URL(location.href).searchParams, businessId = params.get('businessId');
      setAssessmentDraft({businessId:params.get('researchBusinessId')?.slice(0,200)||'',website:params.get('website')?.slice(0,1000)||'',name:params.get('name')?.slice(0,160)||'',category:params.get('category')?.slice(0,120)||'',location:params.get('location')?.slice(0,160)||'',open:params.get('assess')==='1'});
      const requested=params.get('view');setCrmBusinessId(proposalBusinessFromLocation(location.search));setView(requested==='projects'||requested==='modules'||requested==='diagnostics'||requested==='crm'||requested==='system'||requested==='offers'||requested==='requests'||requested==='settings'||requested==='ai'||requested==='approvals'?requested:businessId||requested==='analysis'?'analysis':requested==='scan'||params.has('requestId')?'scan':requested==='leads'?'leads':'modules');
      if (businessId) setSelectedBusinessId(businessId);
    };
    const timer = window.setTimeout(()=>{sync();setInitialized(true);void loadLeads();},0);
    window.addEventListener('popstate',sync);
    return ()=>{clearTimeout(timer);window.removeEventListener('popstate',sync);};
  }, [loadLeads]);
  const [businessFilter,setBusinessFilter] = useState('');
  const visibleLeads = leads.filter(lead=>[lead.name,lead.category,lead.market].join(' ').toLowerCase().includes(businessFilter.toLowerCase()));
  if(!initialized)return <WorkspaceFrame active="leads"><section className="dw-loading"><h2>Opening your workspace</h2><p>Loading saved businesses and research…</p></section></WorkspaceFrame>;
  return <WorkspaceFrame active={view} businesses={leads.map(lead=>({id:lead.businessId,name:lead.name}))} selectedBusinessId={selectedBusinessId} pending={researchSummary.pending} running={researchSummary.running} onNavigate={navigate} onOpenBusiness={loadDossier}>
      <ServiceIntentNotice/>
      {['scan','analysis','modules','leads'].includes(view)&&<nav className="gf-growth-stages" aria-label="Business growth workflow"><button aria-current={view==='scan'?'step':undefined} onClick={()=>navigate('scan')}><b>01</b><span>Find businesses<small>Category & area · surface review · confirm selection</small></span></button><button aria-current={view==='analysis'?'step':undefined} onClick={()=>selectedBusinessId?loadDossier(selectedBusinessId):navigate('leads')}><b>02</b><span>Analyze evidence<small>Website · SEO / GEO · keywords & content</small></span></button><button aria-current={view==='modules'?'step':undefined} onClick={planSelectedBusiness}><b>03</b><span>Plan the connected business<small>Goals · module map · client & staff examples</small></span></button></nav>}
      {['scan','analysis','modules','leads'].includes(view)&&(view==='modules'?assessmentDraft.businessId||selectedBusinessId:selectedBusinessId)&&<CaseBar key={view==='modules'?assessmentDraft.businessId||selectedBusinessId:selectedBusinessId} businessId={view==='modules'?assessmentDraft.businessId||selectedBusinessId:selectedBusinessId} onStep={step=>openCaseStep(view==='modules'?assessmentDraft.businessId||selectedBusinessId:selectedBusinessId,step)}/>}
      {error&&<div className="cui-messages"><div className="cui-message error" role="alert"><strong>Needs attention</strong><span>{error}</span></div></div>}
      {view==='leads'&&<><section className="gw-page-heading"><div><p className="cui-eyebrow">Your business workspace</p><h1>Clarity starts with the right business.</h1><p>Saved research, opportunities and the next step — together.</p></div><button className="cui-primary" onClick={()=>navigate('scan')}><Icon name="plus" size={16}/>New research</button></section>
      <section className="cui-view"><div className="cui-summary-grid"><article><span>Businesses</span><strong>{summary.total}</strong></article><article><span>Research ready</span><strong>{summary.researchReady}</strong></article><article><span>High priority</span><strong>{summary.hot}</strong></article><article><span>Warm opportunities</span><strong>{summary.warm}</strong></article><article><span>Need research</span><strong>{summary.incomplete}</strong></article></div>
      <header className="cui-section-head"><div><p className="cui-eyebrow">Your research library</p><h2>Businesses to explore</h2></div><div className="gw-business-tools"><input aria-label="Find a saved business" placeholder="Find a business…" value={businessFilter} onChange={event=>setBusinessFilter(event.target.value)}/><button className="cui-secondary" onClick={()=>void loadLeads()} disabled={busy==='leads'}>{busy==='leads'?'Refreshing…':'Refresh'}</button></div></header>
      {busy==='leads'&&!leads.length?<div className="cui-empty" role="status">Loading saved businesses…</div>:leads.length ? <div className="cui-lead-list">{visibleLeads.map(lead=><article className="cui-lead-card" key={lead.businessId}><div className="cui-rank">{lead.name.slice(0,1)}</div><div className="cui-lead-main"><div className="cui-lead-title"><div><span>{lead.category} · {lead.market||'Market not set'}</span><h3>{lead.name}</h3></div><div className={`cui-score ${scoreTone(lead.priorityScore)}`}><strong>{lead.priorityScore??'—'}</strong><small>priority</small></div></div><div className="cui-chip-row">{lead.topServices.slice(0,3).map(service=><span key={service.key}>{service.label}</span>)}{!lead.topServices.length&&<span>Research needed</span>}</div><div className="cui-coverage-line"><div><i style={{width:lead.coveragePercent+'%'}}/></div><span>{lead.coveragePercent}% evidence coverage</span></div>{lead.reasons[0]&&<p className="cui-lead-reason">{lead.reasons[0]}</p>}</div><div className="cui-lead-actions"><span className={`cui-tier ${lead.tier}`}>{stateLabel(lead.tier)}</span><button className="cui-primary small" onClick={()=>loadDossier(lead.businessId)}>Open dossier<Icon name="arrow" size={14}/></button></div></article>)}{!visibleLeads.length&&<div className="cui-empty"><strong>No matching businesses.</strong><p>Try another name or clear the search.</p></div>}</div> : <div className="cui-empty"><Icon name="search" size={32}/><strong>Your first business starts here.</strong><p>Find a business, confirm it, and Growth OS builds its research dossier.</p><button className="cui-primary" onClick={()=>navigate('scan')}>Find a business<Icon name="arrow" size={16}/></button></div>}
      </section></>}
      <div hidden={view!=='scan'}><ResearchWorkspace embedded onSummaryChange={setResearchSummary} onOpenDossier={loadDossier}/></div>
      {view==='settings'&&<WorkspaceSettings embedded/>}
      {view==='ai'&&<AIRouterWorkspace embedded/>}
      {view==='approvals'&&<EngineApprovalsWorkspace/>}
      {view==='system'&&<SystemConsole embedded/>}
      {view==='offers'&&<WelcomeAdmin mode="offers"/>}
      {(view==='projects'||view==='requests')&&<ProjectWorkspace/>}
      <div hidden={view!=='modules'}><ModuleSystemWorkspace key={JSON.stringify([assessmentDraft.businessId,assessmentDraft.website,assessmentDraft.name,assessmentDraft.open,assessmentDraft.tab])} initialBusinessId={assessmentDraft.businessId} initialTab={assessmentDraft.tab??(assessmentDraft.open?'assess':'map')} initialWebsite={assessmentDraft.website} initialName={assessmentDraft.name} initialCategory={assessmentDraft.category} initialLocation={assessmentDraft.location}/></div>
      {view==='diagnostics'&&<ModuleLab/>}
      {view==='crm'&&<CRMWorkspace businessId={crmBusinessId}/>}
      {view==='analysis'&&(selectedBusinessId?<><UnifiedDossier key={selectedBusinessId} businessId={selectedBusinessId}/><ScanArchivePanel key={'archive:'+selectedBusinessId} businessId={selectedBusinessId}/></>:<section className="cui-view"><div className="cui-empty"><Icon name="folder" size={32}/><strong>Choose a business dossier</strong><p>Each business has one place for its research, sources and plans.</p>{leads.length?<div className="gw-dossier-picker">{leads.map(lead=><button key={lead.businessId} className="cui-secondary" onClick={()=>loadDossier(lead.businessId)}>{lead.name}<Icon name="arrow" size={14}/></button>)}</div>:<button className="cui-primary" onClick={()=>navigate('scan')}>Start your first research</button>}</div></section>)}
  </WorkspaceFrame>;
}

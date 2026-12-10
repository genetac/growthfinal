"use client";
import { useEffect, useMemo, useState, useRef } from "react";
import { WorkspaceFrame } from "./ui/workspace-frame";
import { WorkspaceIcon as Icon } from "./ui/workspace-icon";

type TaskClass = "extraction"|"classification"|"reasoning"|"copywriting"|"summarization"|"translation"|"verification"|"transcription";
type AuthType = "bearer" | "none" | "x-api-key";
type ProviderOption = readonly [
  id: string,
  label: string,
  mode: "cloud" | "local" | "custom",
  model: string,
  baseUrl: string,
  authType: AuthType,
];
type Route = {
  id:string; providerId:string; providerLabel:string; mode:string; model:string; baseUrl:string; authType:AuthType;
  hasCredential:boolean; credentialFingerprint:string; status:string; enabled:boolean; taskClasses:TaskClass[];
  costTier:number; qualityTier:number; lastError:string; verifiedAt:string|null;
  health:{sampleSize:number;successRate:number|null;rejectionRate:number|null;averageLatencyMs:number|null;state:string};
};
type State = { primary:null|{providerLabel:string;providerId:string;model:string;status:string;lastError:string;verifiedAt:string|null}; engineVersion:string; routes:Route[]; boundary:string; error?:string };

const providers: readonly ProviderOption[] = [
  ["gemini","Google Gemini","cloud","gemini-3.6-flash","https://generativelanguage.googleapis.com/v1beta","x-api-key"],
  ["openai","OpenAI","cloud","gpt-5-mini","https://api.openai.com/v1","bearer"],
  ["anthropic","Anthropic","cloud","claude-sonnet-4-5","https://api.anthropic.com/v1","x-api-key"],
  ["deepseek","DeepSeek","cloud","deepseek-v4-flash","https://api.deepseek.com","bearer"],
  ["groq","Groq","cloud","llama-3.3-70b-versatile","https://api.groq.com/openai/v1","bearer"],
  ["openrouter","OpenRouter","cloud","openai/gpt-4.1-mini","https://openrouter.ai/api/v1","bearer"],
  ["mistral","Mistral","cloud","mistral-small-latest","https://api.mistral.ai/v1","bearer"],
  ["ollama-cloud","Ollama Cloud","cloud","gpt-oss:120b-cloud","https://ollama.com","bearer"],
  ["ollama","Local Ollama","local","","http://127.0.0.1:11434","none"],
  ["custom","Custom gateway","custom","","","bearer"],
];
const tasks:TaskClass[]=["extraction","classification","reasoning","copywriting","summarization","translation","verification","transcription"];
/** A new route starts with the text tasks. Speech to text is chosen on purpose, usually on a route of its own. */
const textTasks:TaskClass[]=tasks.filter(task=>task!=="transcription");


export function AIRouterWorkspace({embedded=false}:{embedded?:boolean}={}){
  const [state,setState]=useState<State|null>(null); const [error,setError]=useState(""); const [busy,setBusy]=useState("");
  const editor=useRef<HTMLFormElement>(null);
  const [target,setTarget]=useState<"primary"|"route">("primary");
  const [editingId,setEditingId]=useState("");
  const [providerId,setProviderId]=useState("openai"); const selected=useMemo(()=>providers.find(p=>p[0]===providerId)||providers[1],[providerId]);
  const [model,setModel]=useState<string>(selected[3]); const [baseUrl,setBaseUrl]=useState<string>(selected[4]); const [authType,setAuthType]=useState<AuthType>(selected[5]); const [apiKey,setApiKey]=useState("");
  const [selectedTasks,setSelectedTasks]=useState<TaskClass[]>([...textTasks]); const [costTier,setCostTier]=useState(3); const [qualityTier,setQualityTier]=useState(3);
  useEffect(()=>{
    let cancelled = false;
    void fetch("/api/ai-router",{cache:"no-store"})
      .then(async (r) => {
        const p = await r.json() as State;
        if (!r.ok) throw new Error(p.error||"AI router load failed.");
        return p;
      })
      .then((p) => { if (!cancelled) setState(p); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error?e.message:"AI router load failed."); });
    return () => { cancelled = true; };
  },[]);
  const choose=(id:string)=>{const p=providers.find(x=>x[0]===id)||providers[1];setEditingId("");setProviderId(id);setModel(p[3]);setBaseUrl(p[4]);setAuthType(p[5]);setApiKey("")};
  const edit=(route:Route)=>{setTarget("route");setEditingId(route.id);setProviderId(route.providerId);setModel(route.model);setBaseUrl(route.baseUrl);setAuthType(route.authType);setSelectedTasks(route.taskClasses);setCostTier(route.costTier);setQualityTier(route.qualityTier);setApiKey("");editor.current?.scrollIntoView({block:"start",behavior:"smooth"})};
  const save=async(e:React.FormEvent)=>{e.preventDefault();setBusy("save");setError("");try{const r=await fetch("/api/ai-router",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({target,id:editingId||undefined,providerId,mode:selected[2],model,baseUrl,authType,apiKey,taskClasses:selectedTasks,costTier,qualityTier,enabled:true})});const p=await r.json() as State;if(!r.ok)throw new Error(p.error||"Save failed.");setState(p);setApiKey("");setEditingId("")}catch(e){setError(e instanceof Error?e.message:"Save failed.")}finally{setBusy("")}};
  const act=async(kind:"test"|"disconnect",id:string)=>{setBusy(`${kind}:${id}`);setError("");try{const r=await fetch("/api/ai-router",{method:kind==="test"?"POST":"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,target:id==="primary"?"primary":"route"})});const p=await r.json() as State;if(!r.ok)throw new Error(p.error||`${kind} failed.`);setState(p)}catch(e){setError(e instanceof Error?e.message:`${kind} failed.`)}finally{setBusy("")}};
  return <WorkspaceFrame embedded={embedded} active="ai"><section className="gw-page-heading"><div><p className="cui-eyebrow">AI CONFIGURATION</p><h1>Your research, with the right AI.</h1><p>Connect a primary engine for dossier ideas and reviews. Add task routes for workflows that support model routing.</p></div><a className="cui-secondary" href="/admin?view=settings">All connections <Icon name="arrow" size={14}/></a></section><div className="gw-ai-workspace">
    {error&&<p className="gw-settings-notice" role="alert">{error}</p>}
    <section className="gw-ai-primary"><span className="dw-icon-tile"><Icon name="analysis" size={26}/></span><div><span className="dw-eyebrow">PRIMARY DOSSIER ENGINE</span><h2>{state?.primary?state.primary.providerLabel+' · '+state.primary.model:'Connect your first model'}</h2><p>{state?.primary?.status==='connected'?'Verified and available for optional dossier analysis.':state?.primary?'Saved. Test this engine before running dossier analysis.':'Public research and deterministic planning already work. AI expands the saved evidence into ideas and reviews.'}</p>{state?.primary?.lastError&&<p role="alert">{state.primary.lastError}</p>}</div><div><span className={'dw-badge '+(state?.primary?.status==='connected'?'dw-observed':'dw-optional')}>{state?.primary?.status==='connected'?'Verified':state?.primary?.status||'Not connected'}</span>{state?.primary&&<><button disabled={!!busy} className="cui-secondary" onClick={()=>void act('test','primary')}>{busy==='test:primary'?'Testing…':'Test primary engine'}</button><button disabled={!!busy} className="dw-source" onClick={()=>void act('disconnect','primary')}>Disconnect primary</button></>}</div></section>
    <div className="gw-ai-columns"><form ref={editor} onSubmit={save} className="gw-settings-card gw-ai-editor"><header><div><p className="dw-eyebrow">CONNECTION EDITOR</p><h2>{editingId?'Edit task route':target==='primary'?'Set your primary engine':'Add task route'}</h2></div></header><div className="dw-filter-pills">{(['primary','route'] as const).map(value=><button key={value} type="button" aria-pressed={target===value} onClick={()=>{setTarget(value);setEditingId('');}}>{value==='primary'?'Primary engine':'Task route'}</button>)}</div><div className="gw-settings-form">
      <label>Provider<select value={providerId} onChange={e=>choose(e.target.value)}>{providers.map(p=><option key={p[0]} value={p[0]}>{p[1]}</option>)}</select></label>
      <label>Exact model ID<input value={model} onChange={e=>setModel(e.target.value)} required/><small>Use an enabled model ID from your provider account. Availability and provider charges vary.</small></label>
      <details className="dw-detail"><summary>Endpoint and authentication</summary><label>Base URL<input value={baseUrl} onChange={e=>setBaseUrl(e.target.value)} required/></label>{providerId==='custom'&&<label>Authentication<select value={authType} onChange={e=>setAuthType(e.target.value as AuthType)}><option value="bearer">Bearer token</option><option value="x-api-key">API key header</option><option value="none">None</option></select></label>}</details>
      {!(providerId==='ollama'||(providerId==='custom'&&authType==='none'))&&<label>API key<input type="password" value={apiKey} onChange={e=>setApiKey(e.target.value)} autoComplete="off" placeholder="Paste key; leave blank to preserve an existing key"/><small>Stored encrypted on the server. Never included in the dossier or exported brief.</small></label>}
      {target==='route'&&<><fieldset className="gw-task-picker"><legend>Tasks this route can handle</legend>{tasks.map(t=><label key={t}><input type="checkbox" checked={selectedTasks.includes(t)} onChange={e=>setSelectedTasks(v=>e.target.checked?[...new Set([...v,t])]:v.filter(x=>x!==t))}/>{t}</label>)}<small>transcription is speech to text for the voice desk. OpenAI, Groq, Mistral and a custom gateway need a route with only that task; Gemini can combine it with text tasks.</small></fieldset><div className="gw-ai-tiers"><label>Cost tier (1–5)<input type="number" min={1} max={5} value={costTier} onChange={e=>setCostTier(Number(e.target.value))}/></label><label>Quality tier (1–5)<input type="number" min={1} max={5} value={qualityTier} onChange={e=>setQualityTier(Number(e.target.value))}/></label></div><small>These tiers are your routing preferences. They do not represent measured prices or model quality.</small></>}
      <button className="cui-primary" disabled={!!busy||(target==='route'&&selectedTasks.length===0)}>{busy==='save'?'Saving…':target==='primary'?'Save primary engine':editingId?'Save route changes':'Save task route'}</button><small>After saving, use Test to make a small live provider request. A saved key is not a verified connection.</small></div>
    </form><section className="gw-ai-routes"><div className="dw-subheading"><h2>Task routes</h2><p>Used only by workflows wired to the task router. The dossier uses the primary engine above.</p></div>{!state?<p>Loading routes…</p>:state.routes.length===0?<div className="dw-empty"><Icon name="analysis" size={28}/><strong>No extra routes needed yet</strong><p>Start with a primary engine. Add routes when you want task-specific models.</p></div>:state.routes.map(route=><article key={route.id} className="gw-ai-route"><header><span className="dw-icon-tile"><Icon name="analysis"/></span><div><strong>{route.providerLabel}</strong><small>{route.model}</small></div><span className={'dw-badge '+(route.status==='connected'?'dw-observed':'dw-optional')}>{route.status}</span></header><div className="gw-task-tags">{route.taskClasses.map(task=><span key={task}>{task}</span>)}</div><dl><div><dt>Recent runs</dt><dd>{route.health.sampleSize}</dd></div><div><dt>Success rate</dt><dd>{route.health.successRate===null?'Not measured':(route.health.successRate*100).toFixed(0)+'%'}</dd></div><div><dt>Average latency</dt><dd>{route.health.averageLatencyMs===null?'Not measured':route.health.averageLatencyMs+' ms'}</dd></div></dl>{route.lastError&&<p role="alert">{route.lastError}</p>}<div className="gw-provider-actions"><button className="cui-secondary" disabled={!!busy} onClick={()=>edit(route)}>Edit</button><button className="cui-secondary" disabled={!!busy} onClick={()=>void act('test',route.id)}>{busy==='test:'+route.id?'Testing…':'Test route'}</button><button className="dw-source" disabled={!!busy||route.status==='disconnected'} onClick={()=>void act('disconnect',route.id)}>Disconnect</button></div></article>)}</section></div>
    <p className="dw-note">AI drafts do not change business facts, approve implementation or publish a website. Provider quotas and normal account charges apply. Named providers use their official endpoints. Local Ollama uses loopback in a local installation; hosted custom gateways require an isolated HTTPS connector. Changing an endpoint requires entering its key again.</p>
  </div></WorkspaceFrame>;
}

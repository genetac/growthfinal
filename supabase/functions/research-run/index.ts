// Scout / Growth OS Unified v1.20 — protected measured research executor.
// DataForSEO credentials are decrypted only inside this server function.
// The browser receives normalized source-labelled evidence, never credentials.

import { createClient } from 'npm:@supabase/supabase-js@2';

const EXTENSION_ID = Deno.env.get('EXTENSION_ID') || '';
const ALLOWED_DEV_ORIGINS = (Deno.env.get('ALLOWED_DEV_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean);
const MAX_BODY_BYTES = 48_000;
const DFS_BASE = 'https://api.dataforseo.com/v3';
const MODULES = new Set(['keywords','serp','localMarket','backlinks','aiVisibility']);

type Json = Record<string, unknown>;
function corsHeadersFor(req: Request): Record<string,string> {
  const origin = req.headers.get('Origin') || '';
  const allowed = new Set([...(EXTENSION_ID ? [`chrome-extension://${EXTENSION_ID}`] : []), ...ALLOWED_DEV_ORIGINS]);
  const h: Record<string,string> = {
    'Access-Control-Allow-Methods':'POST, OPTIONS',
    'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
    'Vary':'Origin'
  };
  if (allowed.has(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
function json(status:number, body:unknown, headers:Record<string,string>) {
  return new Response(JSON.stringify(body), { status, headers:{...headers,'Content-Type':'application/json; charset=utf-8'} });
}
function text(v:unknown, max=500) { return String(v ?? '').trim().slice(0,max); }
function isUuid(v:unknown) { return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v); }
function clamp(v:unknown, min:number, max:number, fallback:number) { const n=Math.floor(Number(v)); return Number.isFinite(n)?Math.min(Math.max(n,min),max):fallback; }
function fromB64(v:string) { const raw=atob(v); return Uint8Array.from(raw, c=>c.charCodeAt(0)); }
function domainFromUrl(v:string) { try { return new URL(v).hostname.replace(/^www\./,''); } catch { return ''; } }
function cleanTarget(v:string) { const raw=text(v,1000); if (!raw) return ''; try { const u=new URL(/^https?:\/\//i.test(raw)?raw:`https://${raw}`); return u.hostname.replace(/^www\./,''); } catch { return raw.replace(/^https?:\/\//i,'').replace(/^www\./,'').split('/')[0]; } }

async function decryptPayload(secret:string, ciphertextB64:string, ivB64:string):Promise<Json> {
  const digest=await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  const key=await crypto.subtle.importKey('raw',digest,{name:'AES-GCM'},false,['decrypt']);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:fromB64(ivB64)},key,fromB64(ciphertextB64));
  return JSON.parse(new TextDecoder().decode(plain));
}
async function sha256(value:string) { const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)); return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join(''); }
function objectValue(value:unknown):Json { return value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {}; }
function arrayValue(value:unknown):unknown[] { return Array.isArray(value) ? value : []; }
function providerError(raw:unknown) {
  const root=objectValue(raw);
  const task=objectValue(arrayValue(root.tasks)[0]);
  if (Number(root.status_code||0) >= 40000) return text(root.status_message || 'Provider request failed.',500);
  if (Object.keys(task).length && Number(task.status_code||0) >= 40000) return text(task.status_message || 'Provider task failed.',500);
  return '';
}
function providerCost(raw:unknown) { return arrayValue(objectValue(raw).tasks).reduce((sum:number,value)=>sum+(Number(objectValue(value).cost)||0),0); }
function results(raw:unknown):unknown[] { return arrayValue(objectValue(raw).tasks).flatMap((value)=>arrayValue(objectValue(value).result)); }
function collectUrls(value:unknown, out:Set<string>, depth=0) {
  if (depth>10 || out.size>=80 || value==null) return;
  if (Array.isArray(value)) { for (const x of value) collectUrls(x,out,depth+1); return; }
  if (typeof value !== 'object') return;
  for (const [k,v] of Object.entries(value)) {
    if ((k === 'url' || k === 'source_url') && typeof v === 'string' && /^https?:\/\//i.test(v)) out.add(v.slice(0,2000));
    else collectUrls(v,out,depth+1);
    if (out.size>=80) break;
  }
}
function normalize(researchModule:string, raw:unknown) {
  const rs=results(raw);
  if (researchModule==='keywords') {
    const items=rs.flatMap((value)=>arrayValue(objectValue(value).items)).slice(0,100);
    return { keywords:items.map((value)=>{ const item=objectValue(value), info=objectValue(item.keyword_info); return { keyword:text(item.keyword,300), searchVolume:info.search_volume ?? null, cpc:info.cpc ?? null, competition:info.competition ?? null, competitionLevel:info.competition_level ?? null }; }).filter((item)=>item.keyword) };
  }
  if (researchModule==='serp') {
    const items=rs.flatMap((value)=>arrayValue(objectValue(value).items)).map(objectValue).filter((item)=>item.url || item.domain).slice(0,100);
    return { results:items.map((item)=>({ type:text(item.type,60), rankAbsolute:item.rank_absolute ?? null, rankGroup:item.rank_group ?? null, title:text(item.title,500), url:text(item.url,2000), domain:text(item.domain,300) })) };
  }
  if (researchModule==='localMarket') {
    const items=rs.flatMap((value)=>arrayValue(objectValue(value).items)).map(objectValue).slice(0,100);
    return { businesses:items.map((item)=>{ const rating=objectValue(item.rating); return { rankAbsolute:item.rank_absolute ?? null, title:text(item.title,500), placeId:text(item.place_id,300), url:text(item.url,2000), domain:text(item.domain,300), rating:rating.value ?? (typeof item.rating === 'number' ? item.rating : null), reviews:rating.votes_count ?? item.reviews_count ?? null, address:text(item.address,800), phone:text(item.phone,120) }; }).filter((item)=>item.title) };
  }
  if (researchModule==='backlinks') {
    const result=objectValue(rs[0]);
    return { target:text(result.target,1000), rank:result.rank ?? null, backlinks:result.backlinks ?? null, referringDomains:result.referring_domains ?? null, referringMainDomains:result.referring_main_domains ?? null, referringIps:result.referring_ips ?? null, referringSubnets:result.referring_subnets ?? null, brokenBacklinks:result.broken_backlinks ?? null };
  }
  const urls=new Set<string>(); collectUrls(rs,urls);
  return { references:[...urls].map((url)=>({url,domain:domainFromUrl(url)})), resultCount:rs.length };
}
function taskFor(researchModule:string, query:string, target:string, location:string, languageCode:string, depth:number) {
  const common:Json={ language_code:languageCode || 'en' };
  if (location) common.location_name=location;
  if (researchModule==='keywords') return { endpoint:'/dataforseo_labs/google/keyword_ideas/live', task:{...common,keywords:[query],limit:Math.min(depth,100)} };
  if (researchModule==='serp') return { endpoint:'/serp/google/organic/live/advanced', task:{...common,keyword:query,device:'mobile',depth} };
  if (researchModule==='localMarket') return { endpoint:'/serp/google/local_finder/live/advanced', task:{...common,keyword:query,device:'mobile',depth} };
  if (researchModule==='backlinks') return { endpoint:'/backlinks/summary/live', task:{target:cleanTarget(target),include_subdomains:true} };
  return { endpoint:'/serp/google/ai_mode/live/advanced', task:{...common,keyword:query,device:'mobile'} };
}

Deno.serve(async (req) => {
  const cors=corsHeadersFor(req);
  if (req.method==='OPTIONS') return new Response('ok',{headers:cors});
  if (req.method!=='POST') return json(405,{ok:false,error:'Use POST.'},cors);
  try {
    if (Number(req.headers.get('content-length')||0)>MAX_BODY_BYTES) return json(413,{ok:false,error:'Research request is too large.'},cors);
    const authorization=req.headers.get('authorization')||'';
    if (!authorization.toLowerCase().startsWith('bearer ')) return json(401,{ok:false,error:'Sign in to the Cloud Vault first.'},cors);
    const supabaseUrl=Deno.env.get('SUPABASE_URL');
    const publishableKey=Deno.env.get('SUPABASE_PUBLISHABLE_KEY')||Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||Deno.env.get('SUPABASE_SECRET_KEY');
    const encryptionSecret=Deno.env.get('PROVIDER_CONNECTION_ENCRYPTION_KEY');
    if (!supabaseUrl||!publishableKey||!serviceRoleKey||!encryptionSecret) return json(500,{ok:false,error:'Research server configuration is incomplete.'},cors);
    const userClient=createClient(supabaseUrl,publishableKey,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const admin=createClient(supabaseUrl,serviceRoleKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const {data:userData,error:userError}=await userClient.auth.getUser();
    if (userError||!userData.user) return json(401,{ok:false,error:'Session is not valid. Sign in again.'},cors);
    const body=objectValue(await req.json());
    const workspaceId=isUuid(body?.workspaceId)?body.workspaceId:null;
    const researchModule=text(body?.module,40);
    if (!workspaceId) return json(400,{ok:false,error:'Cloud workspace is required.'},cors);
    if (!MODULES.has(researchModule)) return json(400,{ok:false,error:'Unsupported visibility research module.'},cors);
    const {error:membershipError}=await userClient.rpc('v821_get_workspace_manifest',{p_workspace_id:workspaceId});
    if (membershipError) return json(403,{ok:false,error:'Workspace membership could not be verified.'},cors);
    const query=text(body?.query,500), target=text(body?.target,1000), location=text(body?.location,240), languageCode=text(body?.languageCode||'en',12) || 'en', depth=clamp(body?.depth,1,100,20), clientKey=text(body?.clientKey,180)||null;
    if (researchModule==='backlinks' ? !target : !query) return json(400,{ok:false,error:researchModule==='backlinks'?'A website/domain target is required.':'A research query is required.'},cors);
    if (researchModule==='localMarket' && !location) return json(400,{ok:false,error:'Local Finder research requires a location.'},cors);

    const {data:connection,error:connectionError}=await admin.rpc('v900_get_provider_connection_service',{p_workspace_id:workspaceId,p_provider:'dataforseo'});
    if (connectionError||!connection) return json(409,{ok:false,error:'Connect DataForSEO in Visibility Sources first.'},cors);
    const allowed=(connection.allowed_modules||{}) as Json;
    if (!Boolean(allowed[researchModule])) return json(403,{ok:false,error:`The saved DataForSEO connection does not permit ${researchModule}.`},cors);

    const cap=Number(connection.monthly_budget_units||0);
    if (cap>0) {
      const start=new Date(); start.setUTCDate(1); start.setUTCHours(0,0,0,0);
      const {count}=await admin.from('provider_usage_events').select('id',{count:'exact',head:true}).eq('workspace_id',workspaceId).eq('provider','dataforseo').eq('status','complete').gte('created_at',start.toISOString());
      if (Number(count||0)>=cap) return json(429,{ok:false,error:`Scout monthly DataForSEO request cap (${cap}) has been reached. Provider billing is separate from this request-count safeguard.`},cors);
    }

    const secrets=await decryptPayload(encryptionSecret,String(connection.secret_ciphertext||''),String(connection.secret_iv||''));
    const login=text(secrets.login,500), password=text(secrets.password,4000);
    if (!login||!password) return json(500,{ok:false,error:'Saved DataForSEO credential envelope is incomplete.'},cors);
    const spec=taskFor(researchModule,query,target,location,languageCode,depth);
    const endpoint=`${DFS_BASE}${spec.endpoint}`;
    const fingerprint=await sha256(JSON.stringify({workspaceId,clientKey,module:researchModule,query,target:cleanTarget(target),location,languageCode,depth}));
    const startedAt=new Date().toISOString();
    const {data:runRow,error:runError}=await admin.from('research_runs').insert({workspace_id:workspaceId,client_key:clientKey,adapter:`dataforseo:${researchModule}`,provider_connection_id:connection.id,status:'running',evidence_tier:'unmeasured',request_fingerprint:fingerprint,source_summary:{provider:'DataForSEO',module:researchModule,endpoint,requestedAt:startedAt},started_at:startedAt,created_by:userData.user.id}).select('id').single();
    if (runError) throw new Error(`Could not create research ledger row: ${runError.message}`);

    try {
      const auth=btoa(`${login}:${password}`);
      const response=await fetch(endpoint,{method:'POST',headers:{'Authorization':`Basic ${auth}`,'Content-Type':'application/json'},body:JSON.stringify([spec.task])});
      const raw:unknown=await response.json().catch(()=>({}));
      const err=providerError(raw);
      if (!response.ok||err) throw new Error(err||`DataForSEO returned HTTP ${response.status}.`);
      const output=normalize(researchModule,raw);
      const cost=providerCost(raw);
      const completedAt=new Date().toISOString();
      const rawRecord=objectValue(raw);
      const sourceSummary={provider:'DataForSEO',module:researchModule,endpoint,requestedAt:startedAt,completedAt,providerCostUsd:cost,providerStatusCode:rawRecord.status_code ?? null,providerStatusMessage:text(rawRecord.status_message,300)};
      await admin.from('research_runs').update({status:'complete',evidence_tier:'measured',source_summary:sourceSummary,output_summary:output,error_summary:null,completed_at:completedAt}).eq('id',runRow.id);
      try { await admin.rpc('v900_record_provider_usage_service',{p_workspace_id:workspaceId,p_connection_id:connection.id,p_provider:'dataforseo',p_adapter:researchModule,p_purpose:'Scout visibility research',p_estimated_units:1,p_actual_units:1,p_status:'complete',p_source_url:endpoint,p_metadata:{researchRunId:runRow.id,providerCostUsd:cost,module:researchModule}}); } catch (_) { /* usage telemetry must not discard measured evidence */ }
      const run={id:runRow.id,workspaceId,clientKey,module:researchModule,provider:'DataForSEO',status:'complete',evidenceTier:'measured',measuredAt:completedAt,source:sourceSummary,output};
      return json(200,{ok:true,run},cors);
    } catch (providerFailure) {
      const message=providerFailure instanceof Error?providerFailure.message:'Provider request failed.';
      await admin.from('research_runs').update({status:'error',evidence_tier:'unmeasured',error_summary:text(message,1000),completed_at:new Date().toISOString()}).eq('id',runRow.id);
      try { await admin.rpc('v900_record_provider_usage_service',{p_workspace_id:workspaceId,p_connection_id:connection.id,p_provider:'dataforseo',p_adapter:researchModule,p_purpose:'Scout visibility research',p_estimated_units:1,p_actual_units:null,p_status:'error',p_source_url:endpoint,p_metadata:{researchRunId:runRow.id,module:researchModule,error:text(message,500)}}); } catch (_) { /* best-effort usage telemetry */ }
      return json(502,{ok:false,error:message},cors);
    }
  } catch (error) {
    return json(500,{ok:false,error:error instanceof Error?error.message:'Research execution failed.'},cors);
  }
});

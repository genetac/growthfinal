import {NextResponse} from 'next/server';
import {env} from 'cloudflare:workers';
const events=new Set(['page_view','cta_click','form_start','form_submit','phone_click','email_click']);
const headers={'Cache-Control':'no-store'};
export async function OPTIONS(request:Request){return new Response(null,{status:request.headers.get('origin')===new URL(request.url).origin?204:403,headers});}
/** Public analytics is consented, anonymous and bounded. It is observational
 * telemetry, never a verified order, payment or causal outcome receipt. */
export async function POST(request:Request){try{
  const origin=new URL(request.url).origin;
  if(request.headers.get('origin')!==origin)throw Error('Use the same-origin public-site collector.');
  const raw=await request.text();if(raw.length>3000)throw Error('Event too large.');
  const input=JSON.parse(raw);
  if(input.consent!=='granted')return new Response(null,{status:204,headers});
  const businessId=String(input.businessId||''),session=String(input.sessionId||''),event=String(input.eventName||'');
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(businessId)||!/^[A-Za-z0-9_-]{16,120}$/.test(session)||!events.has(event))throw Error('Invalid anonymous event.');
  const site=await env.DB.prepare(`SELECT s.workspace_id,s.public_slug FROM managed_sites s JOIN managed_site_releases r ON r.id=s.active_release_id AND r.business_id=s.business_id WHERE s.business_id=? AND s.status='live' AND r.status='active'`).bind(businessId).first<{workspace_id:string;public_slug:string}>();
  if(!site)throw Error('No active public release.');
  const referrer=new URL(request.headers.get('referer')||'');
  if(referrer.origin!==origin||!referrer.pathname.startsWith(`/managed/${site.public_slug}/`))throw Error('Event does not belong to this public release.');
  const hash=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(x=>x.toString(16).padStart(2,'0')).join('');
  const sessionHash=await hash(`${businessId}:${session}`),at=new Date().toISOString(),day=at.slice(0,10),path=String(input.path||'/').split(/[?#]/)[0].slice(0,250);
  if(!path.startsWith('/')||/[\u0000-\u001f]/.test(path))throw Error('Invalid page path.');
  const id='pae_'+await hash(`${businessId}:${sessionHash}:${event}:${path}:${Math.floor(Date.now()/10000)}`);
  const result=await env.DB.prepare(`INSERT INTO privacy_analytics_events(id,workspace_id,business_id,session_hash,event_name,path,referrer_host,metadata_json,consent_state,created_at)
    SELECT ?,?,?,?,?,?,'','{}','granted',? WHERE (SELECT COUNT(*) FROM privacy_analytics_events WHERE business_id=? AND session_hash=? AND created_at>=?)<120 AND (SELECT COUNT(*) FROM privacy_analytics_events WHERE business_id=? AND created_at>=?)<10000 ON CONFLICT(id) DO NOTHING`)
    .bind(id,site.workspace_id,businessId,sessionHash,event,path,at,businessId,sessionHash,day,businessId,day).run();
  return NextResponse.json({ok:true,recorded:Boolean(result.meta.changes)},{status:202,headers});
}catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Event rejected.'},{status:400,headers});}}

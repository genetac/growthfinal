import { and,eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { workspaceIntegrationCredentials } from '@/db/schema';
import { encryptCredential,decryptCredential } from './credential-vault';
import { runtimeValue } from './runtime';

export const editableIntegrationDefinitions=[
  {id:'sender',label:'Sender email & SMS',group:'Client marketing',unlocks:'Secure token storage and read-only account verification. Campaign sending, contact sync and SMS execution require further implementation.',fields:[{key:'SENDER_API_TOKEN',label:'Sender API token',secret:true}]},
  {id:'google-places',label:'Google Places (billable fallback)',group:'Optional Maps source',unlocks:'One bounded billable Places discovery when no browser collector is configured. Saving explicitly enables this fallback.',fields:[{key:'GOOGLE_PLACES_API_KEY',label:'Places API key — saving enables billable discovery',secret:true}]},
  {id:'dataforseo',label:'DataForSEO',group:'SEO measurements',unlocks:'Keywords, localized search results and backlink datasets',fields:[{key:'DATAFORSEO_LOGIN',label:'API login',secret:false},{key:'DATAFORSEO_PASSWORD',label:'API password',secret:true}]},
  {id:'serpapi',label:'SerpApi',group:'SEO measurements',unlocks:'Localized search result fallback',fields:[{key:'SERPAPI_API_KEY',label:'API key',secret:true}]},
  {id:'valueserp',label:'VALUE SERP',group:'SEO measurements',unlocks:'Localized search result fallback',fields:[{key:'VALUESERP_API_KEY',label:'API key',secret:true}]},
  {id:'pagespeed',label:'Google PageSpeed',group:'Website performance',unlocks:'Mobile Lighthouse performance, accessibility and SEO diagnostics',fields:[{key:'PAGESPEED_API_KEY',label:'API key',secret:true}]},
  {id:'crux',label:'Chrome UX Report',group:'Website performance',unlocks:'Real-user field performance for eligible sites',fields:[{key:'CRUX_API_KEY',label:'API key',secret:true}]},
  {id:'rekvizitai',label:'Rekvizitai licensed gateway',group:'Business identity',unlocks:'Licensed Lithuanian company and public business contact evidence',fields:[{key:'REKVIZITAI_API_URL',label:'Licensed gateway URL',secret:false},{key:'REKVIZITAI_API_KEY',label:'API key',secret:true}]},
] as const;
function definition(id:string){const value=editableIntegrationDefinitions.find(row=>row.id===id);if(!value)throw Error('Choose a supported research integration.');return value;}
export async function resolveWorkspaceIntegrationValues(workspaceId?:string):Promise<Record<string,string>> {
  if(!workspaceId)return {};
  const rows=await getDb().select().from(workspaceIntegrationCredentials).where(eq(workspaceIntegrationCredentials.workspaceId,workspaceId)),values:Record<string,string>={};
  for(const row of rows){const spec=editableIntegrationDefinitions.find(item=>item.id===row.providerId);if(!spec)continue;const saved=row.status==='disconnected'?{}:JSON.parse(await decryptCredential(row.secretEncrypted)) as Record<string,string>;for(const field of spec.fields)values[field.key]=row.status==='disconnected'?'':String(saved[field.key]||'');if(spec.id==='google-places')values.GROWTH_OS_PLACES_ENABLED=row.status==='disconnected'?'false':'true';}
  return values;
}
export async function integrationSettingSummaries(workspaceId:string) {
  const rows=await getDb().select().from(workspaceIntegrationCredentials).where(eq(workspaceIntegrationCredentials.workspaceId,workspaceId));
  return editableIntegrationDefinitions.map(spec=>{const row=rows.find(item=>item.providerId===spec.id),env=spec.id!=='sender'&&spec.fields.every(field=>runtimeValue(field.key))&&(spec.id!=='google-places'||runtimeValue('GROWTH_OS_PLACES_ENABLED')==='true');return {...spec,source:row?(row.status==='disconnected'?'disconnected':'workspace-vault'):env?'server-environment':'unconfigured',configured:row?row.status!=='disconnected':env,updatedAt:row?.updatedAt||'',status:row?.status||'not-saved'};});
}
export async function integrationReadiness(workspaceId:string) {
  const summaries=await integrationSettingSummaries(workspaceId),values:Record<string,string>={},updated:Record<string,string>={};
  for(const row of summaries){if(row.source==='workspace-vault'||row.source==='disconnected'){for(const field of row.fields)values[field.key]=row.configured?'workspace-configured':'';if(row.id==='google-places')values.GROWTH_OS_PLACES_ENABLED=row.configured?'true':'false';updated[row.id]=row.updatedAt;}}
  return {values,updated};
}
export async function saveIntegrationSettings(workspaceId:string,providerId:string,input:Record<string,unknown>,actor:string) {
  const spec=definition(providerId),db=getDb(),where=and(eq(workspaceIntegrationCredentials.workspaceId,workspaceId),eq(workspaceIntegrationCredentials.providerId,providerId));
  const existing=await db.query.workspaceIntegrationCredentials.findFirst({where});
  const old=existing&&existing.status!=='disconnected'?JSON.parse(await decryptCredential(existing.secretEncrypted)) as Record<string,string>:{};
  const values:Record<string,string>={};
  for(const field of spec.fields){const supplied=String(input[field.key]||'').trim();if(supplied.length>8000||/[\r\n\0]/.test(supplied))throw Error(`${field.label} contains invalid characters.`);values[field.key]=supplied||old[field.key]||(providerId==='sender'?'':runtimeValue(field.key));if(!values[field.key])throw Error(`Enter ${field.label}.`);}
  if(providerId==='rekvizitai'){const url=new URL(values.REKVIZITAI_API_URL);if(url.protocol!=='https:'||url.username||url.password||/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[|0\.)/i.test(url.hostname))throw Error('Use your licensed public HTTPS gateway URL.');}
  const timestamp=new Date().toISOString(),secretEncrypted=await encryptCredential(JSON.stringify(values));
  await db.insert(workspaceIntegrationCredentials).values({id:existing?.id||'integration_'+crypto.randomUUID(),workspaceId,providerId,secretEncrypted,status:'saved',updatedBy:actor,updatedAt:timestamp}).onConflictDoUpdate({target:[workspaceIntegrationCredentials.workspaceId,workspaceIntegrationCredentials.providerId],set:{secretEncrypted,status:'saved',updatedBy:actor,updatedAt:timestamp}});
  return integrationSettingSummaries(workspaceId);
}
export async function disconnectIntegrationSettings(workspaceId:string,providerId:string,actor:string) {
  definition(providerId);await getDb().insert(workspaceIntegrationCredentials).values({id:'integration_'+crypto.randomUUID(),workspaceId,providerId,secretEncrypted:'',status:'disconnected',updatedBy:actor,updatedAt:new Date().toISOString()}).onConflictDoUpdate({target:[workspaceIntegrationCredentials.workspaceId,workspaceIntegrationCredentials.providerId],set:{secretEncrypted:'',status:'disconnected',updatedBy:actor,updatedAt:new Date().toISOString()}});return integrationSettingSummaries(workspaceId);
}

import {env} from 'cloudflare:workers';
import {sha256Hex} from './public-api-contract';
import {authorizeProjectArchive} from './project-operations';

export const projectArchiveLimit=8*1024*1024;
type Access=Awaited<ReturnType<typeof authorizeProjectArchive>>;
async function keyFor(access:Access){return 'welcome-uploads/project-'+await sha256Hex(JSON.stringify([access.workspaceId,access.projectKey]))+'.archive';}
function readable(meta:Record<string,string>|undefined,access:Access):meta is Record<string,string>{const expiry=Date.parse(meta?.expiresAt||'');return meta?.workspaceId===access.workspaceId&&meta?.projectKey===access.projectKey&&Number.isFinite(expiry)&&expiry>Date.now();}
function metadata(meta:Record<string,string>){return {available:true,filename:meta.filename,createdAt:meta.createdAt,expiresAt:meta.expiresAt,state:meta.state,executed:false};}
/** The retained archive is an opaque, write-once object, never extracted or run. */
export async function saveProjectArchive(request:Request,projectKey:string,name:string,bytes:Uint8Array){
 const access=await authorizeProjectArchive(request,projectKey),bucket=env.BUCKET;if(!bucket)throw Error('Private archive storage is not configured.');
 if(request.headers.get('x-project-archive-rights')!=='confirmed')throw Error('Confirm the rights and removal of secrets and customer data.');
 if(!bytes.length||bytes.length>projectArchiveLimit)throw Error('Choose a ZIP or RAR file up to 8 MiB.');
 const filename=name.replace(/[^\p{L}\p{N}._ -]/gu,'').slice(0,120),zip=bytes[0]===0x50&&bytes[1]===0x4b&&((bytes[2]===3&&bytes[3]===4)||(bytes[2]===5&&bytes[3]===6)),rar=[82,97,114,33,26,7].every((v,i)=>bytes[i]===v);
 if(!(/\.zip$/i.test(filename)&&zip||/\.rar$/i.test(filename)&&rar))throw Error('The archive filename and signature must identify ZIP or RAR.');
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes).buffer))).map(n=>n.toString(16).padStart(2,'0')).join(''),key=await keyFor(access),old=await bucket.head(key);
 if(old){if(readable(old.customMetadata,access)&&old.customMetadata.sha256===sha)return {...metadata(old.customMetadata),duplicate:true};throw Error('A source archive already exists for this project. It cannot be replaced here.');}
 const at=new Date(),meta={workspaceId:access.workspaceId,projectKey:access.projectKey,actor:access.actor,filename,sha256:sha,state:rar?'manual-rar-review':'quarantined-zip-review',createdAt:at.toISOString(),expiresAt:new Date(at.getTime()+30*86400000).toISOString()};
 const saved=await bucket.put(key,bytes,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/octet-stream'},customMetadata:meta});if(!saved)throw Error('An archive was received concurrently. Retry the same file.');return {...metadata(meta),duplicate:false};
}
export async function projectArchiveForAdmin(request:Request,projectKey:string,download=false){
 const access=await authorizeProjectArchive(request,projectKey),bucket=env.BUCKET;if(!bucket)return {available:false,configured:false,object:null};
 const key=await keyFor(access);
 if(download){const object=await bucket.get(key);if(!object||!readable(object.customMetadata,access))return {available:false,configured:true,object:null};return {...metadata(object.customMetadata),configured:true,object};}
 const object=await bucket.head(key);if(!object||!readable(object.customMetadata,access))return {available:false,configured:true,object:null};return {...metadata(object.customMetadata),configured:true,object:null};
}

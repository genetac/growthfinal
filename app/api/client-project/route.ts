import {NextResponse} from 'next/server';
import {env} from 'cloudflare:workers';
import {and,eq,desc} from 'drizzle-orm';
import {getDb} from '@/db';
import {clientDeliveryReceipts} from '@/db/schema';
import {ownerFromRequest,actorFromRequest} from '@/lib/runtime';
import {assertRequestPermission} from '@/lib/access';
import {getWorkspaceSnapshot} from '@/lib/product-data';
import {loadUnifiedDossier} from '@/lib/unified-dossier';
import {loadClientPresentationSelection} from '@/lib/client-presentation-storage';
import {siteBackboneProfile,sitePageBriefs} from '@/lib/site-delivery-plan';
import {buildClientProject} from '@/lib/client-project-builder';
import {clientArtifactIdentity} from '@/lib/client-artifact-identity';
import {fetchPublicWebsite} from '@/lib/public-web-fetch';
import registry from '@/public/client-kits/registry.json';
import {readBoundedText} from '@/lib/request-boundary';
const headers={'Cache-Control':'no-store'};
const hash=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes).buffer))).map(x=>x.toString(16).padStart(2,'0')).join('');
async function scope(request:Request,businessId:string,write=false){const owner=await ownerFromRequest(request,write?'operate':'read');await assertRequestPermission(request,write?'operate':'read',businessId);const snapshot=await getWorkspaceSnapshot(owner,request,businessId),business=snapshot.businesses.find(row=>row.id===businessId);if(!business)throw Error('Business was not found in this workspace.');return {owner,snapshot,business};}
export async function GET(request:Request){try{const businessId=new URL(request.url).searchParams.get('businessId')||'',{snapshot}=await scope(request,businessId);return NextResponse.json({receipts:await getDb().select().from(clientDeliveryReceipts).where(and(eq(clientDeliveryReceipts.workspaceId,snapshot.workspace.id),eq(clientDeliveryReceipts.businessId,businessId))).orderBy(desc(clientDeliveryReceipts.createdAt)).limit(30)},{headers});}catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Delivery unavailable.'},{status:400,headers});}}
export async function POST(request:Request){try{
 await ownerFromRequest(request,'operate');const raw=await readBoundedText(request,8000);const input=JSON.parse(raw),businessId=String(input.businessId||''),{owner,snapshot,business}=await scope(request,businessId,true);
 if(input.operation==='verify-staging'){
  const receipt=await getDb().query.clientDeliveryReceipts.findFirst({where:and(eq(clientDeliveryReceipts.id,String(input.receiptId)),eq(clientDeliveryReceipts.workspaceId,snapshot.workspace.id),eq(clientDeliveryReceipts.businessId,businessId))});
  if(!receipt||receipt.stage!=='source')throw Error('Choose an exact generated source receipt.');
  const details=JSON.parse(receipt.detailsJson),origin=details.manifest.profile.previewOrigin||details.manifest.profile.origin;
  const response=await fetchPublicWebsite(origin+'/api/health');if(!response.ok)throw Error('Staging health check did not succeed.');
  const health=await response.json() as {ok?:boolean;manifestHash?:string};if(health.ok!==true||health.manifestHash!==receipt.manifestHash)throw Error('The running site does not attest to this exact client manifest. Rebuild and redeploy it.');
  await getDb().insert(clientDeliveryReceipts).values({id:'delivery_'+crypto.randomUUID(),workspaceId:snapshot.workspace.id,businessId,manifestHash:receipt.manifestHash,stage:'staging-health',state:'observed',detailsJson:JSON.stringify({origin,sourceReceiptId:receipt.id,scope:'Health and manifest match only; this does not attest the generated archive bytes. Payments, restore and production readiness remain separate.'}),actor:actorFromRequest(request)});
  return NextResponse.json({ok:true,detail:'Staging health and exact manifest observed. Provider and restore tests remain required.'},{headers});
 }
 const saved=await loadClientPresentationSelection(snapshot.workspace.id,businessId);if(!saved||saved.revision!==input.revision)throw Error('Save the module choices, then reload the current selection before generating source.');
 const dossier=await loadUnifiedDossier(owner,snapshot,business);if(!dossier.research.some(row=>Boolean(row.confirmedAt)))throw Error('Confirm this exact business first.');
 if(input.evidenceHash!==dossier.evidenceHash)throw Error('Evidence changed. Refresh the dossier before generating source.');
 const profile={...siteBackboneProfile(dossier,saved.selection.runtime,saved.selection.modules,saved.selection),origin:String(input.origin||''),designId:String(input.designId||''),market:{city:dossier.researchTarget.city,country:dossier.researchTarget.country,locale:String(input.locale||''),timeZone:String(input.timeZone||''),currency:String(input.currency||'')}};
 const template=registry.packages.find(row=>row.target===profile.deliveryTarget);if(!template)throw Error('Template is unavailable.');
 const assets=(env as unknown as {ASSETS?:Fetcher}).ASSETS;if(!assets)throw Error('The template asset binding is unavailable in this deployment.');
 const templateResponse=await assets.fetch(new Request(new URL('/client-kits/'+template.file,request.url)));if(!templateResponse.ok)throw Error('Client template could not be loaded.');
 const templateBytes=new Uint8Array(await templateResponse.arrayBuffer());if(await hash(templateBytes)!==template.sha256)throw Error('Client template checksum mismatch.');
 const built=buildClientProject(templateBytes,{profile,identity:{phone:dossier.presentation.identity.phone,address:dossier.presentation.identity.address,mapsUrl:dossier.presentation.identity.mapsUrl},evidenceHash:dossier.evidenceHash,pageBriefs:sitePageBriefs(dossier)});
 const manifestHash=await hash(new TextEncoder().encode(JSON.stringify(built.manifest))),{artifactKey,artifactSha256}=clientArtifactIdentity(snapshot.workspace.id,businessId,manifestHash,built.bytes);
 if(!env.BUCKET)throw Error('Project storage is not configured.');
 await env.BUCKET.put(artifactKey,built.bytes,{httpMetadata:{contentType:'application/zip'}});
 await getDb().insert(clientDeliveryReceipts).values({id:'delivery_'+crypto.randomUUID(),workspaceId:snapshot.workspace.id,businessId,manifestHash,stage:'source',state:'generated',artifactKey,detailsJson:JSON.stringify({manifest:built.manifest,artifactSha256,templateSha256:template.sha256,files:built.files,selectionRevision:saved.revision}),actor:actorFromRequest(request)});
 return new Response(built.bytes,{headers:{...headers,'Content-Type':'application/zip','Content-Disposition':`attachment; filename="${profile.clientId}-source.zip"`,'X-Manifest-Hash':manifestHash,'X-Artifact-SHA256':artifactSha256}});
}catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Project generation failed.'},{status:400,headers});}}

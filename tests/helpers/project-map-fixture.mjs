import './alias-loader.mjs';
import {readFileSync,readdirSync} from 'node:fs';
import {createD1Shim} from './d1-shim.mjs';import {configureTestDb} from './stub-db.mjs';
import {testBindings} from './stub-workers-env.mjs';
import {welcomeProposalOffers} from '../../lib/welcome-catalog.ts';
export const shim=createD1Shim({enforceD1Limits:true});for(const f of readdirSync(new URL('../../drizzle/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())shim.exec(readFileSync(new URL('../../drizzle/'+f,import.meta.url),'utf8'));configureTestDb(shim);
export const owner='map-owner@growth-os.local';process.env.GROWTH_OS_LOCAL='true';process.env.GROWTH_OS_REQUIRE_AUTH='false';process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner;process.env.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY=Buffer.alloc(32,32).toString('base64url');
export const objects=new Map();testBindings.BUCKET={async head(key){const x=objects.get(key);return x?{customMetadata:x.meta}:null;},async get(key){const x=objects.get(key);return x?{customMetadata:x.meta,body:new Response(x.bytes).body}:null;},async put(key,bytes,options){if(options?.onlyIf?.etagDoesNotMatch==='*'&&objects.has(key))return null;objects.set(key,{bytes:new Uint8Array(bytes),meta:options.customMetadata});return {key};}};
export const ops=await import('../../lib/project-operations.ts'),welcome=await import('../../lib/welcome-intake.ts');
export const req=(key='')=>new Request('http://localhost/api/project-operations'+(key?'?'+new URLSearchParams({projectKey:key}):''));
const admin=await welcome.welcomeAdminState(req()),published=await welcome.publishWelcomeOffers(req(),{offers:welcomeProposalOffers,catalogHash:admin.catalogHash,confirmPricing:true}),token=new URL(published.url).searchParams.get('offer'),catalog=await welcome.publicWelcomeCatalog(token);
export const intake={token,catalogHash:catalog.catalogHash,cart:['plan-partner'],idempotencyKey:'map-fixture:intake-0001',businessName:'Example workshop',category:'service business',city:'Kaunas',country:'Lithuania',website:'https://example.invalid',contactName:'Sample owner',contactEmail:'owner@example.invalid',consent:true,company:''};
export const receipt=await welcome.registerWelcomeProject(intake),order=shim.sqlite.prepare('SELECT * FROM agency_order_requests WHERE idempotency_key=?').get(intake.idempotencyKey),key='order:'+order.id,workspaceId=order.workspace_id;
export async function detail(){return (await ops.getProjectOperationsState(req(key))).selected;}
export async function command(operation,data,id='map-fixture:'+crypto.randomUUID(),revision){return ops.mutateProject(req(key),{projectKey:key,operation,data,commandId:id,revision:revision??(await detail()).revision});}

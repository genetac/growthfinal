import test from 'node:test';import assert from 'node:assert/strict';
import {moduleEvidenceState,normalizeModuleQualification,normalizeModuleProviderCheck} from '../../../lib/module-delivery-evidence.ts';import {qualification,normalChecks,provider,now,businessId,observed} from './helpers.mjs';

test('legacy or malformed provider lists fail closed without deleting historical records',()=>{
 const old=qualification();delete old.payload.providerRequirements;const checks=normalChecks(old,'provider');const prior={id:'old-acceptance',type:'module-client-acceptance',revision:30,actor:'owner',at:now,payload:{moduleId:'payments',qualificationId:old.id,businessId}};
 const s=moduleEvidenceState([old,...checks,prior],'payments',now,businessId);assert.equal(s.providerRequirementsDeclared,false);assert.equal(s.readyForClientReview,false);assert.equal(s.clientAccepted,false);assert.equal(s.clientAcceptance.id,'old-acceptance');
 const malformed=qualification({moduleId:'crm',providerRequirements:[]});malformed.payload.providerRequirements=['duplicate','duplicate'];assert.equal(moduleEvidenceState([malformed,...normalChecks(malformed)],'crm',now,businessId).readyForClientReview,false);
 assert.throws(()=>normalizeModuleQualification({moduleId:'payments',runtime:'node',providerRequirements:[]}),/List each required provider/);
 assert.throws(()=>normalizeModuleQualification({moduleId:'payments',runtime:'node',providerRequirements:['dup','dup']}),/unique integration/);
});
test('provider or controlled observations cannot substitute for intended-runtime checks',()=>{
 const q=qualification(),providers=[provider(q,'stripe:merchant-a',20),provider(q,'paypal:merchant-a',21)];for(const kind of ['controlled','provider']){const state=moduleEvidenceState([q,...normalChecks(q,kind),...providers],'payments',now,businessId);assert.equal(state.providerEvidenceSatisfied,true);assert.equal(state.readyForClientReview,false);}
});
test('failure, expiry, another tenant, build or qualification cannot satisfy a provider obligation',()=>{
 const q=qualification(),checks=normalChecks(q),stripe=provider(q,'stripe:merchant-a',20),bad=provider(q,'paypal:merchant-a',21,'failed');
 assert.equal(moduleEvidenceState([q,...checks,stripe,bad],'payments',now,businessId).providerEvidenceSatisfied,false);
 const due=provider(q,'paypal:merchant-a',22,'passed',{recheckAfter:'2026-11-03T11:00:00.000Z'});assert.equal(moduleEvidenceState([q,...checks,stripe,due],'payments',now,businessId).providers.find(p=>p.integrationId==='paypal:merchant-a').state,'recheck-due');
 for(const [key,value] of [['businessId','other'],['build','old-build'],['qualificationId','old-qualification']]){const wrong=provider(q,'paypal:merchant-a',23);wrong.payload[key]=value;assert.equal(moduleEvidenceState([q,...checks,stripe,wrong],'payments',now,businessId).providerEvidenceSatisfied,false,key);}
});
test('provider mutations enforce exact identity, qualification, declared integration and honest failure data',()=>{
 const q=qualification(),raw={moduleId:'payments',qualificationId:q.id,integrationId:'stripe:merchant-a',result:'passed',observedAt:observed,sourceReference:'run',providerReference:'receipt',actual:'Observed',exceptions:'',failureOwner:'operator',recheckAfter:''};
 assert.throws(()=>normalizeModuleProviderCheck({...raw,integrationId:'not-selected'},now,q,businessId,'id'),/Choose an integration/);
 assert.throws(()=>normalizeModuleProviderCheck({...raw,integrationId:'stripe:merchant-a'+('x'.repeat(101))},now,q,businessId,'id'),/valid integration/);
 assert.throws(()=>normalizeModuleProviderCheck({...raw,businessId:'other'},now,q,businessId,'id'),/unsupported fields/);
 assert.throws(()=>normalizeModuleProviderCheck({...raw,providerReference:''},now,q,businessId,'id'),/Provider receipt/);
 assert.throws(()=>normalizeModuleProviderCheck({...raw,result:'failed',exceptions:''},now,q,businessId,'id'),/Failure \/ blocked disposition/);
 assert.throws(()=>normalizeModuleProviderCheck({...raw,observedAt:'2026-11-04T00:00:00.000Z'},now,q,businessId,'id'),/future/);
 assert.throws(()=>normalizeModuleProviderCheck({...raw,recheckAfter:'2026-11-03T09:00:00.000Z'},now,q,businessId,'id'),/recheck/);
});
test('the project command refuses provider evidence before identity confirmation or for an old qualification',async()=>{
 const f=await import('../../helpers/project-map-fixture.mjs'),{confirmFixtureBusiness,qualificationInput,providerInput}=await import('./helpers.mjs');
 await assert.rejects(f.command('module-provider-check',providerInput('unconfirmed','stripe:one')),/Confirm the exact business/);confirmFixtureBusiness(f);
 const first=await f.command('module-qualification',qualificationInput());await f.command('module-qualification',qualificationInput());
 await assert.rejects(f.command('module-provider-check',providerInput(first.eventId,'stripe:one')),/Choose an integration/);
 const current=(await f.detail()).events.filter(e=>e.type==='module-qualification').at(-1);await assert.rejects(f.command('module-provider-check',{...providerInput(current.id,'stripe:one'),businessId:'other'}),/unsupported fields/);
});
test('out-of-order event arrays cannot hide a newer provider failure or qualification',()=>{
 const q=qualification(),checks=normalChecks(q),stripe=provider(q,'stripe:merchant-a',20),paypal=provider(q,'paypal:merchant-a',21),failed=provider(q,'stripe:merchant-a',22,'failed');
 const state=moduleEvidenceState([failed,paypal,stripe,...checks,q],'payments',now,businessId);assert.equal(state.providers.find(p=>p.integrationId==='stripe:merchant-a').state,'failed');assert.equal(state.readyForClientReview,false);
});
test('a verified view-only member cannot append provider evidence',async()=>{
 const f=await import('../../helpers/project-map-fixture.mjs'),helpers=await import('./helpers.mjs');let detail=await f.detail();if(!detail.target.identityConfirmed){helpers.confirmFixtureBusiness(f);detail=await f.detail();}
 const email='provider-viewer@example.test',at=new Date().toISOString();
 f.shim.sqlite.prepare('INSERT INTO workspace_members (id,workspace_id,email,role,business_scope_json,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').run('provider-viewer',f.workspaceId,email,'viewer',JSON.stringify([detail.target.businessId]),'active',at,at);
 const priorNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator'),priorMode=process.env.GROWTH_OS_DEPLOYMENT_MODE,priorAuth=process.env.GROWTH_OS_REQUIRE_AUTH;
 Object.defineProperty(globalThis,'navigator',{value:{userAgent:'Cloudflare-Workers'},configurable:true});process.env.GROWTH_OS_DEPLOYMENT_MODE='sites';process.env.GROWTH_OS_REQUIRE_AUTH='true';
 try{const request=new Request('http://localhost/api/project-operations',{headers:{'oai-authenticated-user-id':'provider-viewer','oai-authenticated-user-email':email,'x-growth-os-workspace-id':f.workspaceId}});await assert.rejects(f.ops.mutateProject(request,{projectKey:f.key,operation:'module-provider-check',data:helpers.providerInput('q','stripe:one'),commandId:'module-provider:viewer-001',revision:0}),error=>error.status===403);}
 finally{if(priorNavigator)Object.defineProperty(globalThis,'navigator',priorNavigator);else delete globalThis.navigator;if(priorMode===undefined)delete process.env.GROWTH_OS_DEPLOYMENT_MODE;else process.env.GROWTH_OS_DEPLOYMENT_MODE=priorMode;process.env.GROWTH_OS_REQUIRE_AUTH=priorAuth;}
});

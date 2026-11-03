import test from 'node:test';import assert from 'node:assert/strict';
import {moduleEvidenceState,normalizeModuleQualification} from '../../../lib/module-delivery-evidence.ts';
import {qualification,normalChecks,provider,now,businessId} from './helpers.mjs';

test('client review requires each declared provider and every intended-runtime check independently',()=>{
 const q=qualification(),checks=normalChecks(q),stripe=provider(q,'stripe:merchant-a',20),paypal=provider(q,'paypal:merchant-a',21);
 const missing=moduleEvidenceState([q,...checks,stripe],'payments',now,businessId);assert.equal(missing.providerEvidenceSatisfied,false);assert.equal(missing.readyForClientReview,false);assert.equal(missing.providers.find(p=>p.integrationId==='paypal:merchant-a').state,'not-run');
 const ready=moduleEvidenceState([q,...checks,stripe,paypal],'payments',now,businessId);assert.equal(ready.providerEvidenceSatisfied,true);assert.equal(ready.readyForClientReview,true);assert.equal(ready.clientAccepted,false);
 const acceptance={id:'acceptance',type:'module-client-acceptance',revision:22,actor:'owner',at:now,payload:{moduleId:'payments',qualificationId:q.id,businessId}};assert.equal(moduleEvidenceState([q,...checks,stripe,paypal,acceptance],'payments',now,businessId).clientAccepted,true);
 const later=provider(q,'stripe:merchant-a',23);assert.equal(moduleEvidenceState([q,...checks,stripe,paypal,acceptance,later],'payments',now,businessId).clientAccepted,false);
});
test('a qualified manual CRM path without a provider remains possible while explicitly declared integrations need proof',()=>{
 const q=qualification({moduleId:'crm',providerRequirements:[]}),checks=normalChecks(q);assert.equal(moduleEvidenceState([q,...checks],'crm',now,businessId).readyForClientReview,true);
 const withProvider=qualification({moduleId:'crm',providerRequirements:['external-crm:one']});assert.equal(moduleEvidenceState([withProvider,...normalChecks(withProvider)],'crm',now,businessId).readyForClientReview,false);
});
test('legacy qualifications retain their original normalized shape',()=>{
 const raw={moduleId:'crm',runtime:'node',build:'b',configuration:'c',system:'s',capacityReference:'a',isolationReference:'b',recoveryReference:'c'};const saved=normalizeModuleQualification(raw);assert.equal(Object.hasOwn(saved,'providerRequirements'),false);
});
test('the actual project command persists separate provider checks and only accepts after all declared checks pass',async()=>{
 const f=await import('../../helpers/project-map-fixture.mjs'),{confirmFixtureBusiness,qualificationInput,providerInput}=await import('./helpers.mjs');const {moduleContract}=await import('../../../lib/module-contract.ts');const business=confirmFixtureBusiness(f);
 const q=await f.command('module-qualification',qualificationInput()),stripeInput=providerInput(q.eventId,'stripe:one'),stripeId='module-provider:stripe-001';const stripe=await f.command('module-provider-check',stripeInput,stripeId);
 await assert.rejects(f.command('module-client-acceptance',{moduleId:'payments',acceptedAt:new Date().toISOString(),clientReference:'client-ref',note:'Approved scope.'}),/every intended-runtime and provider check/);
 await f.command('module-provider-check',providerInput(q.eventId,'paypal:one'),'module-provider:paypal-001');const c=moduleContract('payments');
 for(const check of c.checks)await f.command('module-check',{moduleId:'payments',checkId:check.id,contractVersion:c.version,scopeVersion:c.scopeVersion,result:'passed',kind:'intended-runtime',runtime:'node',build:'build-a',configuration:'config-a',system:'host-a',observedAt:new Date(Date.now()-60000).toISOString(),sourceReference:'run:'+check.id,actual:'Passed.',exceptions:'',failureOwner:'operator',recheckAfter:''});
 let detail=await f.detail(),state=moduleEvidenceState(detail.events,'payments',new Date().toISOString(),business);assert.equal(state.readyForClientReview,true);assert.deepEqual(state.providers.map(p=>p.state),['passed','passed']);
 const accepted=await f.command('module-client-acceptance',{moduleId:'payments',acceptedAt:new Date().toISOString(),clientReference:'client-ref',note:'Approved scope.'});assert.equal(moduleEvidenceState(accepted.project.events,'payments',new Date().toISOString(),business).clientAccepted,true);
 await f.command('module-qualification',qualificationInput());const replay=await f.command('module-provider-check',stripeInput,stripeId,0);assert.equal(replay.duplicate,true);assert.equal(replay.eventId,stripe.eventId);
 detail=await f.detail();state=moduleEvidenceState(detail.events,'payments',new Date().toISOString(),business);assert.equal(state.readyForClientReview,false);assert.equal(state.clientAccepted,false);
});
test('the project interface lists every declared integration and a separate result form',async()=>{
 const {render}=await import('./ui-helper.mjs'),q=qualification(),events=[q,...normalChecks(q),provider(q,'stripe:merchant-a',20)],project={target:{businessId,identityConfirmed:true,selection:[{solutionIds:['payments']}]},events,permissions:{approve:true,work:true},historyLimited:false,revision:20};
 const html=render(project);assert.match(html,/stripe:merchant-a/);assert.match(html,/paypal:merchant-a/);assert.match(html,/Record this integration result/);assert.match(html,/operator-declared/);assert.match(html,/intended-runtime checks passed/);
});

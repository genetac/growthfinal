import test from 'node:test';import assert from 'node:assert/strict';import {projectEvidenceVisibility} from '../../../lib/project-evidence-visibility.ts';import {moduleEvidenceState} from '../../../lib/module-delivery-evidence.ts';import {qualification,normalChecks,provider,now,businessId} from '../module-provider-obligations/helpers.mjs';import {render} from '../module-layer-ui/helpers.mjs';
const event=(type,revision,payload)=>({id:'event-'+revision,type,revision,actor:'owner',at:now,payload});
test('unscoped and other-business records are hidden and newer foreign qualifications fail closed',()=>{
 const q=qualification({moduleId:'crm',providerRequirements:[]}),checks=normalChecks(q),other=event('module-qualification',99,{...q.payload,businessId:'business-b',build:'PRIVATE-B'}),legacy=event('module-layer-check',98,{moduleId:'crm',layerId:'data',actual:'NO SCOPE'}),shared=event('task',100,{title:'Scoped to the project'});
 const result=projectEvidenceVisibility([...checks,q,other,legacy,shared],businessId);assert.ok(result.hiddenBusinessEvents>=3);assert.equal(result.events.includes(shared),true);assert.doesNotMatch(JSON.stringify(result),/PRIVATE-B|NO SCOPE/);
 const state=moduleEvidenceState(result.events,'crm',now,businessId);assert.equal(state.qualification,null);assert.equal(state.readyForClientReview,false);
 const unconfirmed=projectEvidenceVisibility([event('module-layer-check',1,{businessId:'unconfirmed',actual:'pending'}),legacy],'');assert.equal(unconfirmed.events.length,1);assert.equal(unconfirmed.hiddenBusinessEvents,1);
});
test('the project panel warns when evidence is hidden without displaying its contents',()=>{
 const html=render({id:'crm',project:{target:{businessId:'business-a'},events:[],hiddenBusinessEvents:2,permissions:{work:true},historyLimited:false,revision:2},mutate:async()=>true});assert.match(html,/outside the current business scope/);assert.doesNotMatch(html,/PRIVATE-B/);
});

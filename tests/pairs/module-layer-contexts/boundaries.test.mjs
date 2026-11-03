import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeModuleLayerCheck,moduleLayerEvidenceState} from '../../../lib/module-layer-evidence.ts';
import {sample,event,now} from '../module-layer-evidence/helpers.mjs';import {render} from '../module-layer-ui/helpers.mjs';

test('new scoped provider observations require a valid nonsecret integration identifier and receipt',()=>{
 assert.throws(()=>normalizeModuleLayerCheck(sample({checkId:'',kind:'manual-review'}),now),/Check identifier/);
 assert.throws(()=>normalizeModuleLayerCheck(sample({checkId:'spaces not allowed'}),now),/Check identifier/);
 assert.throws(()=>normalizeModuleLayerCheck(sample({checkId:'x'.repeat(101)}),now),/Check identifier/);
 assert.throws(()=>normalizeModuleLayerCheck(sample({checkId:'delivery',kind:'provider',providerReference:'receipt'}),now),/integration identifier/);
 assert.throws(()=>normalizeModuleLayerCheck(sample({checkId:'delivery',kind:'provider',integrationId:'bad/value',providerReference:'receipt'}),now),/Integration identifier/);
 assert.throws(()=>normalizeModuleLayerCheck(sample({checkId:'delivery',kind:'provider',integrationId:'account'}),now),/Provider receipt/);
});
test('legacy provider observations remain readable without masquerading as an identified integration',()=>{
 const legacy=event(1,{kind:'provider',providerReference:'older-receipt'}),state=moduleLayerEvidenceState([legacy],'crm','business-a',now),item=state.layers.find(l=>l.id==='data').observations[0];
 assert.equal(item.integrationId,'');assert.equal(item.legacyScope,true);assert.equal(item.record.payload.providerReference,'older-receipt');
});
test('business and plan changes stay separate, and a different-business observation is not displayed in the panel',()=>{
 const previous=event(1,{checkId:'privacy',actual:'PRIVATE-OLD-BUSINESS'});previous.payload.businessId='business-b';
 const current=event(2,{checkId:'privacy'}),oldPlan=event(3,{checkId:'privacy'});oldPlan.payload.scopeVersion='old';
 const state=moduleLayerEvidenceState([previous,current,oldPlan],'crm','business-a',now),items=state.layers.find(l=>l.id==='data').observations;
 assert.equal(items.length,3);assert.equal(items.filter(x=>x.state==='stale-plan').length,2);assert.equal(items.find(x=>x.businessMismatch).record.revision,1);
 const html=render({id:'crm',project:{target:{businessId:'business-a'},events:[previous,current,oldPlan],permissions:{work:false},historyLimited:false,revision:3}});assert.match(html,/different or unconfirmed business scope/);assert.doesNotMatch(html,/PRIVATE-OLD-BUSINESS/);
});
test('build, configuration and system changes do not replace previous failures or verify the running build',()=>{
 const items=moduleLayerEvidenceState([event(1,{checkId:'read',result:'failed',exceptions:'Not running.'}),event(2,{checkId:'read',build:'new-build'}),event(3,{checkId:'read',system:'another-host'})],'crm','business-a',now).layers.find(l=>l.id==='data').observations;
 assert.equal(items.length,3);assert.equal(items.find(x=>x.record.revision===1).result,'failed');assert.match(moduleLayerEvidenceState([],'crm','business-a',now).boundary,/does not certify.*match a running build automatically/);
});

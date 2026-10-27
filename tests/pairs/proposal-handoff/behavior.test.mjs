import test from 'node:test';import assert from 'node:assert/strict';import {loadProposalOpportunities,opportunitiesForProposal} from '../../../lib/proposal-opportunities.ts';
test('the proposal screen loads current workspace opportunities and filters to the selected business',async()=>{
 let called='';const rows=[{id:'one',businessId:'a',businessName:'A',title:'Opportunity',priorityScore:8,evidenceCoveragePercent:50,action:{id:'action',actionType:'review',status:'planned'}},{id:'two',businessId:'b',businessName:'B',title:'Other',priorityScore:4,evidenceCoveragePercent:30,action:{id:'action2',actionType:'review',status:'planned'}}];
 const result=await loadProposalOpportunities(async(url,init)=>{called=url;assert.equal(init.cache,'no-store');return Response.json({marketplace:rows});});assert.equal(called,'/api/agency');assert.deepEqual(opportunitiesForProposal(result,'a').map(x=>x.id),['one']);
});

import {proposalBusinessFromLocation} from '../../../lib/proposal-opportunities.ts';
test('a project link can explicitly select its business in the proposal screen',()=>{assert.equal(proposalBusinessFromLocation('?view=crm&businessId=biz-1'),'biz-1');});

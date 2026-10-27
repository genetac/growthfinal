import test from 'node:test';import assert from 'node:assert/strict';import {loadProposalOpportunities,opportunitiesForProposal} from '../../../lib/proposal-opportunities.ts';
test('unavailable or malformed marketplaces cannot fabricate proposal opportunities',async()=>{
 await assert.rejects(()=>loadProposalOpportunities(async()=>Response.json({error:'Denied'},{status:403})),/Denied/);await assert.rejects(()=>loadProposalOpportunities(async()=>Response.json({marketplace:'bad'})),/could not be loaded/);
 const result=await loadProposalOpportunities(async()=>Response.json({marketplace:[null,{}, {id:'x',businessId:'a',businessName:'A',title:'No action',priorityScore:1,evidenceCoveragePercent:0,action:null}]}));assert.equal(result.length,1);assert.deepEqual(opportunitiesForProposal(result,'a'),[]);assert.deepEqual(opportunitiesForProposal(result,'other'),[]);
});

import {proposalBusinessFromLocation} from '../../../lib/proposal-opportunities.ts';
test('ordinary CRM navigation never inherits an earlier dossier business',()=>{assert.equal(proposalBusinessFromLocation('?view=crm'),'');assert.equal(proposalBusinessFromLocation('?view=analysis&businessId=other'),'');});

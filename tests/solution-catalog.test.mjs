import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {solutions,solutionProviders,referenceSolutionMap,industryStarters,suggestedIndustry,compileSolutionScope,normalizeSolutionSelection} from '../lib/solution-catalog.ts';
import {validatePresentationSelection} from '../lib/client-presentation.ts';
import {solutionDeliveryPhases} from '../lib/solution-plan.ts';
import {dossierWorkspaceFixture} from './helpers/dossier-workspace-fixture.mjs';

test('every reference feature is covered by a real catalog entry with a defined acceptance gate',()=>{
 assert.equal(referenceSolutionMap.length,20);assert.ok(solutions.length>=60);assert.equal(new Set(solutions.map(row=>row.id)).size,solutions.length);
 for(const [label,ids] of referenceSolutionMap)for(const id of ids)assert.ok(solutions.some(row=>row.id===id),label);
 for(const row of solutions){assert.ok(row.acceptance&&row.outcome&&row.needs.length);for(const path of row.sourcePaths)assert.ok(existsSync(path),path);for(const provider of row.providers)assert.ok(solutionProviders.some(p=>p.id===provider));compileSolutionScope([row.id]);}
 for(const industry of industryStarters)for(const id of industry.ids)assert.ok(solutions.some(row=>row.id===id));
});
test('solution choices stay proposals, expand prerequisites, and preserve actual runtime limitations',()=>{
 const ids=['sms-marketing','door-access'],choices={'sms-marketing':'sender'},copy=JSON.stringify({ids,choices});
 const scope=compileSolutionScope(ids,'php',choices);assert.ok(scope.some(row=>row.id==='memberships'&&row.dependency));assert.ok(scope.some(row=>row.id==='consent'&&row.dependency));assert.ok(scope.every(row=>!row.readiness.includes('Live')&&!row.readiness.includes('Connected')));assert.ok(scope.every(row=>row.quote.includes('separate')));assert.equal(JSON.stringify({ids,choices}),copy);
 const client=validatePresentationSelection({runtime:'node',modules:['seo'],solutionIds:ids,providerChoices:choices});assert.ok(client.solutionIds.includes('door-access'));assert.equal(client.providerChoices['sms-marketing'],'sender');assert.ok(!client.modules.includes('payments'),'generic membership selection cannot silently enable restaurant checkout');
});
test('unknown, oversized and mismatched solution/provider inputs are rejected',()=>{
 assert.throws(()=>normalizeSolutionSelection(['unknown']),/known solution/);assert.throws(()=>normalizeSolutionSelection(Array(25).fill('crm')),/24/);assert.throws(()=>normalizeSolutionSelection(['email-marketing'],{'email-marketing':'stripe'}),/does not match/);assert.throws(()=>normalizeSolutionSelection([],{crm:'hubspot'}),/does not match/);
 assert.deepEqual(normalizeSolutionSelection(['crm','crm'],{crm:'hubspot'}),{solutionIds:['crm'],providerChoices:{crm:'hubspot'}});
});
test('industry starter ideas and selected solution acceptance flow into the proposed timeline',()=>{
 assert.equal(suggestedIndustry('Dental clinic services'),'health');assert.equal(suggestedIndustry('Gym and personal training'),'fitness');assert.equal(suggestedIndustry('Unknown'),'general');
 const base=[0,1,2,3].map(i=>({days:String(i),title:'Phase',tasks:['Existing approved task'],gate:'Owner review',deliverable:'Evidence'})),scope=compileSolutionScope(['voice-receptionist']),phases=solutionDeliveryPhases(base,scope);
 assert.ok(phases[0].tasks.some(row=>row.includes('AI voice receptionist')));assert.ok(phases[2].tasks.some(row=>row.includes('call transfer')));assert.equal(base[0].tasks.length,1);assert.ok(!JSON.stringify(phases).includes('payroll'));
});

const fixture=await dossierWorkspaceFixture(),workspaceId=fixture.shim.sqlite.prepare('SELECT workspace_id FROM businesses WHERE id=?').get(fixture.data.businessId).workspace_id;
process.env.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY=Buffer.alloc(32,17).toString('base64url');
const settings=await import('../lib/integration-settings.ts'),{verifySenderConnection}=await import('../lib/sender-connection.ts');
test('Sender credentials are encrypted, workspace-specific and cannot fall back to a global marketing account',async()=>{
 process.env.SENDER_API_TOKEN='global-token-must-not-be-used';
 await assert.rejects(()=>verifySenderConnection(workspaceId),/Save a Sender API token/);
 await assert.rejects(()=>settings.saveIntegrationSettings(workspaceId,'sender',{},'test'),/Enter Sender/);
 await settings.saveIntegrationSettings(workspaceId,'sender',{SENDER_API_TOKEN:'synthetic-sender-token'},'test');
 const row=fixture.shim.sqlite.prepare("SELECT secret_encrypted FROM workspace_integration_credentials WHERE workspace_id=? AND provider_id='sender'").get(workspaceId);assert.ok(!row.secret_encrypted.includes('synthetic-sender-token'));
 const summary=await settings.integrationSettingSummaries(workspaceId);assert.ok(!JSON.stringify(summary).includes('synthetic-sender-token'));
 await assert.rejects(()=>verifySenderConnection('foreign-workspace'),/Save a Sender API token/);
});
test('Sender verification is one fixed, bounded, read-only request and never imports account data',async()=>{
 let calls=0;const result=await verifySenderConnection(workspaceId,async(url,init)=>{calls++;assert.equal(url,'https://api.sender.net/v2/groups?page=1&limit=1');assert.equal(init.method,'GET');assert.equal(init.redirect,'manual');assert.equal(init.headers.Authorization,'Bearer synthetic-sender-token');assert.equal(init.body,undefined);return Response.json({data:[{title:'Private test group',account_id:'private-test-account'}]});});
 assert.equal(calls,1);assert.equal(result.scope,'groups-read-only');assert.ok(!JSON.stringify(result).includes('Private test group'));assert.ok(!JSON.stringify(result).includes('synthetic-sender-token'));
 for(const response of [new Response('token-leak',{status:401}),new Response('token-leak',{status:302,headers:{Location:'https://evil.example'}}),Response.json({unexpected:true}),new Response('x'.repeat(32001))])await assert.rejects(()=>verifySenderConnection(workspaceId,async()=>response),error=>!error.message.includes('token-leak'));
 await assert.rejects(()=>verifySenderConnection(workspaceId,async()=>{throw Error('sensitive stack and token');}),error=>!error.message.includes('sensitive'));
 await settings.disconnectIntegrationSettings(workspaceId,'sender','test');await assert.rejects(()=>verifySenderConnection(workspaceId),/Save a Sender API token/);delete process.env.SENDER_API_TOKEN;
});
test('Sender account verification requires an unrestricted administrator',async()=>{
 const {POST}=await import('../app/api/connections/sender/route.ts'),db=fixture.shim.sqlite,now=new Date().toISOString(),owner=process.env.GROWTH_OS_LOCAL_OWNER_EMAIL;
 db.prepare("INSERT INTO workspace_members(id,workspace_id,email,role,status,business_scope_json,created_at,updated_at) VALUES(?,?,?,'viewer','active','[]',?,?)").run('sender-viewer',workspaceId,'sender-viewer@example.com',now,now);
 try{process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='sender-viewer@example.com';const request=()=>new Request('http://localhost/api/connections/sender',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.ok((await POST(request())).status>=400);db.prepare("UPDATE workspace_members SET role='admin',business_scope_json=? WHERE id='sender-viewer'").run(JSON.stringify([fixture.data.businessId]));assert.match((await(await POST(request())).json()).error,/unrestricted|workspace-wide/);const route=await import('../app/api/integration-settings/route.ts');assert.match((await(await route.PUT(new Request('http://localhost/api/integration-settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({providerId:'sender',values:{SENDER_API_TOKEN:'must-not-save'}})}))).json()).error,/unrestricted|workspace-wide/);}finally{process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner;}
});

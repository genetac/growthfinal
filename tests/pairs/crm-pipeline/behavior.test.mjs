import test from 'node:test';
import assert from 'node:assert/strict';
import {compileSolutionScope} from '../../../lib/solution-catalog.ts';
import {validatePresentationSelection} from '../../../lib/client-presentation.ts';
import {build} from '../../helpers/standalone-crm.mjs';
import {fixture,handlers,request,now} from './helpers.mjs';

test('selecting CRM provides a standalone Node pipeline and links it to generated access-request export',async()=>{
 const {generated,engine,contacts,add,CrmPipeline,PipelineError}=await fixture();
 assert.deepEqual(compileSolutionScope(['crm'])[0].modules,['crm']);
 assert.equal(compileSolutionScope(['crm'])[0].delivery,'integration-project');
 const selection=validatePresentationSelection({runtime:'node',modules:[],solutionIds:['crm']});
 assert.ok(selection.modules.includes('crm'));assert.ok(!selection.modules.includes('loyalty'));assert.ok(!selection.modules.includes('accounts'));
 for(const id of ['loyalty','pickup','menu','push','accounts'])assert.ok(!generated.manifest.enabledModules.includes(id),id);
 assert.ok(generated.output.has('public/crm-pipeline.html'));
 assert.match(generated.text('public/customer-directory.html'),/href="\/crm-pipeline.html"/);
 assert.match(generated.text('src/lib/engagement-operations.ts'),/crmPipeline: new CrmPipeline\(engine\).exportContact\(survivor\)/);
 const api=handlers(generated.text('src/app/api/admin/crm/pipeline/route.ts'),engine,CrmPipeline,PipelineError);
 const id=add('Rūta','ruta@example.test');
 const input={action:'create',contactId:id,title:'Website project',valueMinor:125000,currency:'EUR',requestKey:'request-1234'};
 const created=await api.POST(request(input));assert.equal(created.status,200);const opportunity=await created.json();assert.equal(opportunity.created,true);
 const retry=await api.POST(request(input));assert.deepEqual(await retry.json(),{id:opportunity.id,created:false});
 const list=await (await api.GET()).json();assert.equal(list.opportunities.length,1);assert.equal(list.opportunities[0].contactName,'Rūta');assert.equal(list.opportunities[0].stage,'new');
 const moved=await api.POST(request({action:'move',id:opportunity.id,stage:'proposal',revision:1}));assert.deepEqual(await moved.json(),{id:opportunity.id,revision:2,changed:true});
 const exportData=new CrmPipeline(engine).exportContact(id);assert.equal(exportData.opportunities[0].title,'Website project');assert.deepEqual(exportData.events.map(e=>e.stage),['new','proposal']);
 assert.equal(contacts.canContact(id,'marketing_email'),false);assert.equal(contacts.canContact(id,'loyalty'),false);
 assert.equal(engine.db.prepare('SELECT count(*) AS n FROM eng_accounts').get().n,0);
});

test('contact merges retain opportunities for the survivor and erase removes customer details',async()=>{
 const {db,contacts,pipeline,add}=await fixture(),a=add('Ana','ana@example.test'),b=add('Benas','b@example.test');
 const {id}=pipeline.create({contactId:b,title:'Sensitive project',valueMinor:100,currency:'EUR',requestKey:'merge-test-1'},'staff',now);
 assert.equal(contacts.merge(a,b,{by:'owner',now}).ok,true);
 assert.equal(pipeline.list()[0].contactId,a);assert.equal(pipeline.exportContact(a).opportunities[0].id,id);
 contacts.erase(a,{actor:'owner',now:'2026-11-03T00:00:00.000Z'});
 assert.deepEqual(pipeline.list(),[]);assert.deepEqual(pipeline.exportContact(a).opportunities,[]);
 const row=db.prepare('SELECT contact_id,title,request_key,request_hash FROM crm_opportunities WHERE id=?').get(id);
 assert.equal(row.contact_id,null);assert.equal(row.title,'[erased]');assert.notEqual(row.request_key,'merge-test-1');assert.equal(row.request_hash.length,64);
 assert.throws(()=>pipeline.create({contactId:a,title:'Sensitive project',valueMinor:100,currency:'EUR',requestKey:'merge-test-1'},'staff',now),/Customer not found/);
});

test('PHP does not claim the Node-only pipeline',()=>{
 const php=build('php',['crm']);assert.ok(php.output.has('public_html/customer-directory.html'));assert.ok(!php.output.has('public_html/crm-pipeline.html'));
 assert.throws(()=>build('node',['crm'],['src/lib/engagement-operations.ts']),/access-request export/);
});


test('the pipeline page handles currency decimal places without rounding customer amounts',async()=>{
 const {generated}=await fixture();const html=generated.text('public/crm-pipeline.html');
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];assert.doesNotThrow(()=>new Function(script));
 const start=script.indexOf('function digits('),end=script.indexOf('async function load()',start);
 const minor=new Function(script.slice(start,end)+';return minor;')();
 assert.equal(minor('12.34','EUR'),1234);assert.equal(minor('12','JPY'),12);assert.equal(minor('12.345','KWD'),12345);
 assert.throws(()=>minor('12.3','JPY'),/decimal places/);assert.throws(()=>minor('0.001','EUR'),/decimal places/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {SqliteEngagement} from '../../../engagement/adapters/sqlite/store.ts';
import {fixture,handlers,request,now} from './helpers.mjs';

test('staff permission, enabled module, tenant boundaries and stale revisions are enforced',async()=>{
 const {generated,db,engine,add,CrmPipeline,PipelineError,pipeline}=await fixture();
 const source=generated.text('src/app/api/admin/crm/pipeline/route.ts');
 assert.equal((await handlers(source,engine,CrmPipeline,PipelineError,{authorized:false}).GET()).status,401);
 assert.equal((await handlers(source,engine,CrmPipeline,PipelineError,{enabled:false}).GET()).status,404);
 const contactId=add('A','a@example.test');const api=handlers(source,engine,CrmPipeline,PipelineError);
 const input={action:'create',contactId,title:'Design',valueMinor:1200,currency:'EUR',requestKey:'key-123456'};
 const a=await (await api.POST(request(input))).json();
 assert.equal((await api.POST(request({...input,title:'Different'}))).status,409);
 assert.equal((await api.POST(request({action:'move',id:a.id,stage:'qualified',revision:1}))).status,200);
 assert.equal((await api.POST(request({action:'move',id:a.id,stage:'won',revision:1}))).status,409);
 const otherEngine=new SqliteEngagement(db,'business-b'),other=new CrmPipeline(otherEngine);
 assert.deepEqual(other.list(),[]);assert.deepEqual(other.exportContact(contactId).opportunities,[]);
 assert.throws(()=>other.move(a.id,'won',2,'staff',now),/not found/);
 assert.throws(()=>other.create({...input,requestKey:'other-12345'},'staff',now),/Customer not found/);
 assert.equal(pipeline.list()[0].stage,'qualified');
});

test('invalid requests and tampering are refused without an extra opportunity or event',async()=>{
 const {generated,db,engine,add,CrmPipeline,PipelineError}=await fixture();const id=add('A','a@example.test');
 const api=handlers(generated.text('src/app/api/admin/crm/pipeline/route.ts'),engine,CrmPipeline,PipelineError);
 const valid={action:'create',contactId:id,title:'Work',valueMinor:1,currency:'EUR',requestKey:'key-123456'};
 for(const patch of [{valueMinor:-1},{valueMinor:0.5},{currency:'EU1'},{currency:'eur'},{title:'x\u0000y'},{requestKey:'short'},{unexpected:true}])assert.equal((await api.POST(request({...valid,...patch}))).status,400,JSON.stringify(patch));
 assert.equal((await api.POST(request({action:'unknown'}))).status,400);
 assert.equal(db.prepare('SELECT count(*) n FROM crm_opportunities').get().n,0);
 const result=await (await api.POST(request(valid))).json();
 assert.equal((await api.POST(request({action:'move',id:result.id,stage:'new',revision:1}))).status,200);
 assert.equal(db.prepare('SELECT count(*) n FROM crm_opportunity_events').get().n,1);
 assert.throws(()=>db.exec("UPDATE crm_opportunity_events SET actor='other'"),/append-only/);
 assert.throws(()=>db.exec('DELETE FROM crm_opportunity_events'),/append-only/);
});


test('an intentionally conflicting request key cannot prevent contact erasure',async()=>{
 const {contacts,pipeline,add}=await fixture(),target=add('Target','target@example.test'),other=add('Other','other@example.test');
 const saved=pipeline.create({contactId:target,title:'Private',valueMinor:0,currency:'EUR',requestKey:'initial-12345'},'staff',now);
 pipeline.create({contactId:other,title:'Other',valueMinor:0,currency:'EUR',requestKey:'erased-'+saved.id},'staff',now);
 assert.doesNotThrow(()=>contacts.erase(target,{now,actor:'owner'}));
 assert.deepEqual(pipeline.list().map(o=>o.title),['Other']);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,now,definition,answers} from './helpers.mjs';

test('an independent form records one durable inbox item and a retry returns the same receipt',t=>{
 const {store}=fixture(t);
 assert.deepEqual(store.saveForm('request',definition,0,'staff',now),{id:'request',revision:1});
 const first=store.submit('request','request-token-001',answers,now);
 assert.equal(first.created,true);
 assert.deepEqual(store.submit('request','request-token-001',{notice:true,service:'Repair',email:'ada@example.test',name:'Ada'},now),{id:first.id,created:false});
 const item=store.list()[0];assert.equal(item.id,first.id);assert.deepEqual(item.answers,answers);assert.equal(item.notice,definition.notice);assert.equal(item.formRevision,1);
 assert.deepEqual(store.move(first.id,'in_progress',1,'staff',now),{revision:2,changed:true});
 assert.deepEqual(store.move(first.id,'in_progress',2,'staff',now),{revision:2,changed:false});
 assert.equal(store.getSubmission(first.id).state,'in_progress');
});
test('an existing submission preserves its form and notice when staff revise or unpublish the form',t=>{
 const {store}=fixture(t);store.saveForm('request',definition,0,'staff',now);
 const {id}=store.submit('request','request-token-001',answers,now);
 store.saveForm('request',{...definition,title:'Changed',notice:'Updated notice.',published:false},1,'staff',now);
 assert.equal(store.getForm('request'),null);assert.equal(store.getForm('request',true).revision,2);
 assert.equal(store.getSubmission(id).form.title,definition.title);assert.equal(store.getSubmission(id).notice,definition.notice);
 assert.equal(store.submit('request','request-token-001',answers,now).id,id);
 assert.throws(()=>store.submit('request','request-token-002',answers,now),{code:'form_unavailable'});
});
test('erasure removes answers and prevents a retry from recreating the erased item',t=>{
 const {db,store}=fixture(t);store.saveForm('request',definition,0,'staff',now);
 const {id}=store.submit('request','request-token-001',answers,now);
 assert.deepEqual(store.erase(id,'owner',now),{erased:true});assert.deepEqual(store.erase(id,'owner',now),{erased:false});
 assert.equal(store.getSubmission(id),null);assert.deepEqual(store.list(),[]);
 const row=db.prepare('SELECT answers_json,request_hash,state FROM intake_submissions WHERE id=?').get(id);
 assert.deepEqual([row.answers_json,row.request_hash,row.state],[null,null,'erased']);
 assert.throws(()=>store.submit('request','request-token-001',answers,now),{code:'erased_request'});
});

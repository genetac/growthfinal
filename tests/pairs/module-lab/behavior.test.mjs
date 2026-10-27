import test from 'node:test';import assert from 'node:assert/strict';
import {checkMessageDraft,previewMigration} from '../../../lib/module-lab.ts';
test('a complete permitted message draft passes local checks without sending',()=>{
 const draft={channel:'sms',recipient:'+37060000000',message:'Sample reminder',eventId:'sample:1',permissionRecorded:true,suppressed:false,alreadyHandled:false};
 assert.deepEqual(checkMessageDraft(draft).map(c=>[c.id,c.ok]),[['recipient',true],['message',true],['event',true],['permission',true],['suppression',true],['duplicate',true]]);
 assert.equal(checkMessageDraft({...draft,channel:'email',recipient:'person@example.invalid'}).every(c=>c.ok),true);
});
test('migration preview maps exactly the agreed sample fields and does not move records',()=>{
 const raw=JSON.stringify([{source_id:'  c-1 ',name:' Example ',email:'a@example.invalid',privateNote:'discard'}]);
 const result=previewMigration(raw);assert.equal(result.ok,true);assert.equal(result.count,1);assert.deepEqual(result.mapped,[{external_id:'c-1',display_name:'Example',email:'a@example.invalid'}]);assert.deepEqual(result.rows,[{row:1,issues:[]}]);
});

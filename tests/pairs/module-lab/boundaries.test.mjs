import test from 'node:test';import assert from 'node:assert/strict';
import {checkMessageDraft,previewMigration} from '../../../lib/module-lab.ts';
test('messaging rejects missing permission, opt-out, duplicate and invalid fields independently',()=>{
 const bad=checkMessageDraft({channel:'sms',recipient:'60000000',message:' ',eventId:'bad key',permissionRecorded:false,suppressed:true,alreadyHandled:true});
 assert.equal(bad.length,6);assert.ok(bad.every(c=>!c.ok));
 assert.equal(checkMessageDraft({channel:'unknown',recipient:'a@example.invalid',message:'x',eventId:'id',permissionRecorded:true,suppressed:false,alreadyHandled:false})[0].ok,false);
});
test('migration rejects malformed, oversized, duplicate and invalid rows without partial output',()=>{
 assert.equal(previewMigration('{}').error,'format');assert.equal(previewMigration('[]').error,'empty');assert.equal(previewMigration('x'.repeat(30001)).error,'size');
 assert.equal(previewMigration(JSON.stringify(Array(51).fill({}))).error,'size');
 const result=previewMigration(JSON.stringify([{source_id:'a',name:'One',email:''},{source_id:'a',name:'Two',email:22},null]));
 assert.equal(result.ok,false);assert.deepEqual(result.mapped,[]);assert.deepEqual(result.rows[1].issues,['duplicate','email']);assert.deepEqual(result.rows[2].issues,['record']);
});
test('local checks do not call network or create provider acceptance',()=>{
 const original=globalThis.fetch;globalThis.fetch=()=>{throw Error('unexpected network')};try{assert.equal(checkMessageDraft({channel:'email',recipient:'a@example.invalid',message:'x',eventId:'id',permissionRecorded:true,suppressed:false,alreadyHandled:false}).every(c=>c.ok),true);assert.equal(previewMigration('[{"source_id":"1","name":"Example"}]').ok,true);}finally{globalThis.fetch=original;}
});

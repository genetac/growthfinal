import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,now} from '../standalone-intake-store/helpers.mjs';
test('an optional field named constructor uses only submitted properties',t=>{
 const {store}=fixture(t),form={title:'Question',notice:'Notice',published:true,fields:[{key:'constructor',label:'Optional answer',kind:'text',required:false}]};
 store.saveForm('question',form,0,'staff',now);
 const first=store.submit('question','request-token-001',{},now);
 assert.deepEqual(store.getSubmission(first.id).answers,{});
 const second=store.submit('question','request-token-002',{constructor:'Submitted'},now);
 assert.equal(store.getSubmission(second.id).answers.constructor,'Submitted');
});

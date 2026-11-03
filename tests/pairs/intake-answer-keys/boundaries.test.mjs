import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,now} from '../standalone-intake-store/helpers.mjs';
test('prototype fields and unknown inherited answers do not enter the inbox',t=>{
 const {store}=fixture(t),form={title:'Question',notice:'Notice',published:true,fields:[{key:'name',label:'Name',kind:'text',required:true}]};
 store.saveForm('question',form,0,'staff',now);
 assert.throws(()=>store.submit('question','request-token-001',JSON.parse('{"name":"Ada","__proto__":"unexpected"}'),now),{code:'invalid_answers'});
 assert.throws(()=>store.submit('question','request-token-002',Object.create({name:'inherited'}),now),{code:'required_field'});
 assert.deepEqual(store.list(),[]);
});

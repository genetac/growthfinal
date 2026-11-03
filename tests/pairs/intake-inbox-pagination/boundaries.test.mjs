import test from 'node:test';
import assert from 'node:assert/strict';
import {SqliteIntake} from '../../../client-runtime-adapters/standalone/intake-node.ts';
import {fixture,now,definition,answers} from '../standalone-intake-store/helpers.mjs';
test('an erased cursor remains usable, but foreign and invalid cursors are refused',t=>{
 const {db,store}=fixture(t);store.saveForm('request',definition,0,'staff',now);
 for(let i=0;i<3;i++)store.submit('request','request-token-00'+i,answers,now);
 const first=store.list(null,1)[0];store.erase(first.id,'owner',now);assert.equal(store.list(first.id,2).length,2);
 assert.throws(()=>store.list('missing',2),{code:'invalid_request'});assert.throws(()=>store.list(null,201),{code:'invalid_request'});
 const other=new SqliteIntake(db,'business-b');assert.throws(()=>other.list(first.id,2),{code:'invalid_request'});
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,now,definition,answers} from '../standalone-intake-store/helpers.mjs';
test('inbox pages retain every request even when several share a timestamp',t=>{
 const {store}=fixture(t);store.saveForm('request',definition,0,'staff',now);
 const ids=[];for(let i=0;i<5;i++)ids.push(store.submit('request','request-token-00'+i,answers,now).id);
 const first=store.list(null,2),second=store.list(first.at(-1).id,2),third=store.list(second.at(-1).id,2);
 assert.deepEqual(new Set([...first,...second,...third].map(x=>x.id)),new Set(ids));assert.equal(third.length,1);
});

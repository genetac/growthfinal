import test from 'node:test';
import assert from 'node:assert/strict';
import {SqliteIntake} from '../../../client-runtime-adapters/standalone/intake-node.ts';
import {fixture,now,definition} from '../standalone-intake-store/helpers.mjs';
test('forms can be listed by staff and a durable business limit resets in the next window',t=>{
 const {db,store}=fixture(t);store.saveForm('request',definition,0,'staff',now);
 assert.deepEqual(store.listForms(),[{id:'request',revision:1,title:definition.title,published:true}]);
 assert.equal(store.consumePublicLimit(now,2).limited,false);assert.equal(store.consumePublicLimit(now,2).limited,false);
 const reopened=new SqliteIntake(db,'business-a');assert.equal(reopened.consumePublicLimit(now,2).limited,true);
 assert.equal(reopened.consumePublicLimit('2026-11-03T10:01:00.000Z',2).limited,false);
});

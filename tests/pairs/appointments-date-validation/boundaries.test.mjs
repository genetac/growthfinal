import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,configure,now,chair} from '../standalone-appointments-store/helpers.mjs';
import {isDate} from '../../../client-runtime-adapters/kernel/node/kernel.ts';

test('impossible dates are a validation error, never a crash',t=>{
 const {store}=fixture(t);configure(store);
 for(const d of ['2026-13-01','2026-00-10','2026-02-30','2027-02-29','2026-11-31','9999-99-99']){
  assert.equal(isDate(d),false,d);
  assert.throws(()=>store.slots('cut',d,1,now),{code:'invalid_request'},d);
  assert.throws(()=>store.saveResource('chair-1',{...chair,closedDates:[d]},1,'owner',now),{code:'invalid_resource'},d);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,configure,now,monday} from '../standalone-appointments-store/helpers.mjs';
import {isDate} from '../../../client-runtime-adapters/kernel/node/kernel.ts';

test('real calendar dates, including leap days, are accepted for slots and closures',t=>{
 const {store}=fixture(t);configure(store);
 assert.equal(store.slots('cut',monday,1,now).length,11);
 store.saveResource('chair-1',{name:'Chair 1',active:true,weekly:{mon:[['09:00','12:00']]},closedDates:['2028-02-29']},1,'owner',now);
 assert.deepEqual(store.getResource('chair-1').closedDates,['2028-02-29']);
 assert.ok(isDate('2028-02-29')&&isDate('2026-12-31'));
});

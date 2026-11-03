import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,now,settings,chair,cut} from '../standalone-appointments-store/helpers.mjs';

test('a large public slot request is bounded to whole days and stays fast',t=>{
 const {store}=fixture(t),all=Object.fromEntries(['mon','tue','wed','thu','fri','sat','sun'].map(d=>[d,[['00:00','23:55']]]));
 store.saveSettings({...settings,slotStepMin:5,minNoticeMin:0},0,'owner',now);
 const ids=Array.from({length:20},(_,i)=>'room-'+i);for(const id of ids)store.saveResource(id,{...chair,weekly:all,closedDates:[]},0,'owner',now);
 store.saveService('cut',{...cut,durationMin:5,resourceIds:ids},0,'owner',now);
 const started=performance.now(),free=store.slots('cut','2026-11-04',14,now);
 assert.equal(free.length,20*287,'stops after the first whole day that reaches the limit');
 assert.ok(free.every(s=>s.local.date==='2026-11-04'));assert.ok(performance.now()-started<1500,'bounded work');
 assert.equal(store.slots('cut','2026-11-04',3,now,'room-3').length,3*287,'a single resource still returns every day');
 for(const bad of [[15],[1,undefined,0],[1,undefined,20_001]])assert.throws(()=>store.slots('cut','2026-11-04',bad[0],now,bad[1],bad[2]),{code:'invalid_request'});
});

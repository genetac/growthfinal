import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,configure,now,monday,customer,token} from '../standalone-appointments-store/helpers.mjs';

test('slots across several days and resources come back complete and ordered, with booked time removed from one resource only',t=>{
 const {store}=fixture(t);
 store.saveSettings({timeZone:'Europe/Vilnius',slotStepMin:30,minNoticeMin:0,horizonDays:60,notice:'Used only for your appointment.',published:true},0,'owner',now);
 for(const id of ['chair-1','chair-2'])store.saveResource(id,{name:id,active:true,weekly:{mon:[['09:00','12:00']],tue:[['09:00','12:00']]},closedDates:[]},0,'owner',now);
 store.saveService('cut',{title:'Haircut',durationMin:30,bufferBeforeMin:0,bufferAfterMin:0,resourceIds:['chair-1','chair-2'],published:true},0,'owner',now);
 const before=store.slots('cut',monday,2,now);
 assert.equal(before.length,2*2*6,'two days, two resources, six half hours');
 assert.deepEqual(before.map(s=>s.start),[...before.map(s=>s.start)].sort(),'ordered by start');
 store.book({serviceId:'cut',resourceId:'chair-1',start:before[0].start,requestKey:token(),customer},now);
 const after=store.slots('cut',monday,2,now);
 assert.equal(after.length,before.length-1);assert.ok(after.some(s=>s.start===before[0].start&&s.resourceId==='chair-2'),'the other chair keeps the time');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP classes refuse bad settings, types, schedules, bookings and capacity changes as Node does',async()=>{
 const type={title:'Yoga',durationMin:60,capacity:1,membersOnly:false,notice:'n'};
 const steps=[
  {public:true,body:{action:'book',sessionId:'x',name:'A',email:'a@example.test',key:'class-bad-0000000001'}},
  {as:'owner',body:{action:'save-settings',zone:'Mars/Base',published:true}},
  {as:'owner',body:{action:'save-settings',zone:'Europe/Vilnius',published:'yes'}},
  {as:'owner',body:{action:'save-settings',zone:'Europe/Vilnius',published:false}},
  {as:'owner',body:{action:'save-type',id:'y',type:{...type,durationMin:1},revision:0}},
  {as:'owner',body:{action:'save-type',id:'y',type:{...type,notice:''},revision:0}},
  {as:'owner',body:{action:'save-type',id:'y',type:{...type,membersOnly:'no'},revision:0}},
  {as:'owner',body:{action:'save-type',id:'y',type,revision:0}},
  {as:'owner',body:{action:'schedule',typeId:'y',weekdays:['funday'],time:'07:30',from:'2026-11-04',to:'2026-11-05'}},
  {as:'owner',body:{action:'schedule',typeId:'y',weekdays:['wed'],time:'7:30',from:'2026-11-04',to:'2026-11-05'}},
  {as:'owner',body:{action:'schedule',typeId:'y',weekdays:['wed'],time:'07:30',from:'2026-11-05',to:'2026-11-04'}},
  {as:'owner',body:{action:'schedule',typeId:'y',weekdays:['wed'],time:'07:30',from:'2026-01-01',to:'2027-06-01'}},
  {as:'owner',body:{action:'schedule',typeId:'missing',weekdays:['wed'],time:'07:30',from:'2026-11-04',to:'2026-11-05'}},
  {as:'owner',body:{action:'schedule',typeId:'y',weekdays:['wed','tue'],time:'07:30',from:'2026-11-03',to:'2026-11-04',capacity:0}},
  {as:'owner',body:{action:'schedule',typeId:'y',weekdays:['wed','tue'],time:'07:30',from:'2026-11-03',to:'2026-11-04'}},
  {as:'staff',query:{query:'timetable',from:'2026-11-03',days:'2'}},
  {public:true,body:{action:'book',sessionId:'$15.sessions.1.id',name:'A',email:'a@example.test',key:'class-bad-0000000002'}},
  {as:'owner',body:{action:'save-settings',zone:'Europe/Vilnius',published:true}},
  {public:true,body:{action:'book',sessionId:'$15.sessions.0.id',name:'A',email:'a@example.test',key:'class-bad-0000000003'}},
  {public:true,body:{action:'book',sessionId:'$15.sessions.1.id',name:'A',email:'nope',key:'class-bad-0000000004'}},
  {public:true,body:{action:'book',sessionId:'$15.sessions.1.id',name:'A',email:'a@example.test',key:'short'}},
  {public:true,body:{action:'book',sessionId:'$15.sessions.1.id',name:'A',email:'a@example.test',key:'class-bad-0000000005',phone:'1'}},
  {public:true,body:{action:'book',sessionId:'$15.sessions.1.id',name:'A',email:'a@example.test',key:'class-bad-0000000006'}},
  {as:'staff',body:{action:'set-capacity',sessionId:'$15.sessions.1.id',capacity:0,revision:1}},
  {as:'staff',body:{action:'set-capacity',sessionId:'$15.sessions.1.id',capacity:2,revision:9}},
  {as:'staff',body:{action:'mark',id:'$22.id',state:'late'}},
  {as:'staff',body:{action:'cancel-session',sessionId:'$15.sessions.1.id',revision:1}},
  {public:true,body:{action:'cancel',key:'class-bad-0000000099'}},
  {public:true,query:{query:'timetable',days:'abc'}},
  {as:'staff',query:{query:'roster',sessionId:'missing'}},
 ];
 const {node,php}=await parity('classes',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[404,400,400,200,400,400,400,200,400,400,400,400,404,400,200,200,404,200,404,400,400,400,200,409,409,400,403,404,400,404]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP staff planning builds a rota in local time across DST and midnight, refuses overlaps, approves time and exports approved hours',async()=>{
 const steps=[
  {as:'owner',body:{action:'set-zone',zone:'Europe/Vilnius'}},
  {as:'owner',body:{action:'save-person',id:'rita',person:{name:'Rita',role:'barista',active:true},revision:0}},
  {as:'owner',body:{action:'save-person',id:'tom',person:{name:'Tom',role:'cook',active:true},revision:0}},
  {as:'owner',body:{action:'add-shift',staffId:'rita',date:'2026-10-24',start:'09:00',end:'17:30',role:'bar'}},
  {as:'owner',body:{action:'add-shift',staffId:'rita',date:'2026-10-24',start:'22:00',end:'06:00',location:'Night bar'}},
  {as:'owner',body:{action:'add-shift',staffId:'rita',date:'2026-10-24',start:'17:00',end:'20:00'}},
  {as:'owner',body:{action:'add-shift',staffId:'tom',date:'2026-10-24',start:'08:00',end:'16:00'}},
  {as:'staff',query:{query:'rota',from:'2026-10-24',days:'3'}},
  {as:'owner',body:{action:'publish',from:'2026-10-24',to:'2026-10-24'}},
  {as:'staff',query:{query:'rota',from:'2026-10-24',days:'3'}},
  {as:'owner',query:{query:'rota',from:'2026-10-24',days:'3'}},
  {as:'owner',body:{action:'cancel-shift',id:'$6.id',revision:2}},
  {as:'owner',body:{action:'add-shift',staffId:'tom',date:'2026-10-24',start:'10:00',end:'12:00'}},
  {as:'staff',now:'2026-11-03T07:00:00.000Z',body:{action:'clock-in',staffId:'rita',requestKey:'clock-in-rita-0000001'}},
  {as:'staff',now:'2026-11-03T07:01:00.000Z',body:{action:'clock-in',staffId:'rita',requestKey:'clock-in-rita-0000001'}},
  {as:'staff',now:'2026-11-03T07:02:00.000Z',body:{action:'clock-in',staffId:'rita',requestKey:'clock-in-rita-0000002'}},
  {as:'staff',now:'2026-11-03T15:31:00.000Z',body:{action:'clock-out',staffId:'rita',breakMin:30,note:'Busy lunch'}},
  {as:'staff',body:{action:'add-time',staffId:'tom',date:'2026-11-02',start:'08:00',end:'16:15',breakMin:45,note:'Forgot to clock in'}},
  {as:'owner',query:{query:'timesheet',from:'2026-11-01',to:'2026-11-03'}},
  {as:'owner',body:{action:'decide',id:'$16.id',decision:'approved',revision:2}},
  {as:'owner',body:{action:'decide',id:'$17.id',decision:'approved',revision:1}},
  {as:'owner',body:{action:'decide',id:'$17.id',decision:'rejected',revision:2}},
  {as:'staff',now:'2026-11-03T16:00:00.000Z',body:{action:'clock-in',staffId:'tom',requestKey:'clock-in-tom-00000001'}},
  {as:'owner',query:{query:'approved-hours',from:'2026-11-01',to:'2026-11-03'}},
 ];
 const {node,php}=await parity('staff-planning',steps,["SELECT staff_id,start_ms,end_ms,state FROM staff_shifts ORDER BY start_ms","SELECT staff_id,start_ms,end_ms,break_min,state,decided_by FROM staff_time ORDER BY start_ms"]);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual([node[3].body.hours,node[4].body.hours],[8.5,9],'the night of the DST change is an hour longer');
 assert.equal(node[5].body.code,'taken','overlapping shifts are refused by the database');
 assert.equal(Object.keys(node[7].body.shifts).length,0,'staff see only published shifts');assert.equal(node[9].body.shifts.length,3);assert.equal(node[10].body.shifts.length,3);
 assert.equal(node[12].status,200,'a cancelled shift frees the time');assert.equal(node[14].body.replayed,true);assert.equal(node[15].body.code,'conflict');
 assert.equal(node[16].body.minutes,481,'07:00 to 15:31 less a 30-minute break');assert.equal(node[21].body.code,'invalid_state');
 assert.deepEqual(node[23].body,{approved:[{staffId:'tom',name:'Tom',minutes:450,entries:1,hours:7.5},{staffId:'rita',name:'Rita',minutes:481,entries:1,hours:8}],pending:1});
});

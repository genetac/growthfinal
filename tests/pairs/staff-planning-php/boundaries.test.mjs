import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP staff planning refuses bad zones, people, shifts, breaks, decisions and staff management as Node does',async()=>{
 const steps=[
  {as:'owner',body:{action:'add-shift',staffId:'rita',date:'2026-11-05',start:'09:00',end:'17:00'}},
  {as:'staff',body:{action:'set-zone',zone:'Europe/Vilnius'}},
  {as:'owner',body:{action:'set-zone',zone:'Mars/Base'}},
  {as:'owner',body:{action:'set-zone',zone:'Europe/Vilnius'}},
  {as:'owner',body:{action:'save-person',id:'rita',person:{name:'',role:'x',active:true},revision:0}},
  {as:'owner',body:{action:'save-person',id:'rita',person:{name:'Rita',role:'x',active:'yes'},revision:0}},
  {as:'owner',body:{action:'save-person',id:'Rita!',person:{name:'Rita',role:'x',active:true},revision:0}},
  {as:'owner',body:{action:'save-person',id:'rita',person:{name:'Rita',role:'x',active:true},revision:0}},
  {as:'owner',body:{action:'save-person',id:'rita',person:{name:'Rita',role:'x',active:true},revision:0}},
  {as:'owner',body:{action:'save-person',id:'gone',person:{name:'Gone',role:'x',active:false},revision:0}},
  {as:'owner',body:{action:'add-shift',staffId:'gone',date:'2026-11-05',start:'09:00',end:'17:00'}},
  {as:'owner',body:{action:'add-shift',staffId:'nobody',date:'2026-11-05',start:'09:00',end:'17:00'}},
  {as:'owner',body:{action:'add-shift',staffId:'rita',date:'5 Nov',start:'09:00',end:'17:00'}},
  {as:'owner',body:{action:'add-shift',staffId:'rita',date:'2026-11-05',start:'9am',end:'17:00'}},
  {as:'owner',body:{action:'add-shift',staffId:'rita',date:'2026-11-05',start:'09:00',end:'09:00'}}, // an end equal to the start is read as a 24-hour shift
  {as:'staff',body:{action:'add-shift',staffId:'rita',date:'2026-11-05',start:'09:00',end:'17:00'}},
  {as:'owner',body:{action:'publish',from:'2026-11-06',to:'2026-11-05'}},
  {as:'owner',body:{action:'cancel-shift',id:'missing',revision:1}},
  {as:'staff',body:{action:'clock-out',staffId:'rita',breakMin:0}},
  {as:'staff',body:{action:'clock-in',staffId:'rita',requestKey:'short'}},
  {as:'staff',now:'2026-11-03T08:00:00.000Z',body:{action:'clock-in',staffId:'rita',requestKey:'clock-in-rita-0000009'}},
  {as:'staff',now:'2026-11-03T08:20:00.000Z',body:{action:'clock-out',staffId:'rita',breakMin:20}},
  {as:'staff',now:'2026-11-03T08:20:00.000Z',body:{action:'clock-out',staffId:'rita',breakMin:601}},
  {as:'staff',body:{action:'add-time',staffId:'rita',date:'2026-11-02',start:'08:00',end:'09:00',breakMin:0,note:''}},
  {as:'staff',body:{action:'add-time',staffId:'rita',date:'2026-11-02',start:'08:00',end:'09:00',breakMin:60,note:'x'}},
  {as:'owner',body:{action:'decide',id:'missing',decision:'approved',revision:1}},
  {as:'owner',body:{action:'decide',id:'missing',decision:'maybe',revision:1}},
  {as:'staff',body:{action:'decide',id:'missing',decision:'approved',revision:1}},
  {as:'staff',query:{query:'rota',days:'0'}},
  {as:'staff',query:{query:'rota',days:'abc'}},
  {as:'staff',query:{query:'timesheet',from:'2026-11-05',to:'2026-11-01'}},
  {as:'staff',query:{query:'timesheet',state:'paid'}},
  {as:'staff',query:{query:'approved-hours',from:'2026-11-01',to:'2026-11-05'}},
 ];
 const {node,php}=await parity('staff-planning',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[404,403,400,200,400,400,400,200,409,200,409,404,400,400,200,403,400,404,409,400,200,400,400,400,400,404,400,403,400,400,400,400,403]);
});

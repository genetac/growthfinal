// Audit P1-9: optional integrations between packs follow the client's enabled modules, not a database view that a
// disabled module left behind. Checked in both runtimes through the parity harness's enabled-module list.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const members=`CREATE TABLE fake_members(tenant_id TEXT,email TEXT,membership_id TEXT,state TEXT,starts_on TEXT,ends_on TEXT,plan_title TEXT,visits_left INTEGER);
 INSERT INTO fake_members VALUES('local','ada@example.test','m1','active','2026-01-01','2026-12-31','Monthly',NULL),('local','bo@example.test','m2','active','2026-01-01','2026-10-31','Monthly',NULL);
 CREATE VIEW growth_member_entitlements_v1 AS SELECT * FROM fake_members;`;

test('check-in verifies members only while memberships is enabled; with it disabled a leftover view is ignored',async()=>{
 const steps=[{as:'staff',query:{query:'today'}},{exec:members},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'ada@example.test',member:true}},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'bo@example.test',member:true}}];
 const off=await parity('check-in',steps,[],{enabled:['check-in']}),on=await parity('check-in',steps,[],{enabled:['check-in','memberships']});
 assert.equal(firstDifference(off.node,off.php),null);assert.equal(firstDifference(on.node,on.php),null);
 assert.deepEqual(off.node.slice(2).map(r=>r.body.entitlement),['manual','manual'],'disabled: recorded as manual, nothing read from the view');
 assert.equal(on.node[2].body.entitlement,'valid');assert.equal(on.node[3].body.code,'not_entitled');
});

test('members-only class bookings and invoice import need their source module enabled',async()=>{
 const steps=[
  {as:'owner',body:{action:'save-settings',zone:'Europe/Vilnius',published:true}},
  {as:'owner',body:{action:'save-type',id:'p',type:{title:'Members',durationMin:45,capacity:5,membersOnly:true,notice:'n'},revision:0}},
  {as:'owner',body:{action:'schedule',typeId:'p',weekdays:['thu'],time:'18:00',from:'2026-11-05',to:'2026-11-05'}},
  {as:'staff',query:{query:'timetable',from:'2026-11-05',days:'1'}},{exec:members},
  {as:'staff',body:{action:'book',sessionId:'$3.sessions.0.id',name:'Ada',email:'ada@example.test',key:'integration-key-000001'}},
 ];
 const off=await parity('classes',steps,[],{enabled:['classes']}),on=await parity('classes',steps,[],{enabled:['classes','memberships']});
 assert.equal(firstDifference(off.node,off.php),null);assert.equal(firstDifference(on.node,on.php),null);
 assert.equal(off.node[5].body.code,'unavailable');assert.equal(on.node[5].body.state,'booked');
 const journal=`CREATE TABLE fake_journal(tenant_id TEXT,on_date TEXT,source_ref TEXT,kind TEXT,number TEXT,currency TEXT,total_minor INTEGER,net_minor INTEGER,tax_minor INTEGER,method TEXT);
  CREATE VIEW growth_invoicing_journal_v1 AS SELECT * FROM fake_journal;`;
 const a=await parity('accounting',[{as:'staff',query:{query:'accounts'}},{exec:journal},{as:'owner',body:{action:'import-invoicing',from:'2026-09-01',to:'2026-10-31'}}],[],{enabled:['accounting']});
 assert.equal(firstDifference(a.node,a.php),null);assert.equal(a.node[2].body.code,'unavailable','invoicing disabled: its leftover view is not imported');
});

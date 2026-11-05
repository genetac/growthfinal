import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

// A stand-in for the memberships pack's read-only view, so both runtimes see the same entitlements.
const view=`CREATE TABLE fake_members(tenant_id TEXT,email TEXT,membership_id TEXT,state TEXT,starts_on TEXT,ends_on TEXT,plan_title TEXT,visits_left INTEGER);
 INSERT INTO fake_members VALUES('local','ada@example.test','m1','active','2026-01-01','2026-12-31','Monthly',NULL),('local','bo@example.test','m2','active','2026-01-01','2026-10-31','Monthly',NULL),
 ('local','cy@example.test','m3','active','2026-01-01','2026-12-31','10 visits',0),('local','di@example.test','m4','active','2026-12-01','2026-12-31','Monthly',NULL),('local','ed@example.test','m5','paused','2026-01-01','2026-12-31','Monthly',NULL);
 CREATE VIEW growth_member_entitlements_v1 AS SELECT * FROM fake_members;`;
test('PHP check-in records guests and members, ignores repeat scans, checks memberships when installed and needs a reason to override',async()=>{
 const steps=[
  {as:'staff',body:{action:'check-in',location:'Front desk',name:'Walk-in guest'}},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'Guest@Example.test'}},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'guest@example.test'}},
  {as:'staff',body:{action:'check-in',location:'Studio 2',email:'guest@example.test'}},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'ada@example.test',member:true}},
  {exec:view},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'ada@example.test',member:true,windowMinutes:0}},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'bo@example.test',member:true}},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'bo@example.test',member:true,override:'Renewal paid at the desk'}},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'cy@example.test',member:true}},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'di@example.test',member:true}},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'ed@example.test',member:true}},
  {as:'staff',body:{action:'check-in',location:'Front desk',email:'nobody@example.test',member:true}},
  {as:'staff',now:'2026-11-03T22:30:00.000Z',body:{action:'check-in',location:'Front desk',name:'Late guest'}},
  {as:'staff',query:{query:'today'}},
  {as:'staff',query:{query:'today',date:'2026-11-04',zone:'Europe/Vilnius'}},
  {as:'staff',query:{query:'today',date:'2026-11-03',location:'Studio 2'}},
  {as:'owner',query:{query:'export',email:'GUEST@example.test'}},
  {as:'owner',body:{action:'erase-person',email:'guest@example.test'}},
  {as:'owner',body:{action:'erase-person',email:'guest@example.test'}},
  {as:'owner',query:{query:'export',email:'guest@example.test'}},
 ];
 const {node,php}=await parity('check-in',steps,['SELECT location,kind,name,email,entitlement,membership_id,override_reason,by_actor,erased FROM checkins ORDER BY at_ms,location',"UPDATE checkins SET entitlement='valid'",'DELETE FROM checkins']);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[2].body.duplicate,true);assert.equal(node[3].body.duplicate,false,'another location is another check-in');assert.equal(node[4].body.entitlement,'manual','no memberships module: manual');
 assert.equal(node[6].body.entitlement,'valid');assert.equal(node[7].body.code,'not_entitled');assert.equal(node[8].body.entitlement,'override');
 assert.match(node[9].body.error,/no visits left/);assert.match(node[10].body.error,/not started/);assert.match(node[11].body.error,/paused/);assert.match(node[12].body.error,/No membership/);
 assert.equal(node[15].body.checkins.length,1,'the late guest falls on 4 November in Vilnius');assert.equal(node[18].body.erased,2,'the repeat scan was never stored');assert.equal(node[19].body.erased,0);
 assert.match(String(php[php.length-2].sqlError),/append_only/);assert.match(String(php[php.length-1].sqlError),/append_only/);
});

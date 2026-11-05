// Audit of 4 November 2026, P0 findings 1–5 and P2-13, reproduced exactly and checked in both runtimes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {setMessagingTransport} from '../../../client-runtime-adapters/modules/messaging/api.ts';
import {smsSegments} from '../../../client-runtime-adapters/modules/messaging/store.ts';

const env={TWILIO_ACCOUNT_SID:'AC_fixture',TWILIO_AUTH_TOKEN:'tw_secret'};
const sms={provider:'twilio',sender:'+37060000099',monthlyCapMinor:100000,unitCostMinor:1,currency:'EUR'};
const k=n=>'audit-key-'+String(n).padStart(10,'0');
const ready=[{as:'owner',body:{action:'configure',channel:'sms',config:sms,revision:0}},{as:'owner',body:{action:'provider-test',channel:'sms',to:'+37060000001'}},{as:'owner',body:{action:'activate',channel:'sms',active:true}}];

test('P0-1: a messaging access request returns every record for the person, however many later records others have',async()=>{
 const rows=`INSERT INTO msg_inbound(tenant_id,id,channel,phone,body,at) VALUES('local','a-1','sms','+37060000001','Older message from A','2026-10-01T09:00:00.000Z');
  INSERT INTO msg_inbound(tenant_id,id,channel,phone,body,at) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<250) SELECT 'local','b-'||i,'sms','+37060000002','From B '||i,'2026-11-01T09:00:00.000Z' FROM n;
  INSERT INTO msg_outbox(tenant_id,id,channel,phone,purpose,body,state,segments,cost_minor,month,created_at,updated_at) VALUES('local','o-a','sms','+37060000001','service','Hi A','sent',1,1,'2026-10','2026-10-01T08:00:00.000Z','2026-10-01T08:00:00.000Z');
  INSERT INTO msg_outbox(tenant_id,id,channel,phone,purpose,body,state,segments,cost_minor,month,created_at,updated_at) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<520) SELECT 'local','o-b'||i,'sms','+37060000002','service','Hi B','sent',1,1,'2026-11','2026-11-02T08:00:00.000Z','2026-11-02T08:00:00.000Z' FROM n;
  INSERT INTO msg_inbound(tenant_id,id,channel,phone,body,at) VALUES('other','x-1','sms','+37060000001','Other business','2026-10-01T09:00:00.000Z');`;
 const steps=[{as:'staff',query:{query:'status'}},{exec:rows},{as:'owner',query:{query:'export',phone:'+37060000001'}},{as:'owner',query:{query:'export',phone:'+37060000002'}}];
 const {node,php}=await parity('messaging',steps);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[2].body.inbound.length,1,'the older inbound message is exported');assert.equal(node[2].body.messages.length,1);assert.equal(node[2].body.inbound[0].body,'Older message from A','only this business');
 assert.equal(node[3].body.inbound.length,250);assert.equal(node[3].body.messages.length,520,'no 200/500-row cap');
});

test('P0-2: caller erasure reaches every callback, including beyond the first 500',async()=>{
 const rows=`INSERT INTO work_items(tenant_id,kind,id,state,title,data_json,priority,revision,created_at,created_by,updated_at,updated_by)
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<501) SELECT 'local','callback','cb-'||substr('0000'||i,-4),'new','Call back','{"caller":"'||CASE WHEN i=501 THEN '+37060009999' ELSE '+37060001111' END||'"}',0,1,'2026-11-01T10:00:00.000Z','system','2026-11-01T10:00:00.000Z','system' FROM n;`;
 const steps=[{as:'staff',query:{query:'list'}},{exec:rows},{as:'owner',body:{action:'erase-caller',caller:'+37060009999'}},{as:'owner',query:{query:'item',id:'cb-0501'}}];
 const {node,php}=await parity('call-handling',steps,["SELECT id,erased,title,data_json FROM work_items WHERE id IN ('cb-0500','cb-0501') ORDER BY id"]);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[2].body.callbacks,1);assert.equal(node[3].status,404,'the 501st callback is erased');
 assert.deepEqual(node[4].sql.map(r=>[r.id,r.erased,r.data_json]),[['cb-0500',0,'{"caller":"+37060001111"}'],['cb-0501',1,'{}']]);
});

test('P0-3: a members-only class is not booked publicly on a typed member email; staff book it after checking identity',async()=>{
 const members=`CREATE TABLE fake_members(tenant_id TEXT,email TEXT,state TEXT,starts_on TEXT,ends_on TEXT,visits_left INTEGER);INSERT INTO fake_members VALUES('local','mia@example.test','active','2026-01-01','2026-12-31',NULL);CREATE VIEW growth_member_entitlements_v1 AS SELECT * FROM fake_members;`;
 const steps=[
  {as:'owner',body:{action:'save-settings',zone:'Europe/Vilnius',published:true}},
  {as:'owner',body:{action:'save-type',id:'p',type:{title:'Members pilates',durationMin:45,capacity:5,membersOnly:true,notice:'n'},revision:0}},
  {as:'owner',body:{action:'schedule',typeId:'p',weekdays:['thu'],time:'18:00',from:'2026-11-05',to:'2026-11-05'}},
  {as:'staff',query:{query:'timetable',from:'2026-11-05',days:'1'}},{exec:members},
  {public:true,body:{action:'book',sessionId:'$3.sessions.0.id',name:'Not Mia',email:'mia@example.test',key:k(1)}},
  {as:'staff',body:{action:'book',sessionId:'$3.sessions.0.id',name:'Mia',email:'mia@example.test',key:k(2)}},
 ];
 const {node,php}=await parity('classes',steps);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[5].body.code,'unavailable','a typed email is not proof of membership');assert.equal(node[6].body.state,'booked');
});

test('P0-4 and crash recovery: an ambiguous provider answer is never retried automatically, and an interrupted send becomes uncertain',async()=>{
 const steps=[...ready,
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000002',purpose:'service',body:'One',requestKey:k(3)}},
  {as:'staff',body:{action:'dispatch'}},{as:'staff',body:{action:'dispatch'}},
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000002',purpose:'service',body:'Two',requestKey:k(4)}},
  {as:'staff',body:{action:'dispatch'}},
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000002',purpose:'service',body:'Three',requestKey:k(5)}},
  {exec:"UPDATE msg_outbox SET state='sending',updated_at='2026-11-03T09:00:00.000Z' WHERE body='Three'"},
  {as:'staff',body:{action:'dispatch'}},{as:'staff',query:{query:'outbox'}},
 ];
 const transport=[{status:201,json:{sid:'SMtest'}},{status:502,json:{message:'Bad gateway'}},{status:429,json:{message:'Too many requests'}},{status:201,json:{sid:'SM2'}}];
 const {node,php}=await parity('messaging',steps,[],{env,transport,setTransport:setMessagingTransport});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node[4].body,{uncertain:1});assert.equal(Object.keys(node[5].body).length,0,'the second dispatch sends nothing');
 assert.deepEqual(node[7].body,{queued:1},'a 429 was not accepted, so it is retried');assert.deepEqual(node[10].body,{interrupted:1,sent:1},'the throttled message is retried; the interrupted one is not');
 assert.equal(node[node.length-1].transportCalls.length,4,'test, ambiguous send, throttled send and its retry; never the interrupted message');
});

test('P0-5: SMS segments count GSM extension characters as two septets and emoji as two UTF-16 units, in both runtimes',async()=>{
 assert.deepEqual([smsSegments('^'.repeat(80)),smsSegments('^'.repeat(81)),smsSegments('😀'.repeat(35)),smsSegments('😀'.repeat(36)),smsSegments('a'.repeat(153)+'^'),smsSegments('a'.repeat(159)+'^')],[1,2,1,2,1,2]);
 const bodies=['^'.repeat(160),'😀'.repeat(70),'a'.repeat(152)+'€'+'a'.repeat(10),'Labas ąčę'];
 const steps=[...ready,...bodies.map((body,i)=>({as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000003',purpose:'service',body,requestKey:k(10+i)}}))];
 const {node,php}=await parity('messaging',steps,[],{env,transport:[{status:201,json:{sid:'SMtest'}}],setTransport:setMessagingTransport});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.slice(3,7).map(r=>r.body.segments),[3,3,2,1],'160 carets are 320 septets (76 per part); 70 emoji are 140 units (33 per part)');
});

test('P2-13: totals that would exceed safe integer precision are refused in both runtimes instead of losing a minor unit',async()=>{
 const line=(q,u)=>({description:'Work',quantity:q,unitMinor:u,taxBasisPoints:2100});
 const inv=lines=>({as:'staff',body:{action:'save-draft',invoice:{customer:{name:'A'},currency:'EUR',lines}}});
 const steps=[inv([line(1_000_000,10_000_000_000)]),inv([line(1000,5_000_000_000_000),line(1000,5_000_000_000_000)]),inv([line(1,3_000_000_000_000)]),inv([line(1000,8_000_000_000_000)])];
 const {node,php}=await parity('invoicing',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[400,400,200,400]);assert.equal(node[2].body.totals.totalMinor,3_630_000_000_000);
});

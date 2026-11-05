// Edges of the audit P0 fixes: other businesses stay untouched, replays do not re-send, and exact precision limits hold in both runtimes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {setMessagingTransport} from '../../../client-runtime-adapters/modules/messaging/api.ts';

const k=n=>'audit-edge-'+String(n).padStart(9,'0');
test('caller erasure never touches another business; staff without the member check cannot unlock a members-only class',async()=>{
 const rows=`INSERT INTO work_items(tenant_id,kind,id,state,title,data_json,priority,revision,created_at,created_by,updated_at,updated_by) VALUES
  ('local','callback','cb-1','new','Call back','{"caller":"+37060009999"}',0,1,'2026-11-01T10:00:00.000Z','system','2026-11-01T10:00:00.000Z','system'),
  ('other','callback','cb-2','new','Call back','{"caller":"+37060009999"}',0,1,'2026-11-01T10:00:00.000Z','system','2026-11-01T10:00:00.000Z','system');`;
 const c=await parity('call-handling',[{as:'staff',query:{query:'list'}},{exec:rows},{as:'staff',body:{action:'erase-caller',caller:'+37060009999'}},{as:'owner',body:{action:'erase-caller',caller:'+37060009999'}},{as:'owner',body:{action:'erase-caller',caller:'+37060009999'}}],["SELECT tenant_id,erased FROM work_items ORDER BY tenant_id"]);
 assert.equal(firstDifference(c.node,c.php),null);
 assert.equal(c.node[2].status,403,'staff cannot erase');assert.equal(c.node[3].body.callbacks,1);assert.equal(c.node[4].body.callbacks,0,'a second erasure finds nothing');
 assert.deepEqual(c.node[5].sql,[{tenant_id:'local',erased:1},{tenant_id:'other',erased:0}]);
 const steps=[
  {as:'owner',body:{action:'save-settings',zone:'Europe/Vilnius',published:true}},
  {as:'owner',body:{action:'save-type',id:'p',type:{title:'Members',durationMin:45,capacity:5,membersOnly:true,notice:'n'},revision:0}},
  {as:'owner',body:{action:'schedule',typeId:'p',weekdays:['thu'],time:'18:00',from:'2026-11-05',to:'2026-11-05'}},
  {as:'staff',query:{query:'timetable',from:'2026-11-05',days:'1'}},
  {public:true,body:{action:'book',sessionId:'$3.sessions.0.id',name:'Mia',email:'mia@example.test',key:k(1)}},
  {as:'staff',body:{action:'book',sessionId:'$3.sessions.0.id',name:'Mia',email:'mia@example.test',key:k(2)}},
  {as:'anon',body:{action:'book',sessionId:'$3.sessions.0.id',name:'Mia',email:'mia@example.test',key:k(3)}},
 ];
 const m=await parity('classes',steps);
 assert.equal(firstDifference(m.node,m.php),null);
 assert.deepEqual(m.node.slice(4).map(r=>[r.status,r.body.code??null]),[[404,'unavailable'],[404,'unavailable'],[401,null]],'without the memberships module even staff cannot apply a membership');
});
test('a replayed enqueue of an uncertain message returns the same message instead of sending again; resolution is a staff decision',async()=>{
 const env={TWILIO_ACCOUNT_SID:'AC_fixture',TWILIO_AUTH_TOKEN:'tw_secret'};
 const steps=[{as:'owner',body:{action:'configure',channel:'sms',config:{provider:'twilio',sender:'+37060000099',monthlyCapMinor:1000,unitCostMinor:1,currency:'EUR'},revision:0}},
  {as:'owner',body:{action:'provider-test',channel:'sms',to:'+37060000001'}},{as:'owner',body:{action:'activate',channel:'sms',active:true}},
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000002',purpose:'service',body:'Hi',requestKey:k(4)}},
  {as:'staff',body:{action:'dispatch'}},
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000002',purpose:'service',body:'Hi',requestKey:k(4)}},
  {as:'staff',body:{action:'dispatch'}},
  {as:'staff',body:{action:'resolve-uncertain',id:'$3.id',outcome:'failed',note:''}},
  {as:'staff',body:{action:'resolve-uncertain',id:'$3.id',outcome:'failed',note:'Not in the Twilio log'}},
  {as:'staff',body:{action:'resolve-uncertain',id:'$3.id',outcome:'sent',note:'again'}},
 ];
 const {node,php}=await parity('messaging',steps,['SELECT state,cost_minor,attempts FROM msg_outbox'],{env,transport:[{status:201,json:{sid:'SMtest'}},{status:503}],setTransport:setMessagingTransport});
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[5].body.replayed,true);assert.equal(Object.keys(node[6].body).length,0);
 assert.deepEqual(node.slice(7,10).map(r=>r.status),[400,200,409]);assert.deepEqual(node[10].sql,[{state:'failed',cost_minor:0,attempts:1}],'sent once, then charged nothing after staff confirmed the failure');
});
test('the safe-integer limit is exact: the largest safe total is accepted and one more minor unit is refused, in both runtimes',async()=>{
 const inv=(q,u)=>({as:'staff',body:{action:'save-draft',invoice:{customer:{name:'A'},currency:'EUR',lines:[{description:'Work',quantity:q,unitMinor:u,taxBasisPoints:0}]}}});
 const {node,php}=await parity('invoicing',[inv(900719,10_000_000_000),inv(900720,10_000_000_000),inv(3,3_002_399_751_580_330)]);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[200,400,400]);
});
test('P1-12: provider callback bodies are bounded while streaming, with or without a declared length',async()=>{
 const {readRawBody}=await import('../../../client-runtime-adapters/kernel/node/http.ts');
 let pulled=0;const chunk=new Uint8Array(16_384).fill(97);
 const endless=()=>new ReadableStream({pull(c){pulled++;c.enqueue(chunk);}});
 const req=(body,headers={})=>new Request('http://local.test/api/messaging/webhook',{method:'POST',body,headers,duplex:'half'});
 assert.equal(await readRawBody(req(endless()),262_144),null,'an endless body without Content-Length is cut off');
 assert.ok(pulled<=18,'reading stops just past the limit instead of buffering the whole body: '+pulled);
 pulled=0;assert.equal(await readRawBody(req(endless(),{'content-length':'262145'}),262_144),null);assert.equal(pulled<=1,true,'a declared oversize body is refused before reading');
 assert.equal(await readRawBody(req('a'.repeat(262_144)),262_144),'a'.repeat(262_144),'exactly the limit is accepted');
 assert.equal(await readRawBody(req('x',{'content-length':'1e3'}),262_144),null,'a malformed length is refused');
});

// Edges of PHP appointments, compared with Node request by request: guards, malformed and smuggled requests, invalid
// definitions, slots across a DST gap in two zones, the durable public cap, and a generated PHP client served by php -S.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {standaloneParity,firstDifference} from '../../helpers/standalone-parity.mjs';
import {servePhpClient} from '../../helpers/php-client-kit.mjs';
import {clientAppointmentsPhpSourceSha256} from '../../../lib/client-appointments-source.generated.ts';
import {settings,resource,service,setup} from './helpers.mjs';

const key=n=>'booking-token-'+String(n).padStart(12,'0');
const customer={name:'Ada',email:'ada@example.test'};
test('guards, malformed requests and invalid definitions fail the same way in PHP and Node',async()=>{
 const save=(action,extra)=>({route:'adminPost',as:'owner',body:{action,...extra}});
 const steps=[
  {route:'adminGet',as:'anon'},{route:'adminPost',as:'staff',crossOrigin:true,body:{action:'cancel',id:'x',revision:1}},
  {route:'adminPost',as:'staff',contentType:'text/plain',raw:'{}'},{route:'adminPost',as:'staff',raw:'[1]'},{route:'adminPost',as:'staff',raw:'{"a":'},
  {route:'adminPost',as:'staff',body:{action:'nope'}},{route:'adminPost',as:'staff',body:{action:'cancel',id:'x',revision:1,tenant:'other'}},
  {route:'adminPost',as:'staff',body:{action:'save-settings',settings,revision:0}},{route:'adminPost',as:'staff',body:{action:'export',email:'a@b.c'}},
  save('save-settings',{settings:{...settings,timeZone:'Mars/Olympus'},revision:0}),save('save-settings',{settings:{...settings,slotStepMin:7},revision:0}),
  save('save-settings',{settings:{...settings,notice:' '},revision:0}),save('save-settings',{settings:{...settings,horizonDays:0},revision:0}),
  save('save-resource',{id:'r',resource:{...resource,weekly:{mon:[['10:00','09:00']]}},revision:0}),save('save-resource',{id:'r',resource:{...resource,weekly:{mon:[['09:00','11:00'],['10:00','12:00']]}},revision:0}),
  save('save-resource',{id:'r',resource:{...resource,weekly:{funday:[]}},revision:0}),save('save-resource',{id:'r',resource:{...resource,closedDates:['2026-02-30']},revision:0}),
  save('save-resource',{id:'R',resource,revision:0}),save('save-service',{id:'s',service:{...service,resourceIds:['nowhere']},revision:0}),
  save('save-service',{id:'s',service:{...service,durationMin:7},revision:0}),save('save-settings',{settings,revision:-1}),
  {route:'adminGet',as:'staff',query:{from:'not-a-date'}},{route:'adminGet',as:'staff',query:{from:'2026-11-01T00:00:00Z',to:'2027-01-15T00:00:00Z'}},
  {route:'adminGet',as:'staff',query:{booking:'missing'}},
  {route:'catalogue',as:'anon'},{route:'catalogue',as:'anon',query:{service:'consult'}},
  {route:'book',as:'anon',body:{serviceId:'consult',resourceId:'room-a',start:'2027-01-01T08:00:00.000Z',requestKey:'short',customer}},
  {route:'book',as:'anon',body:{action:'view',requestKey:key(1),extra:1}},{route:'book',as:'anon',body:{action:'book',serviceId:'consult'}},
  {route:'book',as:'anon',body:{serviceId:'consult',resourceId:'room-a',start:'x',requestKey:key(1),customer,website:'bot'}},
  {route:'book',as:'anon',raw:JSON.stringify({serviceId:'consult',resourceId:'room-a',start:'x',requestKey:key(1),customer:{...customer,note:'n'.repeat(9000)}})},
  {route:'adminGet',as:'staff',disabled:true},{route:'catalogue',as:'anon',disabled:true},
 ];
 const {node,php}=await standaloneParity('appointments',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.slice(0,9).map(r=>r.status),[401,403,415,400,400,400,400,403,403]);
 assert.ok(node.slice(9,21).every(r=>r.status===400),'every invalid definition and revision is refused');
 assert.deepEqual(node.slice(21,24).map(r=>r.status),[500,400,404],'an unreadable start date without an end is a server error in Node too');
 assert.deepEqual(node.slice(24,30).map(r=>r.status),[404,404,400,400,400,400]);
 assert.deepEqual(node.slice(30).map(r=>r.status),[413,404,404]);
});

test('slots across a DST gap and the public cap agree in both runtimes',async()=>{
 const zones=[['America/New_York','2027-03-14'],['Europe/Vilnius','2027-03-28']];
 for(const [timeZone,day] of zones){
  const night={...resource,weekly:{sun:[['01:00','05:00']]}};
  const steps=[{route:'adminPost',as:'owner',body:{action:'save-settings',settings:{...settings,timeZone},revision:0}},
   {route:'adminPost',as:'owner',body:{action:'save-resource',id:'room-a',resource:night,revision:0}},
   {route:'adminPost',as:'owner',body:{action:'save-service',id:'consult',service,revision:0}},
   {route:'catalogue',as:'anon',query:{service:'consult',from:day,days:'1'}}];
  const {node,php}=await standaloneParity('appointments',steps);
  assert.equal(firstDifference(node,php),null,timeZone);
  const times=Object.values(node[3].body.slots).map(s=>s.local.time+' '+s.local.offsetMin);
  assert.ok(times.length>0&&times.every(t=>!t.startsWith(timeZone==='Europe/Vilnius'?'03:':'02:')),timeZone+' never offers a time that does not exist: '+times.join(', '));
 }
 const many=Array.from({length:32},(_,i)=>({route:'book',as:'anon',body:{action:'view',requestKey:key(i)}}));
 const {node,php}=await standaloneParity('appointments',[...setup,...many]);
 const capped=r=>r.slice(3).map(x=>x.status);
 assert.deepEqual(capped(node).slice(0,30).every(s=>s===404),true);assert.deepEqual(capped(node).slice(30),[429,429]);assert.equal(node[33].retryAfter,'set');
 assert.deepEqual(capped(php),capped(node),'PHP caps at the same 30 requests per minute');
});

test('a generated PHP client serves appointments through the real kit router, sessions and origin check',async t=>{
 const {call,dir}=await servePhpClient(t,['admin','appointments']);
 assert.deepEqual(JSON.parse(readFileSync(join(dir,'almachaab-app/growth-client.manifest.json'),'utf8')).appointmentsSource,{version:'standalone-appointments-v1',sha256:clientAppointmentsPhpSourceSha256});
 assert.equal((await call('/api/admin/appointments',{owner:false})).status,401);
 assert.equal((await call('/api/admin/appointments',{method:'POST',body:{action:'save-settings',settings,revision:0},headers:{origin:'http://evil.test'}})).status,403);
 for(const [action,extra] of [['save-settings',{settings}],['save-resource',{id:'room-a',resource}],['save-service',{id:'consult',service}]])
  assert.equal((await call('/api/admin/appointments',{method:'POST',body:{action,...extra,revision:0}})).status,200,action);
 assert.equal((await call('/appointments.html',{owner:false})).status,200);
 const day=new Date(Date.now()+5*86_400_000).toISOString().slice(0,10);
 const slots=await call('/api/appointments?service=consult&days=1&from='+day,{owner:false});assert.ok(slots.body.slots.length>0);
 const booked=await call('/api/appointments/book',{method:'POST',owner:false,body:{serviceId:'consult',resourceId:'room-a',start:slots.body.slots[0].start,requestKey:key(1),customer}});
 assert.deepEqual([booked.status,booked.body.state],[200,'confirmed']);
 const again=await call('/api/appointments/book',{method:'POST',owner:false,body:{serviceId:'consult',resourceId:'room-a',start:slots.body.slots[0].start,requestKey:key(2),customer}});
 assert.equal(again.body.code,'slot_taken');
 assert.equal((await call('/api/admin/appointments?booking='+booked.body.id)).body.booking.customer.email,'ada@example.test');
});

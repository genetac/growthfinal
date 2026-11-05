import test from 'node:test';
import assert from 'node:assert/strict';
import {webhook} from '../../../client-runtime-adapters/modules/automations/api.ts';
import {fresh,sign,inbound,fakeFetch} from './helpers.mjs';
const now='2026-11-09T06:30:00.000Z';

test('a signed event that meets the conditions creates a task and a signed outbound delivery, once',async()=>{
 const {s}=fresh();s.setHosts(['hooks.example.com']);
 const saved=s.saveRule('big-order',{name:'Big order',trigger:{type:'webhook'},conditions:[{path:'order.total',op:'gt',value:100}],actions:[{type:'task',title:'Call {{payload.order.customer}} about order {{payload.order.number}}'},{type:'webhook',url:'https://hooks.example.com/in',body:{text:'Order {{payload.order.number}}'}}]},0);
 assert.equal(saved.enabled,false);assert.match(saved.webhookSecret,/^[A-Za-z0-9_-]{32}$/);s.enable('big-order',true);
 const body=JSON.stringify({eventId:'evt-000001',order:{number:'WEB-1',total:250,customer:'Ada'}});
 assert.equal((await (await webhook(inbound('big-order',body,saved.webhookSecret),s,{},Date.parse(now))).json()).outcome,'done');
 assert.equal((await (await webhook(inbound('big-order',body,saved.webhookSecret),s,{},Date.parse(now))).json()).outcome,'duplicate');
 assert.equal(s.list({})[0].title,'Call Ada about order WEB-1');
 const small=JSON.stringify({eventId:'evt-000002',order:{number:'WEB-2',total:20}});assert.equal((await (await webhook(inbound('big-order',small,saved.webhookSecret),s,{},Date.parse(now))).json()).outcome,'no_match');
 const f=fakeFetch([200]);assert.deepEqual(await s.dispatch(f.fn,now),{sent:1});
 const c=f.calls[0];assert.equal(c.body,'{"text":"Order WEB-1"}');assert.equal(c.headers['x-growth-signature'],sign(c.body,saved.webhookSecret));assert.equal(c.headers['x-growth-hop'],'1');assert.ok(c.headers['idempotency-key']);
});

test('a schedule rule fires once per local day after its time; server errors retry, timeouts become uncertain',async()=>{
 const {s}=fresh();s.setHosts(['hooks.example.com']);
 const r=s.saveRule('monday',{name:'Monday stock check',trigger:{type:'schedule',weekdays:['mon'],time:'08:00',zone:'Europe/Vilnius'},actions:[{type:'task',title:'Check stock {{payload.date}}'},{type:'webhook',url:'https://hooks.example.com/stock',body:{day:'{{payload.date}}'}}]},0);
 assert.ok(r.webhookSecret,'a rule that sends webhooks gets a signing secret');s.enable('monday',true);
 assert.deepEqual(s.runDue('2026-11-09T05:00:00.000Z'),{fired:{}},'07:00 local is before 08:00');
 assert.deepEqual(s.runDue(now),{fired:{monday:'done'}});assert.deepEqual(s.runDue('2026-11-09T10:00:00.000Z'),{fired:{monday:'duplicate'}});
 assert.equal(s.list({})[0].title,'Check stock 2026-11-09');
 const f=fakeFetch([503,503,503]);for(let i=0;i<3;i++)await s.dispatch(f.fn,now);assert.equal(s.deliveries()[0].state,'failed','three attempts on server errors');
 s.runDue('2026-11-16T07:00:00.000Z');assert.deepEqual(await s.dispatch(fakeFetch([new Error('timeout')]).fn,now),{uncertain:1});
 assert.deepEqual(await s.dispatch(fakeFetch([200]).fn,now),{},'uncertain is never retried automatically');
 const u=s.deliveries().find(d=>d.state==='uncertain');assert.deepEqual(s.resolveDelivery(u.id,'resend'),{state:'queued'});
});

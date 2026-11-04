import test from 'node:test';
import assert from 'node:assert/strict';
import {webhook} from '../../../client-runtime-adapters/modules/automations/api.ts';
import {AutomationsStore} from '../../../client-runtime-adapters/modules/automations/store.ts';
import {api} from '../../../client-runtime-adapters/modules/automations/api.ts';
import {packFixture} from '../../helpers/module-pack.mjs';
import {fresh,inbound} from './helpers.mjs';
const now='2026-11-09T06:30:00.000Z',ms=Date.parse(now);

test('forged, looping, flooding, disabled and unapproved automations are refused',async t=>{
 const {s,db}=fresh();
 assert.throws(()=>s.saveRule('x',{name:'X',trigger:{type:'webhook'},actions:[{type:'webhook',url:'https://evil.test/x',body:{}}]},0),/approved/);
 assert.throws(()=>s.setHosts(['localhost']),{code:'invalid_settings'});assert.throws(()=>s.setHosts(['10.0.0.1']),{code:'invalid_settings'});
 assert.throws(()=>s.saveRule('x',{name:'X',trigger:{type:'cron'},actions:[{type:'task',title:'t'}]},0),{code:'invalid_rule'});
 const r=s.saveRule('loop',{name:'Loop',trigger:{type:'webhook'},actions:[{type:'task',title:'T'}],maxPerHour:2},0);
 const ev=n=>JSON.stringify({eventId:'evt-'+String(n).padStart(6,'0')});
 assert.equal((await (await webhook(inbound('loop',ev(1),r.webhookSecret),s,{},ms)).json()).outcome,'disabled','rules start disabled');
 s.enable('loop',true);
 assert.equal((await webhook(inbound('loop',ev(2),'wrong-secret'),s,{},ms)).status,403);
 assert.equal((await (await webhook(inbound('loop',ev(3),r.webhookSecret,3),s,{},ms)).json()).outcome,'loop_blocked');
 for(const n of [4,5])await webhook(inbound('loop',ev(n),r.webhookSecret),s,{},ms);
 assert.equal((await (await webhook(inbound('loop',ev(6),r.webhookSecret),s,{},ms)).json()).outcome,'rate_limited');
 assert.equal((await webhook(inbound('loop',JSON.stringify({eventId:'x'}),r.webhookSecret),s,{},ms)).status,400,'event IDs are required');
 assert.equal((await webhook(inbound('loop','not json',r.webhookSecret),s,{},ms)).status,400);
 s.saveRule('loop',{name:'Loop edited',trigger:{type:'webhook'},actions:[{type:'task',title:'T'}]},1);assert.equal(s.rules()[0].enabled,false,'editing disables the rule');
 const other=new AutomationsStore(db,'b');other.migrate();assert.deepEqual(other.rules(),[]);await assert.rejects(async()=>other.inbound('loop',ev(7),null,null,now),{code:'not_found'});
 const f=packFixture(t,(d,x)=>new AutomationsStore(d,x),api);for(const b of [{action:'save-rule',id:'a',rule:{},revision:0},{action:'enable',id:'a',enabled:true},{action:'set-hosts',hosts:[]}])assert.equal((await f.call(f.admin({owner:false}),b)).status,403,b.action);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {setAutomationTransport} from '../../../client-runtime-adapters/modules/automations/api.ts';

const hook={type:'webhook',url:'https://Hooks.Example.com/in?src=alma',body:{customer:'{{payload.customer.name}}',total:'{{payload.total}}',missing:'{{payload.nope}}'}};
const inbound=(event,hop)=>({webhook:'POST',query:{rule:'orders'},event,sign:{scheme:'hmac',header:'x-growth-signature',secret:'$2.webhookSecret'},headers:hop===undefined?{}:{'x-growth-hop':String(hop)}});
test('PHP automations run each signed event once, check conditions, cap chains and rates, deliver signed webhooks and keep unknown outcomes uncertain, like Node',async()=>{
 const steps=[
  {as:'owner',body:{action:'set-hosts',hosts:['hooks.example.com','Hooks.Example.com']}},
  {as:'owner',body:{action:'save-rule',id:'daily',rule:{name:'Morning check',trigger:{type:'schedule',weekdays:['tue'],time:'09:00',zone:'Europe/Vilnius'},actions:[{type:'task',title:'Check the fridge {{payload.date}}'}]},revision:0}},
  {as:'owner',body:{action:'save-rule',id:'orders',rule:{name:'Big orders',trigger:{type:'webhook'},conditions:[{path:'total',op:'gt',value:100},{path:'customer.name',op:'exists'}],actions:[{type:'task',title:'Call {{payload.customer.name}}'},hook],maxPerHour:2},revision:0}},
  inbound({eventId:'evt-000001',total:150,customer:{name:'Ada'}}),
  {as:'owner',body:{action:'enable',id:'orders',enabled:true}},
  {as:'owner',body:{action:'enable',id:'daily',enabled:true}},
  inbound({eventId:'evt-000002',total:150,customer:{name:'Ada'}}),
  inbound({eventId:'evt-000002',total:150,customer:{name:'Ada'}}),
  inbound({eventId:'evt-000003',total:50,customer:{name:'Bo'}}),
  inbound({eventId:'evt-000004',total:'250',customer:{name:'Cy'}},2),
  inbound({eventId:'evt-000005',total:300,customer:{name:'Di'}},3),
  inbound({eventId:'evt-000006',total:300,customer:{name:'Ed'}}),
  {as:'staff',now:'2026-11-03T06:30:00.000Z',body:{action:'run-due'}},
  {as:'staff',now:'2026-11-03T07:30:00.000Z',body:{action:'run-due'}},
  {as:'staff',now:'2026-11-03T08:30:00.000Z',body:{action:'run-due'}},
  {as:'staff',body:{action:'dispatch'}},
  {as:'staff',body:{action:'dispatch'}},
  {as:'staff',query:{query:'deliveries'}},
  {as:'owner',body:{action:'resolve-delivery',id:'$17.deliveries.0.id',outcome:'resend'}},
  {as:'staff',query:{query:'runs'}},
  {as:'staff',query:{query:'list'}},
  {as:'staff',query:{query:'rules'}},
  {as:'owner',body:{action:'save-rule',id:'orders',rule:{name:'Big orders v2',trigger:{type:'webhook'},actions:[{type:'task',title:'x'}]},revision:1}},
 ];
 const transport=[{timeout:true},{status:503},{status:200}];
 const {node,php}=await parity('automations',steps,['SELECT rule_id,hop,outcome,detail FROM auto_runs ORDER BY at_ms,rowid','SELECT rule_id,url,body,hop,state,attempts,last_status FROM auto_deliveries ORDER BY rowid','SELECT trigger_json,conditions_json,actions_json FROM auto_rules ORDER BY id'],{transport,setTransport:setAutomationTransport,mask:['webhookSecret','x-growth-signature']});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node[0].body.hosts,['hooks.example.com']);assert.equal(node[1].body.webhookSecret,undefined,'a schedule-only rule has no secret');
 assert.equal(node[3].body.outcome,'disabled','rules start disabled');assert.deepEqual([node[6].body.outcome,node[6].body.tasks,node[6].body.deliveries],['done',1,1]);
 assert.equal(node[7].body.outcome,'duplicate');assert.equal(node[8].body.outcome,'no_match');assert.equal(node[9].body.outcome,'done','a numeric string compares as a number');
 assert.equal(node[10].body.outcome,'loop_blocked');assert.equal(node[11].body.outcome,'rate_limited');
 assert.deepEqual(node[12].body.fired,{},'not yet 09:00 in Vilnius');assert.deepEqual(node[13].body.fired,{daily:'done'});assert.deepEqual(node[14].body.fired,{daily:'duplicate'},'once per local day');
 assert.deepEqual(node[15].body,{uncertain:1,queued:1});assert.deepEqual(node[16].body,{sent:1});
 const v=steps.length;assert.equal(JSON.stringify(node[v+1]),JSON.stringify(php[v+1]),'delivery bodies are byte-identical');assert.equal(JSON.stringify(node[v+2]),JSON.stringify(php[v+2]),'rule JSON is byte-identical');
 assert.equal(node[v+1].sql[0].url,'https://hooks.example.com/in?src=alma');assert.equal(node[v+1].sql[0].body,'{"customer":"Ada","total":"150","missing":""}');
 assert.equal(node[22].body.enabled,false,'saving a rule disables it');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {setAutomationTransport} from '../../../client-runtime-adapters/modules/automations/api.ts';

const task={type:'task',title:'Do it'};
const rule=(r)=>({as:'owner',body:{action:'save-rule',id:'r1',rule:{name:'Rule',trigger:{type:'webhook'},actions:[task],...r},revision:0}});
test('PHP automations refuse bad hosts, rules, forged or malformed events and staff rule edits as Node does',async()=>{
 const steps=[
  {as:'owner',body:{action:'set-hosts',hosts:['localhost.example','192.168.1.5']}},
  {as:'owner',body:{action:'set-hosts',hosts:['localhost']}},
  {as:'owner',body:{action:'set-hosts',hosts:'hooks.example.com'}},
  {as:'owner',body:{action:'set-hosts',hosts:['hooks.example.com']}},
  {as:'staff',body:{action:'save-rule',id:'r1',rule:{name:'x',trigger:{type:'webhook'},actions:[task]},revision:0}},
  rule({trigger:{type:'email'}}),
  rule({trigger:{type:'schedule',weekdays:['funday'],time:'09:00',zone:'Europe/Vilnius'}}),
  rule({trigger:{type:'schedule',weekdays:['mon'],time:'9am',zone:'Europe/Vilnius'}}),
  rule({actions:[]}),
  rule({actions:[task,task,task,task,task,task]}),
  rule({actions:[{type:'email',to:'x'}]}),
  rule({actions:[{type:'webhook',url:'http://hooks.example.com/x',body:{}}]}),
  rule({actions:[{type:'webhook',url:'https://evil.example/x',body:{}}]}),
  rule({actions:[{type:'webhook',url:'not a url',body:{}}]}),
  rule({conditions:[{path:'a b',op:'equals',value:'x'}]}),
  rule({conditions:[{path:'a',op:'like',value:'x'}]}),
  rule({maxPerHour:0}),
  rule({}),
  {as:'owner',body:{action:'save-rule',id:'r1',rule:{name:'Rule',trigger:{type:'webhook'},actions:[task]},revision:0}},
  {as:'owner',body:{action:'enable',id:'r1',enabled:'yes'}},
  {as:'owner',body:{action:'enable',id:'missing',enabled:true}},
  {as:'owner',body:{action:'enable',id:'r1',enabled:true}},
  {webhook:'POST',query:{rule:'r1'},event:{eventId:'evt-000001'},sign:{scheme:'hmac',header:'x-growth-signature',secret:'wrong'}},
  {webhook:'POST',query:{rule:'r1'},raw:'not json',sign:{scheme:'hmac',header:'x-growth-signature',secret:'$17.webhookSecret'}},
  {webhook:'POST',query:{rule:'r1'},event:{eventId:'short'},sign:{scheme:'hmac',header:'x-growth-signature',secret:'$17.webhookSecret'}},
  {webhook:'POST',query:{rule:'r1'},event:{eventId:'evt-000002'},sign:{scheme:'hmac',header:'x-growth-signature',secret:'$17.webhookSecret'},headers:{'x-growth-hop':'abc'}},
  {webhook:'POST',query:{rule:'missing'},event:{eventId:'evt-000003'}},
  {webhook:'POST',query:{rule:'Bad Rule'},event:{eventId:'evt-000003'}},
  {webhook:'POST',query:{rule:'r1'},raw:'x'.repeat(65537)},
  {as:'owner',body:{action:'resolve-delivery',id:'missing',outcome:'sent'}},
  {as:'owner',body:{action:'resolve-delivery',id:'missing',outcome:'maybe'}},
  {as:'staff',body:{action:'resolve-delivery',id:'missing',outcome:'sent'}},
  {as:'staff',body:{action:'dispatch'}},
 ];
 const {node,php}=await parity('automations',steps,[],{transport:[],setTransport:setAutomationTransport,mask:['webhookSecret']});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.slice(0,steps.length).map(r=>r.status),[400,400,400,200,403,400,400,400,400,400,400,400,400,400,400,400,400,200,409,400,404,200,403,400,400,400,404,400,413,404,400,403,200]);
});

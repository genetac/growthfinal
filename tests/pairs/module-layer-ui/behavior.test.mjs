import test from 'node:test';import assert from 'node:assert/strict';
import {render} from './helpers.mjs';import {event} from '../module-layer-evidence/helpers.mjs';import {allModuleLayerPlans} from '../../../lib/module-layer-review.ts';

test('each of 61 module reviews shows its ten layer headings and truth boundary',()=>{
 for(const plan of allModuleLayerPlans()){const html=render({id:plan.id});for(const layer of plan.layers)assert.ok(html.includes(layer.title),plan.id+': '+layer.id);assert.match(html,/not a claim that 610 checks have passed/);}
});
test('project view shows separate evidence context and the permitted recording form',()=>{
 const html=render({id:'crm',project:{target:{businessId:'business-a'},events:[event(1),event(2,{runtime:'php'})],permissions:{work:true},historyLimited:false,revision:2},mutate:async()=>true});
 assert.match(html,/node · passed · recorded/);assert.match(html,/php · passed · recorded/);assert.match(html,/abc123/);assert.match(html,/config-1/);assert.match(html,/Record this layer result/);
});

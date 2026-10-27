import test from 'node:test';import assert from 'node:assert/strict';import {render,renderAudit} from './fixture.mjs';
import {solutions} from '../../../lib/solution-catalog.ts';import {moduleContract} from '../../../lib/module-contract.ts';
import {welcomeProposalOffers} from '../../../lib/welcome-catalog.ts';
test('every module shows its own labelled workflow and expected preview type',()=>{
 for(const s of solutions){const html=render({id:s.id,chosen:[]}),c=moduleContract(s.id);assert.match(html,/Proposed workflow/);assert.match(html,/AVAILABLE EXAMPLE/);for(const step of c.flow)assert.ok(html.includes(step.replaceAll('&','&amp;')),s.id+' '+step);assert.doesNotMatch(html,/<iframe/i);}
 assert.match(render({id:'crm',chosen:[]}),/Related foundation/);assert.match(render({id:'website',chosen:[]}),/read-only/);assert.match(render({id:'appointments',chosen:[]}),/Implementation path/);
});
test('selected complete work and partial foundations have distinct summaries',()=>{
 const kit=welcomeProposalOffers.find(o=>o.key==='plan-partner');assert.match(render({id:'website',chosen:[kit]}),/Included in your selection/);const partial=render({id:'crm',chosen:[kit]});assert.match(partial,/Built-in foundation selected/);assert.match(partial,/separately reviewed scope/);
});

test('admin exposes the selected module build sequence in its appropriate wave',()=>{const html=renderAudit('table-reservations',()=>{});assert.match(html,/Build sequence · W1/);assert.match(html,/module-table-reservations\/behavior.test.mjs/);assert.match(html,/Add this build sequence to project/);assert.match(html,/Staff accept\/decline/);});

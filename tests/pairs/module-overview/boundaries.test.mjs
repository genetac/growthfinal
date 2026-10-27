import test from 'node:test';import assert from 'node:assert/strict';import {render,renderAudit} from './fixture.mjs';
import {welcomeProposalOffers} from '../../../lib/welcome-catalog.ts';
test('a module overview makes no installation, provider or client-acceptance claim',()=>{
 const kit=welcomeProposalOffers.find(o=>o.key==='plan-partner');for(const id of ['website','crm','field-service','payments']){const html=render({id,chosen:[kit]});assert.match(html,/confirm for your business/);assert.doesNotMatch(html,/<iframe|provider connected|client accepted|installed automatically/i);assert.doesNotMatch(html,/Alma\s*Chaab/i);}
 assert.throws(()=>render({id:'not-a-module',chosen:[]}),/Unknown/);
});

test('deferred AI OS areas have reference-only plans without a task action',()=>{for(const id of ['voice-receptionist','back-office-ai','campaign-ai','ai-budgets','workflow-automation','data-sync']){const html=renderAudit(id,()=>{});assert.match(html,/Reference only/);assert.doesNotMatch(html,/Add this build sequence to project|Add this audit work item to project/);}});

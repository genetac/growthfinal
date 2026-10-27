import test from 'node:test';import assert from 'node:assert/strict';import {projectArchitecture} from '../../../lib/project-architecture.ts';
import {detail,command,receipt,ops} from '../../helpers/project-map-fixture.mjs';
test('map joins the requested kit foundation and a separately saved proposed module',async()=>{
 const before=await detail();assert.ok(before.architecture.nodes.some(n=>n.id==='crm'&&n.foundation));assert.ok(before.architecture.nodes.some(n=>n.id==='website'&&n.requested));const id='map-fixture:save-architecture-001';
 const first=await command('architecture-plan',{additionalIds:['sms-marketing']},id);assert.ok(first.project.architecture.nodes.find(n=>n.id==='sms-marketing').proposed);assert.equal(first.project.target.selection[0].amount,2499);assert.equal(first.project.target.selection[0].includedFoundationIds.length,23);
 const retry=await command('architecture-plan',{additionalIds:['sms-marketing']},id,0);assert.equal(retry.duplicate,true);assert.equal(retry.eventId,first.eventId);assert.deepEqual((await detail()).architecture.additionalIds,['sms-marketing']);
 const publicStatus=await ops.customerProjectStatus(receipt.projectStatusToken);assert.doesNotMatch(JSON.stringify(publicStatus),/sms-marketing|architecture-plan/);
});
test('selected service relationships and suggestions preserve their conditions',()=>{
 const model=projectArchitecture([{solutionIds:['pickup-delivery','transactional-email'],includedFoundationIds:[]}]);assert.ok(model.links.some(l=>l.from==='pickup-delivery'&&l.to==='transactional-email'&&l.kind==='conditional'&&l.when));assert.ok(model.recommendations.every(r=>!model.nodes.some(n=>n.id===r.id)));assert.ok(model.recommendations.every(r=>r.when&&r.reason));
});

import {websiteResearchPrefill} from '../../../lib/research-workspace-model.ts';
test('a website link prefills research without confirming identity or starting collection',()=>{assert.equal(websiteResearchPrefill('?view=scan&website=https%3A%2F%2Fexample.invalid'), 'https://example.invalid');assert.equal(websiteResearchPrefill('?website=x&requestId=existing'), '');});
import {render} from './render.mjs';
test('a newly selected module appears on its own map page and opens its details',()=>{
 const model=projectArchitecture([{solutionIds:['website','online-intake','crm','quotes','payments','transactional-email','sms-marketing','analytics'],includedFoundationIds:[]}]);const target=model.nodes.at(-1);const html=render(model,{initialActive:target.id});assert.match(html,/7–8 \/ 8 areas/);assert.ok(html.includes(target.title.replaceAll('&','&amp;')));assert.match(html,/Sample business/);
});

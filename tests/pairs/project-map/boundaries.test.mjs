import test from 'node:test';import assert from 'node:assert/strict';import {projectArchitecture,normalizeArchitectureExtras} from '../../../lib/project-architecture.ts';
import {shim,owner,workspaceId,key,detail,command,ops,req} from '../../helpers/project-map-fixture.mjs';
test('unknown, duplicated and stale project-map writes fail without changing the selection',async()=>{
 assert.throws(()=>normalizeArchitectureExtras(['fake'],[]),/known modules/);assert.throws(()=>normalizeArchitectureExtras(['crm','crm'],[]),/unique/);assert.deepEqual(normalizeArchitectureExtras(['crm','sms-marketing'],[{solutionIds:['crm'],includedFoundationIds:[]}]),['sms-marketing']);
 const rev=(await detail()).revision;await command('architecture-plan',{additionalIds:['sms-marketing']},'map-fixture:plan-first-001',rev);await assert.rejects(()=>command('architecture-plan',{additionalIds:['whatsapp']},'map-fixture:stale-plan-001',rev),/changed|revision/i);assert.deepEqual((await detail()).architecture.additionalIds,['sms-marketing']);
 assert.equal(projectArchitecture([],[]).nodes.length,0);
});
test('a contact-only viewer cannot edit a project map or access another project',async()=>{
 const email='map-viewer@example.invalid',at=new Date().toISOString();shim.sqlite.prepare("INSERT INTO workspace_members(id,workspace_id,email,role,business_scope_json,status,invited_by,created_at,updated_at) VALUES(?,?,?,'viewer','[]','active','fixture',?,?)").run('map-viewer',workspaceId,email,at,at);await command('grant',{email,capabilities:['view-project','log-contact']});process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=email;
 try{assert.equal((await ops.getProjectOperationsState(req(key))).selected.permissions.work,false);await assert.rejects(()=>command('architecture-plan',{additionalIds:['website']}),/permission/);await assert.rejects(()=>ops.getProjectOperationsState(req('order:other')),/unavailable/);}finally{process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner;}
});

import {websiteResearchPrefill} from '../../../lib/research-workspace-model.ts';
test('oversized or absent website entry does not prefill a search',()=>{assert.equal(websiteResearchPrefill('?website='+ 'x'.repeat(1501)), '');assert.equal(websiteResearchPrefill('?view=scan'), '');});
import {render} from './render.mjs';
test('a customer map labels an unsubmitted choice as a selection and makes no live connection claim',()=>{
 const html=render(projectArchitecture([{solutionIds:['website'],includedFoundationIds:[]}]),{audience:'customer'});assert.match(html,/YOUR SELECTION/);assert.match(html,/Selected for scope review/);assert.match(html,/not active connections/);assert.doesNotMatch(html,/Original requested scope|<iframe/);
});

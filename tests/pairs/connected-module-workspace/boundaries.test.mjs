import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeModuleDraft,moduleWorkspaceModel} from '../../../lib/module-workspace.ts';
import {requestAuthPolicy} from '../../../lib/request-auth-policy.ts';
import {projection} from './fixtures.mjs';

test('public User pages do not authorize workspace data or scan mutations',()=>{
  for(const path of ['/','/app','/app?view=plan','/welcome'])assert.equal(requestAuthPolicy(new Request('https://workspace.example'+path)),'public');
  for(const path of ['/admin','/api/lead-intelligence','/api/unified-dossier','/app/advanced','/app%2fadvanced','//app'])assert.equal(requestAuthPolicy(new Request('https://workspace.example'+path)),'workspace');
  for(const path of ['/app','/api/website-assessment'])assert.equal(requestAuthPolicy(new Request('https://workspace.example'+path,{method:'POST'})),'workspace');
  assert.deepEqual(normalizeModuleDraft(['unknown','__proto__','website','website']),['website']);
  assert.deepEqual(moduleWorkspaceModel({modules:['website']}).selected,[]);
});

test('missing and explicit null values never render as zero; measured zero remains zero',()=>{
  const empty=projection([{field:'identity.name',value:'Example'}]);
  assert.ok(empty.scores.every(row=>row.value===null&&row.evidenceState==='not-measured'));
  const blank=projection([{field:'constraint.stage.visibility',value:{score:null}}]);
  assert.equal(blank.scores.find(row=>row.key==='visibility').value,null);
  const zero=projection([{field:'constraint.stage.visibility',value:{score:0},provenance:'calculated'}]);
  assert.equal(zero.scores.find(row=>row.key==='visibility').value,0);
  assert.equal(zero.scores.find(row=>row.key==='visibility').evidenceState,'calculated');
});

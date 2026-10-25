import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root=process.cwd();
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');
const contractUrl=pathToFileURL(path.join(root,'lib/agency-attention-queue.ts')).href;

function runModule(script){
  const run=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',script],{cwd:root,encoding:'utf8'});
  assert.equal(run.status,0,`${run.stdout}\n${run.stderr}`);
}

test('v9.58 attention priority is deterministic, overdue-aware and failure-first',()=>{
  runModule(String.raw`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    const now='2026-08-18T08:00:00.000Z';
    const failed=c.agencyAttentionPriority({kind:'workflow-failed',nowIso:now,dueAt:'2026-08-17T08:00:00.000Z'});
    const approval=c.agencyAttentionPriority({kind:'approval-required',nowIso:now});
    const prospect=c.agencyAttentionPriority({kind:'new-high-value-prospect',nowIso:now,opportunityScore:96});
    assert.ok(failed>approval); assert.ok(approval>prospect);
    assert.equal(c.agencyAttentionSeverity('workflow-failed'),'critical');
    assert.equal(c.isAgencyAttentionDue('2026-08-18T07:59:00.000Z',now),true);
    assert.equal(c.isAgencyAttentionSnoozed('2026-08-19T08:00:00.000Z',now),true);
  `);
});

test('v9.58 sorting chooses priority, then due time, then freshness deterministically',()=>{
  runModule(String.raw`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    const rows=[
      {priority:80,dueAt:'2026-08-20T00:00:00Z',sourceUpdatedAt:'2026-08-18T00:00:00Z',businessName:'B',title:'x'},
      {priority:90,dueAt:null,sourceUpdatedAt:'2026-08-18T00:00:00Z',businessName:'A',title:'x'},
      {priority:80,dueAt:'2026-08-19T00:00:00Z',sourceUpdatedAt:'2026-08-17T00:00:00Z',businessName:'C',title:'x'},
    ].sort(c.compareAgencyAttentionItems);
    assert.deepEqual(rows.map(x=>x.businessName),['A','C','B']);
  `);
});

test('v9.58 schema bootstrap and numbered migration persist snooze only, not copied source truth',()=>{
  const schema=read('db/schema.ts'), boot=[read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n'), migration=read('drizzle/0043_agency_attention_queue.sql');
  for(const source of [schema,boot,migration]){
    assert.match(source,/agency_attention_states/);
    assert.match(source,/attention_key/);
    assert.match(source,/snoozed_until/);
  }
  assert.doesNotMatch(migration,/workflow_state|proposal_status|monitoring_status|prospect_stage/);
});

test('v9.58 command center merges pre-client sales and managed-client delivery/failure attention',()=>{
  const engine=read('lib/agency-command-center.ts');
  for(const table of ['hostedMobileProspects','agencyOrderRequests','agencyAttentionStates']) assert.match(engine,new RegExp(table));
  for(const kind of ['workflow-failed','verification-failed','monitoring-critical','proposal-accepted','order-intake','prospect-follow-up','approval-required','client-blocked','ready-to-queue','new-high-value-prospect']) assert.match(engine,new RegExp(kind));
  assert.match(engine,/access\.businessIds === null/);
  assert.match(engine,/Boolean\(row\.businessId\) && allowedBusinessIds\.has/);
  assert.match(engine,/Boolean\(row\.linkedBusinessId\) && allowedBusinessIds\.has/);
  assert.match(engine,/doNotContact/);
  assert.match(engine,/attentionItems\.sort\(compareAgencyAttentionItems\)/);
});

test('v9.58 snooze commands never mutate the underlying prospect/workflow/proposal/action tables',()=>{
  const engine=read('lib/agency-command-center.ts');
  const start=engine.indexOf('export async function snoozeAgencyAttention');
  const end=engine.indexOf('function cleanBatchBusinessIds',start);
  const segment=engine.slice(start,end);
  assert.match(segment,/agencyAttentionStates/);
  assert.match(segment,/agency-attention-snoozed/);
  assert.match(segment,/agency-attention-unsnoozed/);
  assert.doesNotMatch(segment,/update\(executionWorkflows\)|update\(hostedMobileProspects\)|update\(agencyProposals\)|update\(growthActions\)|decideCurrentActionApproval|dispatchExecutionWorkflow/);
});

test('v9.58 phone UI exposes one next item, sales/delivery/failure buckets and durable snooze',()=>{
  const app=read('app/agency-god-mode.tsx'), route=read('app/api/agency/route.ts');
  assert.match(app,/Agency Attention Queue/);
  assert.match(app,/What needs your attention next\?/);
  assert.match(app,/Open next/);
  assert.match(app,/Snooze 24h/);
  assert.match(app,/Sales \{state\.attention\.summary\.sales\}/);
  assert.match(app,/Failures \/ regressions/);
  assert.match(route,/snooze-attention/);
  assert.match(route,/unsnooze-attention/);
});

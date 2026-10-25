import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('v9.33 persists profiles, deterministic snapshots, runs and change events in schema/migration/bootstrap', () => {
  for (const source of [read('db/schema.ts'), read('drizzle/0027_continuous_monitoring_change_detection.sql'), [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n')]) {
    assert.match(source, /monitoring_profiles/);
    assert.match(source, /monitoring_runs/);
    assert.match(source, /monitoring_change_events/);
    assert.match(source, /snapshot_hash/);
    assert.match(source, /next_run_at/);
  }
});

test('v9.33 default monitoring is cost-safe and paid external monitoring is impossible in the profile', () => {
  const moduleUrl = pathToFileURL(path.join(root, 'lib/monitoring-engine.ts')).href;
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { defaultMonitoringProfile, normalizeMonitoringProfile } from ${JSON.stringify(moduleUrl)};
    const p=defaultMonitoringProfile();
    assert.deepEqual(p.sources,['website','entity','verification','connectors','business-outcomes']);
    assert.equal(p.paidExternalEnabled,false);
    const q=normalizeMonitoringProfile({paidExternalEnabled:true,sources:['website','performance']});
    assert.equal(q.paidExternalEnabled,false);
    assert.deepEqual(q.sources,['website','performance']);
  `;
  const run=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',script],{cwd:root,encoding:'utf8'});
  assert.equal(run.status,0,`${run.stdout}\n${run.stderr}`);
});

test('v9.33 snapshot fingerprints ignore volatile run/time scope while retaining stable identity scope', () => {
  const moduleUrl = pathToFileURL(path.join(root, 'lib/monitoring-engine.ts')).href;
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { buildMonitoringSnapshot, defaultMonitoringProfile } from ${JSON.stringify(moduleUrl)};
    const fact=(claimId,runId,observedAt)=>({key:'x',field:'connector.state',scope:{runId,frameworkVersion:'9.29',connectorId:'wordpress'},value:{id:'wordpress',health:'ready'},claimId,provider:'growth-os-connector-framework',provenance:'calculated',qualityState:'supported',confidence:80,observedAt,conflicted:false,competingClaimIds:[]});
    const p=defaultMonitoringProfile();
    const a=await buildMonitoringSnapshot({facts:[fact('c1','r1','2026-08-15T00:00:00Z')],profile:p,generatedAt:'2026-08-15T00:00:01Z'});
    const b=await buildMonitoringSnapshot({facts:[fact('c2','r2','2026-08-16T00:00:00Z')],profile:p,generatedAt:'2026-08-16T00:00:01Z'});
    assert.equal(a.points[0].key,b.points[0].key);
    assert.equal(a.points[0].fingerprint,b.points[0].fingerprint);
    assert.equal(a.snapshotHash,b.snapshotHash);
  `;
  const run=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',script],{cwd:root,encoding:'utf8'});
  assert.equal(run.status,0,`${run.stdout}\n${run.stderr}`);
});

test('v9.33 classifies deterministic regressions, recoveries and verification invalidation conservatively', () => {
  const moduleUrl = pathToFileURL(path.join(root, 'lib/monitoring-engine.ts')).href;
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { compareMonitoringSnapshots, defaultMonitoringProfile } from ${JSON.stringify(moduleUrl)};
    const point=(field,value,key=field)=>({key,source:field.startsWith('verification')?'verification':'website',field,scope:{},value,fingerprint:JSON.stringify(value),claimId:key+JSON.stringify(value),provider:'p',provenance:'calculated',qualityState:'supported',observedAt:'2026-08-16T00:00:00Z'});
    const snap=(points,hash)=>({schemaVersion:1,engineVersion:'9.33',generatedAt:'x',sources:['website','verification'],points,snapshotHash:hash,boundary:''});
    let changes=compareMonitoringSnapshots({previous:snap([point('website.check.http-success',{status:'pass'})],'a'),current:snap([point('website.check.http-success',{status:'fail'})],'b'),profile:defaultMonitoringProfile()});
    assert.equal(changes[0].changeType,'regression'); assert.equal(changes[0].severity,'critical'); assert.equal(changes[0].requiresStrategyRecompile,true);
    changes=compareMonitoringSnapshots({previous:snap([point('verification.receipt',{status:'verified'})],'a'),current:snap([point('verification.receipt',{status:'failed'})],'b'),profile:defaultMonitoringProfile()});
    assert.equal(changes[0].changeType,'regression'); assert.equal(changes[0].invalidatesVerification,true); assert.equal(changes[0].requiresPolicyReevaluation,true);
    changes=compareMonitoringSnapshots({previous:snap([point('website.check.indexable',{status:'fail'})],'a'),current:snap([point('website.check.indexable',{status:'pass'})],'b'),profile:defaultMonitoringProfile()});
    assert.equal(changes[0].changeType,'recovery'); assert.equal(changes[0].severity,'info');
  `;
  const run=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',script],{cwd:root,encoding:'utf8'});
  assert.equal(run.status,0,`${run.stdout}\n${run.stderr}`);
});

test('v9.33 performance threshold movement is explicit and does not treat small noise as regression', () => {
  const moduleUrl = pathToFileURL(path.join(root, 'lib/monitoring-engine.ts')).href;
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { compareMonitoringSnapshots, normalizeMonitoringProfile } from ${JSON.stringify(moduleUrl)};
    const p=normalizeMonitoringProfile({sources:['performance'],thresholds:{lighthouseScoreDrop:10,cruxLcpRegressionMs:500,cruxInpRegressionMs:50,cruxClsRegression:0.05,searchMetricChangePercent:25}});
    const point=(v,f='performance.field.lcpP75Ms')=>({key:f,source:'performance',field:f,scope:{granularity:'url'},value:v,fingerprint:String(v),claimId:String(v),provider:'crux',provenance:'external-dataset',qualityState:'verified',observedAt:'x'});
    const snap=(v,h)=>({schemaVersion:1,engineVersion:'9.33',generatedAt:'x',sources:['performance'],points:[point(v)],snapshotHash:h,boundary:''});
    assert.equal(compareMonitoringSnapshots({previous:snap(2000,'a'),current:snap(2300,'b'),profile:p})[0].changeType,'changed');
    assert.equal(compareMonitoringSnapshots({previous:snap(2000,'a'),current:snap(2600,'b'),profile:p})[0].changeType,'regression');
    assert.equal(compareMonitoringSnapshots({previous:snap(2600,'a'),current:snap(2000,'b'),profile:p})[0].changeType,'recovery');
  `;
  const run=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',script],{cwd:root,encoding:'utf8'});
  assert.equal(run.status,0,`${run.stdout}\n${run.stderr}`);
});

test('v9.33 product integration reuses existing collectors, re-verifies successful workflows and never calls paid provider blueprint', () => {
  const product=read('lib/product-data.ts');
  const start=product.indexOf('export async function runBusinessMonitoringCycle(');
  const end=product.indexOf('export async function listExecutionOutbox',start);
  const segment=product.slice(start,end);
  assert.match(segment,/syncSurgicalWebsiteEvidence/);
  assert.match(segment,/buildEntityConsistencyForBusiness/);
  assert.match(segment,/refreshConnectorCapabilityFramework/);
  assert.match(segment,/verifyExecutionWorkflow/);
  assert.match(segment,/syncWorkspaceMeasurements/);
  assert.match(segment,/syncPerformanceEvidence/);
  assert.doesNotMatch(segment,/syncProviderEvidenceBlueprint|runProviderEvidenceBlueprint/);
  assert.match(segment,/freshAfterBySource\[source\] = startedAt/);
  assert.match(segment,/status: "error"/);
});

test('v9.33 due-state is durable and run-if-due does not run early', () => {
  const product=read('lib/product-data.ts');
  assert.match(product,/runBusinessMonitoringCycleIfDue/);
  assert.match(product,/Date\.parse\(profile\.nextRunAt\) > Date\.now\(\)/);
  assert.match(product,/reason: "not-due"/);
  const route=read('app/api/monitoring/route.ts');
  assert.match(route,/run-if-due/);
});

test('v9.33 canonical claims and Digital Twin v13 project only the latest monitoring run changes', () => {
  const engine=read('lib/monitoring-engine.ts');
  const canonical=read('lib/canonical-evidence.ts');
  assert.match(engine,/field: "monitoring\.profile"/);
  assert.match(engine,/field: "monitoring\.change"/);
  assert.match(engine,/field: "monitoring\.run"/);
  assert.match(canonical,/latestResolvedFact\(resolved, "monitoring\.profile"\)/);
  assert.match(canonical,/latestResolvedFact\(resolved, "monitoring\.run"\)/);
  assert.match(canonical,/String\(item\.scope\.runId \|\| ""\) === monitoringRunId/);
  assert.match(canonical,/requiresStrategyRecompile/);
  assert.match(canonical,/verificationRegressed/);
  assert.match(canonical,/schemaVersion: 13/);
});

test('v9.33 monitoring API remains observation/control only and cannot execute/recompile/authorize', () => {
  const route=read('app/api/monitoring/route.ts');
  assert.match(route,/save-profile/);
  assert.match(route,/run-now/);
  assert.match(route,/run-if-due/);
  assert.doesNotMatch(route,/executeWorkflowOnce|compileNextBestAction|evaluatePolicyAuthorization|publish|rollback/);
});

test('v9.33 UI exposes baseline/drift boundaries and event registry has monitoring lifecycle types', () => {
  const app=read('app/growth-os-app.tsx');
  assert.match(app,/Continuous Monitoring \+ Policy-Governed Autopilot · v9\.57/);
  assert.match(app,/paid external provider monitoring remains disabled/i);
  assert.match(app,/Monitoring never creates approval/i);
  const events=read('growth-os-core/packages/event-system/runtime.mjs');
  for(const event of ['monitoring.run_started','monitoring.run_completed','monitoring.change_detected','monitoring.regression_detected','monitoring.recovery_detected']) assert.match(events,new RegExp(event.replaceAll('.','\\.')));
});

test('v9.33 Scout remains outside the monitoring engine', () => {
  for (const file of ['background.js']) {
    const scout=read(file);
    assert.doesNotMatch(scout,/\/api\/monitoring|runBusinessMonitoringCycle|growth-os-monitoring-engine|monitoring_change_events/);
  }
});

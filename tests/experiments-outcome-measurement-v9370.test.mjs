import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const moduleUrl = pathToFileURL(path.join(root, "lib/experiment-engine.ts")).href;
const runModuleScript = (script) => {
  const run = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "--input-type=module", "-e", script],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
};

test("v9.37 persists formal experiments and separate immutable observations", () => {
  for (const source of [
    read("db/schema.ts"),
    [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n'),
    read("drizzle/0031_experiments_outcome_measurement.sql"),
  ]) {
    assert.match(source, /growth_experiments/);
    assert.match(source, /experiment_observations/);
    assert.match(source, /experiment_hash/);
    assert.match(source, /verification_receipt_id/);
    assert.match(source, /action_contract_hash/);
    assert.match(source, /authorization_snapshot_hash/);
    assert.match(source, /baseline_window_start/);
    assert.match(source, /outcome_window_end/);
    assert.match(source, /decision_rule_json/);
    assert.match(source, /overlap_workflow_ids_json/);
    assert.match(source, /experiment_observation_phase_idx/);
  }
});

test("v9.37 experiment contracts are deterministic, hash-bound and reject ambiguous rules", () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { createExperimentBlueprint } from ${JSON.stringify(moduleUrl)};
    const base={workspaceId:'w1',businessId:'b1',workflowId:'wf1',actionId:'a1',verificationReceiptId:'vr1',actionContractHash:'action-hash',authorizationSnapshotHash:'auth-hash',hypothesis:'CTA conversion rate will increase after the verified release.',metricNames:['page_view','cta_click'],primaryMetric:'cta_click',sampleMetric:'page_view',aggregation:'rate',goalDirection:'increase',baselineWindow:{start:'2026-08-01T00:00:00.000Z',end:'2026-08-02T00:00:00.000Z'},outcomeWindow:{start:'2026-08-02T00:00:00.000Z',end:'2026-08-03T00:00:00.000Z'},decisionRule:{minimumSamplePerWindow:20,minimumAbsoluteChange:.02,minimumRelativeChange:.1,neutralBandAbsolute:.005,neutralBandRelative:.05}};
    const first=await createExperimentBlueprint(base);
    const replay=await createExperimentBlueprint({...base,metricNames:['page_view','cta_click','page_view']});
    assert.equal(first.experimentId,replay.experimentId);
    assert.equal(first.experimentHash,replay.experimentHash);
    assert.equal(first.idempotencyKey,replay.idempotencyKey);
    assert.equal(first.causalStrength,'observational-before-after');
    await assert.rejects(()=>createExperimentBlueprint({...base,outcomeWindow:{start:'2026-08-02T01:00:00Z',end:'2026-08-03T01:00:00Z'}}),/contiguous/i);
    await assert.rejects(()=>createExperimentBlueprint({...base,decisionRule:{...base.decisionRule,neutralBandAbsolute:.02}}),/neutral absolute band/i);
    await assert.rejects(()=>createExperimentBlueprint({...base,sampleMetric:'cta_click'}),/different numerator/i);
  `;
  runModuleScript(script);
});

test("v9.37 observations aggregate consented metric events without retaining raw events", () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { createExperimentBlueprint, buildExperimentObservation } from ${JSON.stringify(moduleUrl)};
    const experiment=await createExperimentBlueprint({workspaceId:'w1',businessId:'b1',workflowId:'wf1',actionId:'a1',verificationReceiptId:'vr1',actionContractHash:'ah',authorizationSnapshotHash:'zh',hypothesis:'CTA conversion rate will increase after the verified release.',metricNames:['page_view','cta_click'],primaryMetric:'cta_click',sampleMetric:'page_view',aggregation:'rate',goalDirection:'increase',baselineWindow:{start:'2026-08-01T00:00:00Z',end:'2026-08-02T00:00:00Z'},outcomeWindow:{start:'2026-08-02T00:00:00Z',end:'2026-08-03T00:00:00Z'},decisionRule:{minimumSamplePerWindow:20,minimumAbsoluteChange:.02,minimumRelativeChange:.1,neutralBandAbsolute:.005,neutralBandRelative:.05}});
    const events=[...Array.from({length:100},(_,i)=>({eventName:'page_view',occurredAt:'2026-08-01T12:00:00Z'})),...Array.from({length:10},()=>({eventName:'cta_click',occurredAt:'2026-08-01T13:00:00Z'})),{eventName:'cta_click',occurredAt:'2026-08-05T00:00:00Z'}];
    const baseline=await buildExperimentObservation({experiment,phase:'baseline',events,observedAt:'2026-08-02T00:00:01Z'});
    assert.equal(baseline.metricValues.page_view,100);
    assert.equal(baseline.metricValues.cta_click,10);
    assert.equal(baseline.sampleSize,100);
    assert.equal(baseline.primaryValue,.1);
    assert.equal(baseline.unit,'ratio');
    assert.equal('events' in baseline,false);
    assert.match(baseline.observationHash,/^[a-f0-9]{64}$/);
  `;
  runModuleScript(script);
});

test("v9.37 never evaluates early and blocks low-volume or overlapping interventions", () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { createExperimentBlueprint, buildExperimentObservation, evaluateExperiment } from ${JSON.stringify(moduleUrl)};
    const experiment=await createExperimentBlueprint({workspaceId:'w1',businessId:'b1',workflowId:'wf1',actionId:'a1',verificationReceiptId:'vr1',actionContractHash:'ah',authorizationSnapshotHash:'zh',hypothesis:'CTA conversion rate will increase after the verified release.',metricNames:['page_view','cta_click'],primaryMetric:'cta_click',sampleMetric:'page_view',aggregation:'rate',goalDirection:'increase',baselineWindow:{start:'2026-08-01T00:00:00Z',end:'2026-08-02T00:00:00Z'},outcomeWindow:{start:'2026-08-02T00:00:00Z',end:'2026-08-03T00:00:00Z'},decisionRule:{minimumSamplePerWindow:20,minimumAbsoluteChange:.02,minimumRelativeChange:.1,neutralBandAbsolute:.005,neutralBandRelative:.05}});
    const events=(day,pages,clicks)=>[...Array.from({length:pages},()=>({eventName:'page_view',occurredAt:'2026-08-0'+day+'T12:00:00Z'})),...Array.from({length:clicks},()=>({eventName:'cta_click',occurredAt:'2026-08-0'+day+'T13:00:00Z'}))];
    const baseline=await buildExperimentObservation({experiment,phase:'baseline',events:events(1,100,10),observedAt:'2026-08-02T00:00:01Z'});
    const outcome=await buildExperimentObservation({experiment,phase:'outcome',events:events(2,100,15),observedAt:'2026-08-03T00:00:01Z'});
    const early=evaluateExperiment({experiment,baselineObservation:baseline,outcomeObservation:null,observedAt:'2026-08-02T12:00:00Z'});
    assert.equal(early.status,'collecting');
    assert.equal(early.outcome,'not-evaluated');
    const overlap=evaluateExperiment({experiment,baselineObservation:baseline,outcomeObservation:outcome,overlapWorkflowIds:['wf_other'],observedAt:'2026-08-03T00:00:01Z'});
    assert.equal(overlap.outcome,'inconclusive');
    assert.deepEqual(overlap.overlapWorkflowIds,['wf_other']);
    const lowOutcome=await buildExperimentObservation({experiment,phase:'outcome',events:events(2,5,1),observedAt:'2026-08-03T00:00:01Z'});
    assert.equal(evaluateExperiment({experiment,baselineObservation:baseline,outcomeObservation:lowOutcome,observedAt:'2026-08-03T00:00:01Z'}).outcome,'inconclusive');
  `;
  runModuleScript(script);
});

test("v9.37 winner, neutral, regression and threshold-gap outcomes are deterministic", () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { createExperimentBlueprint, buildExperimentObservation, evaluateExperiment } from ${JSON.stringify(moduleUrl)};
    const experiment=await createExperimentBlueprint({workspaceId:'w1',businessId:'b1',workflowId:'wf1',actionId:'a1',verificationReceiptId:'vr1',actionContractHash:'ah',authorizationSnapshotHash:'zh',hypothesis:'CTA conversion rate will increase after the verified release.',metricNames:['page_view','cta_click'],primaryMetric:'cta_click',sampleMetric:'page_view',aggregation:'rate',goalDirection:'increase',baselineWindow:{start:'2026-08-01T00:00:00Z',end:'2026-08-02T00:00:00Z'},outcomeWindow:{start:'2026-08-02T00:00:00Z',end:'2026-08-03T00:00:00Z'},decisionRule:{minimumSamplePerWindow:20,minimumAbsoluteChange:.02,minimumRelativeChange:.1,neutralBandAbsolute:.005,neutralBandRelative:.05}});
    const events=(day,pages,clicks)=>[...Array.from({length:pages},()=>({eventName:'page_view',occurredAt:'2026-08-0'+day+'T12:00:00Z'})),...Array.from({length:clicks},()=>({eventName:'cta_click',occurredAt:'2026-08-0'+day+'T13:00:00Z'}))];
    const observation=(phase,day,clicks)=>buildExperimentObservation({experiment,phase,events:events(day,100,clicks),observedAt:'2026-08-03T00:00:01Z'});
    const baseline=await observation('baseline',1,10);
    const result=async(clicks)=>evaluateExperiment({experiment,baselineObservation:baseline,outcomeObservation:await observation('outcome',2,clicks),observedAt:'2026-08-03T00:00:01Z'}).outcome;
    assert.equal(await result(15),'winner');
    assert.equal(await result(10),'neutral');
    assert.equal(await result(5),'regression');
    assert.equal(await result(11),'inconclusive');
    const zeroBaseline=await observation('baseline',1,0);
    assert.equal(evaluateExperiment({experiment,baselineObservation:zeroBaseline,outcomeObservation:await observation('outcome',2,5),observedAt:'2026-08-03T00:00:01Z'}).outcome,'inconclusive');
  `;
  runModuleScript(script);
});

test("v9.37 server locks experiments to D1 receipts and collects source data itself", () => {
  const product = read("lib/product-data.ts");
  assert.match(product, /receipt\.status !== "verified"/);
  assert.match(product, /receipt\.actionContractHash !== workflow\.actionContractHash/);
  assert.match(product, /receipt\.authorizationSnapshotHash !== workflow\.authorizationSnapshotHash/);
  assert.match(product, /eq\(privacyAnalyticsEvents\.consentState, "granted"\)/);
  assert.match(product, /inArray\(privacyAnalyticsEvents\.eventName, input\.experiment\.metricNames\)/);
  assert.match(product, /buildExperimentObservation\([\s\S]*?events: rows/);
  assert.match(product, /insert\(experimentObservations\)[\s\S]*?onConflictDoNothing/);
  assert.match(product, /lockedExperimentBlueprint/);
  assert.match(product, /overlapWorkflowIds/);
  assert.doesNotMatch(read("app/api/experiments/route.ts"), /events\?:/);
});

test("v9.37 API exposes planning and evaluation but no caller-supplied outcome", () => {
  const route = read("app/api/experiments/route.ts");
  assert.match(route, /"create-from-receipt"/);
  assert.match(route, /"evaluate"/);
  assert.match(route, /listGrowthExperiments/);
  assert.match(route, /createGrowthExperiment/);
  assert.match(route, /evaluateGrowthExperiment/);
  assert.match(route, /assertRequestPermission\(request, "operate"/);
  assert.doesNotMatch(route, /baselineValue\?:|outcomeValue\?:|outcomeObservation\?:/);
});

test("v9.37 canonical evidence projects only the experiment for the current verified workflow", () => {
  const canonical = read("lib/canonical-evidence.ts");
  assert.match(canonical, /experiment\.record/);
  assert.match(canonical, /experiment\.observation/);
  assert.match(canonical, /experiment\.outcome/);
  assert.match(canonical, /experimentStaleForCurrentWorkflow/);
  assert.match(canonical, /experimentWorkflowId !== verificationWorkflowId/);
  assert.match(canonical, /experimentReceiptId !== String\(verificationReceiptValue/);
  assert.match(canonical, /schemaVersion: 14/);
  assert.match(canonical, /preExperiments: \{ schemaVersion: 13 \}/);
});

test("v9.37 UI exposes explicit rules, immutable observations and causality boundary", () => {
  const app = read("app/growth-os-app.tsx");
  assert.match(app, /Formal Experiments \+ Outcome Measurement · v9\.37/);
  assert.match(app, /Lock experiment \+ immutable baseline/);
  assert.match(app, /Minimum sample \/ window/);
  assert.match(app, /Overlapping interventions/);
  assert.match(app, /WINNER \/ NEUTRAL \/ REGRESSION \/ INCONCLUSIVE/);
  assert.match(app, /Causality boundary/);
  assert.match(app, /fetch\("\/api\/experiments"/);
});

test("v9.37 lifecycle events are canonical and Scout remains browser-only", () => {
  const events = read("growth-os-core/packages/event-system/runtime.mjs");
  for (const event of [
    "experiment.created",
    "experiment.baseline_locked",
    "experiment.collecting",
    "experiment.evaluated",
    "experiment.winner",
    "experiment.neutral",
    "experiment.regression",
    "experiment.inconclusive",
    "experiment.overlap_detected",
  ]) assert.match(events, new RegExp(event.replaceAll(".", "\\.")));
  for (const scout of ["background.js", "sidepanel.js"]) {
    const source = read(scout);
    assert.doesNotMatch(source, /experiment-engine|growth_experiments|\/api\/experiments/);
  }
});

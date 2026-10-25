import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("v0.56 persists multiple AI routes and immutable task-run health observations", () => {
  for (const source of [read("db/schema.ts"), [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n'), read("drizzle/0041_ai_task_router_health.sql")]) {
    assert.match(source, /ai_router_routes/);
    assert.match(source, /ai_task_runs/);
    assert.match(source, /task_classes_json/);
    assert.match(source, /cost_tier/);
    assert.match(source, /quality_tier/);
    assert.match(source, /latency_ms/);
  }
  assert.match(read("drizzle/0041_ai_task_router_health.sql"), /INSERT OR IGNORE INTO ai_router_routes/);
});

test("v0.56 pure routing policy prioritizes cost for simple tasks, quality for reasoning, and penalizes unhealthy routes", () => {
  const script = String.raw`
    import { calculateAIRouteHealth, scoreAIRouteCandidate } from './lib/ai-router-policy.ts';
    const healthy=calculateAIRouteHealth([{status:'success',latencyMs:500},{status:'success',latencyMs:700},{status:'success',latencyMs:600}]);
    const unhealthy=calculateAIRouteHealth([{status:'error',latencyMs:500},{status:'rejected',latencyMs:700},{status:'error',latencyMs:600}]);
    if (healthy.state!=='healthy' || unhealthy.state!=='unhealthy') throw new Error('health classification wrong');
    const cheap=scoreAIRouteCandidate({taskClass:'classification',costTier:1,qualityTier:3,health:healthy});
    const expensive=scoreAIRouteCandidate({taskClass:'classification',costTier:5,qualityTier:3,health:healthy});
    if (!(cheap>expensive)) throw new Error('simple task did not prefer cheaper route');
    const strong=scoreAIRouteCandidate({taskClass:'reasoning',costTier:3,qualityTier:5,health:healthy});
    const weak=scoreAIRouteCandidate({taskClass:'reasoning',costTier:3,qualityTier:2,health:healthy});
    if (!(strong>weak)) throw new Error('reasoning did not prefer quality');
    const bad=scoreAIRouteCandidate({taskClass:'reasoning',costTier:1,qualityTier:5,health:unhealthy});
    if (!(strong>bad)) throw new Error('unhealthy route not penalized');
  `;
  const result = spawnSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", script], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});

test("v0.56 router is bounded, validation-aware and supports independent provider verification", () => {
  const source = read("lib/ai-task-router.ts");
  assert.match(source, /Math\.min\(3/);
  assert.match(source, /validateText/);
  assert.match(source, /escalate-next-route/);
  assert.match(source, /requireIndependentVerification/);
  assert.match(source, /providerId !== candidate\.row\.providerId/);
  assert.match(source, /Independent verification was required/);
  assert.match(source, /does not invent provider pricing|operator-declared cost\/quality tiers/i);
});

test("v0.56 routes real strategist, content and campaign work by task class", () => {
  const product = read("lib/product-data.ts");
  const campaign = read("app/api/campaign/90-day/route.ts");
  assert.match(product, /taskClass: "reasoning"/);
  assert.match(product, /taskClass: "copywriting"/);
  assert.match(product, /parseStrategistAugmentation/);
  assert.match(product, /parseProductionResponse/);
  assert.match(campaign, /runAITaskText/);
  assert.match(campaign, /taskClass: "reasoning"/);
  assert.match(campaign, /parseCampaignResponse/);
});

test("v0.56 exposes phone-friendly router management and runtime readiness requires router tables", () => {
  const ui = read("app/ai-router-workspace.tsx");
  const api = read("app/api/ai-router/route.ts");
  const controls = read("app/growth-os-app.tsx");
  const readiness = read("lib/production-launch-readiness.ts");
  assert.match(ui, /PRIMARY DOSSIER ENGINE/);
  assert.match(ui, /WorkspaceFrame/);
  assert.match(ui, /Cost tier/);
  assert.match(ui, /Quality tier/);
  assert.match(ui, /Tasks this route can handle/);
  assert.match(api, /saveAIRouterRoute/);
  assert.match(api, /testAIRouterRoute/);
  assert.match(controls, /Open AI Task Router/);
  assert.match(readiness, /ai_router_routes/);
  assert.match(readiness, /ai_task_runs/);
});

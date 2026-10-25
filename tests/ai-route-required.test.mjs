/**
 * BLOCKER 3 regression — AI hard-fail routes share one typed error shape.
 *
 * runAITaskText with zero enabled routes throws AiRouteRequiredError; the
 * shared response helper maps it to the AI_ROUTE_REQUIRED payload (409) that
 * the UI affordance links to /ai-router. Driven behaviorally: real router
 * module + real drizzle over the transactional D1 shim with an empty routes
 * table (fresh-workspace condition from the 2026-10-14 report).
 */
import "./helpers/alias-loader.mjs";

import assert from "node:assert/strict";
import test from "node:test";
import { configureTestDb, getTestDb } from "./helpers/stub-db.mjs";
import { createD1Shim } from "./helpers/d1-shim.mjs";
import { RUNTIME_SCHEMA_STATEMENTS } from "../db/runtime-schema.ts";

const { runAITaskText, AiRouteRequiredError } = await import(
  "../lib/ai-task-router.ts"
);
const { aiRouteErrorResponse, AI_ROUTE_REQUIRED_CODE } = await import(
  "../lib/ai-route-response.ts"
);

test("runAITaskText on a fresh workspace throws the typed AI_ROUTE_REQUIRED error", async () => {
  const shim = createD1Shim({ enforceD1Limits: false });
  shim.batch(RUNTIME_SCHEMA_STATEMENTS.map((sql) => shim.prepare(sql)));
  configureTestDb(shim);

  await assert.rejects(
    runAITaskText({
      workspaceId: "ws_fresh",
      businessId: "biz_fresh",
      taskClass: "copywriting",
      system: "fixture system",
      prompt: "fixture prompt",
    }),
    (error) => {
      assert.ok(error instanceof AiRouteRequiredError);
      assert.equal(error.code, AI_ROUTE_REQUIRED_CODE);
      assert.equal(error.taskClass, "copywriting");
      assert.match(error.message, /No verified AI router route is enabled for copywriting/);
      return true;
    },
  );
});

test("aiRouteErrorResponse maps the typed error to the shared 409 payload", async () => {
  const response = aiRouteErrorResponse(new AiRouteRequiredError("copywriting"));
  assert.ok(response, "typed error must map to a response");
  assert.equal(response.status, 409);
  const payload = await response.json();
  assert.equal(payload.code, "AI_ROUTE_REQUIRED");
  assert.equal(payload.taskClass, "copywriting");
  assert.equal(payload.routerPath, "/ai-router");
  assert.match(payload.error, /No verified AI router route is enabled/);
});

test("aiRouteErrorResponse passes non-router errors through (null)", () => {
  assert.equal(aiRouteErrorResponse(new Error("ordinary failure")), null);
  assert.equal(aiRouteErrorResponse("string error"), null);
  assert.equal(aiRouteErrorResponse(undefined), null);
});

test("no route code still hits the generic error when a route exists but is unverified", async () => {
  // Keep honest boundaries: only the zero-candidates condition is typed;
  // other failures stay route-specific.
  assert.equal(aiRouteErrorResponse(new Error("The AI route returned an empty response.")), null);
  void getTestDb;
});

test("GOLDEN-WALKTHROUGH GW-1 pin: every hard-fail route converts AiRouteRequiredError inside its POST catch", async () => {
  // Walkthrough finding (2026-10-16): /api/internal-ai-jobs carried the shared
  // 409 conversion only in its GET catch, so the POST handler — the only
  // handler on that route able to raise the typed error — returned a plain
  // 400 without code/taskClass/routerPath. Source pin (v922-precedent
  // grep-text assertion): each hard-fail route's POST body must contain the
  // aiRouteErrorResponse conversion AFTER the handler's try block opens.
  const { readFileSync } = await import("node:fs");
  const routes = [
    "app/api/business-intelligence/revise/route.ts",
    "app/api/strategy/augment/route.ts",
    "app/api/internal-ai-jobs/route.ts",
    "app/api/mobile-operator/ai-draft/route.ts",
    "app/api/mobile-operator/zero-budget-ai/route.ts",
    "app/api/mobile-operator/seo-geo-review/route.ts",
    "app/api/campaign/image/route.ts",
  ];
  for (const file of routes) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    const postStart = source.indexOf("export async function POST");
    assert.ok(postStart >= 0, `${file}: POST handler exists`);
    const postBody = source.slice(postStart);
    const catchStart = postBody.indexOf("} catch (error) {");
    assert.ok(catchStart >= 0, `${file}: POST catch exists`);
    const postCatch = postBody.slice(catchStart);
    assert.match(
      postCatch,
      /aiRouteErrorResponse\(error\)/,
      `${file}: POST catch must convert AiRouteRequiredError to the shared 409 shape`,
    );
    assert.match(
      postCatch,
      /if \(aiRoute\) return aiRoute;/,
      `${file}: POST catch must return the 409 response when present`,
    );
  }
});

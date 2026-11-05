import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./helpers.mjs";
import { HTTPChecks } from "../src/collectors.mjs";
import { EngineError } from "../src/core.mjs";
test("HTTP collector records scoped status evidence and treats a controlled transport failure as unknown", async (t) => {
  const f = await fixture();
  t.after(() => f.close());
  await f.e.create(f.token, "biz", "web", {
    type: "website",
    id: "web",
    data: {
      url: "https://owned.example/",
      title: "Fixture site",
      owner: { type: "business", id: "biz" },
    },
  });
  await f.care.define(f.token, "biz", "check", {
    id: "http",
    subject: { type: "website", id: "web" },
    operator: "eq",
    expected: 200,
    unit: "http-status",
    intervalMs: 60000,
    maxAgeMs: 60000,
    owner: "owner",
  });
  let failed = false;
  const checks = new HTTPChecks(f.e, f.care, {
    send: async (url) => {
      assert.equal(url, "https://owned.example/");
      if (failed) throw new EngineError("network_error");
      return { status: 200 };
    },
  });
  assert.equal(
    (
      await checks.collect(f.token, "biz", "first", {
        website: "web",
        check: "http",
      })
    ).result,
    "passed",
  );
  failed = true;
  assert.equal(
    (
      await checks.collect(f.token, "biz", "second", {
        website: "web",
        check: "http",
      })
    ).result,
    "unknown",
  );
  assert.equal((await f.care.status(f.token, "biz", "http")).status, "unknown");
});

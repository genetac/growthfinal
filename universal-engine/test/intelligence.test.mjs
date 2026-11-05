import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./helpers.mjs";
import { Intelligence, ScopedCache } from "../src/intelligence.mjs";
test("permission-scoped lexical context, prompt versions and durable call allowance", async (t) => {
  const f = await fixture();
  t.after(() => f.close());
  const ai = new Intelligence(f.e);
  await f.e.create(f.token, "biz", "doc", {
    type: "document",
    id: "menu",
    data: {
      title: "Restaurant reservations",
      text: "Reservations require a staff confirmation.",
      source: "synthetic client instructions",
      classification: "client",
    },
  });
  assert.equal(
    (await ai.context(f.other, "biz", { query: "reservations" })).items.length,
    0,
  );
  await ai.prompt(f.token, "biz", "prompt", {
    id: "summary",
    template: "Explain {{topic}} using sources.",
    variables: ["topic"],
  });
  await ai.budget(f.token, "biz", "budget", { id: "calls", maxCalls: 1 });
  const args = {
      id: "run",
      model: "extractive",
      prompt: "summary",
      values: { topic: "reservations" },
      query: "reservations",
      budget: "calls",
    },
    result = await ai.run(f.token, "biz", "inference", args);
  assert.equal(result.classification, "suggestion");
  assert.deepEqual(result.citations, ["menu"]);
  assert.deepEqual(await ai.run(f.token, "biz", "inference", args), result);
  await assert.rejects(
    ai.run(f.token, "biz", "next-inference", { ...args, id: "next-run" }),
    { code: "budget_exceeded" },
  );
});
test("parallel inference retries cannot cause a duplicate model effect", async (t) => {
  const f = await fixture();
  t.after(() => f.close());
  let calls = 0,
    release;
  const gate = new Promise((r) => (release = r));
  const ai = new Intelligence(f.e, {
    models: {
      slow: async () => {
        calls++;
        await gate;
        return { text: "Suggested", citations: [] };
      },
    },
  });
  await ai.prompt(f.token, "biz", "p", {
    id: "p",
    template: "Summarize",
    variables: [],
  });
  await ai.budget(f.token, "biz", "b", { id: "b", maxCalls: 2 });
  const args = {
    id: "r",
    model: "slow",
    prompt: "p",
    values: {},
    query: "none",
    budget: "b",
  };
  const first = ai.run(f.token, "biz", "run", args);
  await new Promise((r) => setTimeout(r, 15));
  await assert.rejects(ai.run(f.token, "biz", "run", args));
  release();
  await first;
  assert.equal(calls, 1);
});
test("cache enforces tenant, business, expiry, cloning and maximum entries", () => {
  let now = 0;
  const c = new ScopedCache({ maxEntries: 1, clock: () => now });
  c.set("a", "biz", "docs", "k", { x: 1 }, 100);
  assert.equal(c.get("b", "biz", "docs", "k"), null);
  const copy = c.get("a", "biz", "docs", "k");
  copy.x = 2;
  assert.equal(c.get("a", "biz", "docs", "k").x, 1);
  now = 100;
  assert.equal(c.get("a", "biz", "docs", "k"), null);
  c.set("a", "biz", "docs", "k", 1, 100);
  c.set("a", "biz", "docs", "other", 2, 100);
  assert.equal(c.get("a", "biz", "docs", "k"), null);
});

import { Worker } from "../src/care.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./helpers.mjs";
test("business journey requires independent approval and fresh independent verification", async (t) => {
  const f = await fixture();
  t.after(() => f.close());
  const parent = await f.e.security.authenticate(f.token),
    reviewer = await f.e.security.issue(
      {
        tenant: "tenant-a",
        actor: "reviewer",
        grant: { actions: ["*"], businesses: "all" },
        expiresAt: f.clock.now + 86400000,
      },
      parent,
    ),
    business = "biz";
  await f.e.create(f.token, business, "bad-evidence", {
    type: "evidence",
    id: "before",
    data: {
      subject: { type: "business", id: business },
      source: "synthetic check",
      observedAt: f.clock.now,
      validUntil: f.clock.now + 100000,
      classification: "measured",
      value: false,
      unit: "boolean",
      method: "fixture",
    },
  });
  await f.care.define(f.token, business, "define-check", {
    id: "booking-check",
    subject: { type: "business", id: business },
    operator: "eq",
    expected: true,
    unit: "boolean",
    intervalMs: 60000,
    maxAgeMs: 60000,
    owner: "owner",
  });
  const failure = await f.care.observe(f.token, business, "fail-observation", {
    id: "failed",
    check: "booking-check",
    evidence: "before",
  });
  assert.equal(failure.result, "failed");
  await f.flows.define(f.token, business, "define-flow", {
    id: "delivery",
    states: ["open", "done"],
    initial: "open",
    transitions: [
      { name: "complete", from: "open", to: "done", requireEvidence: true },
    ],
  });
  await f.flows.start(f.token, business, "start-flow", {
    id: "fix",
    definition: "delivery",
    subject: { type: "business", id: business },
  });
  await f.flows.propose(f.token, business, "propose", {
    id: "change-1",
    run: "fix",
    expected: 1,
    action: "complete",
    evidence: [{ type: "evidence", id: "before" }],
  });
  await assert.rejects(
    f.flows.approve(f.token, business, "self-approval", {
      id: "change-1",
      expected: 1,
    }),
    { code: "approval_required" },
  );
  await f.flows.approve(reviewer.token, business, "approve", {
    id: "change-1",
    expected: 1,
  });
  await f.flows.execute(f.token, business, "execute", {
    id: "change-1",
    expected: 2,
  });
  f.clock.now += 1000;
  await f.e.create(reviewer.token, business, "good-evidence", {
    type: "evidence",
    id: "after",
    data: {
      subject: { type: "business", id: business },
      source: "independent synthetic check",
      observedAt: f.clock.now,
      validUntil: f.clock.now + 10000,
      classification: "measured",
      value: true,
      unit: "boolean",
      method: "fixture",
    },
  });
  await f.care.observe(reviewer.token, business, "pass-observation", {
    id: "passed",
    check: "booking-check",
    evidence: "after",
  });
  await assert.rejects(
    f.care.close(f.token, business, "self-close", {
      finding: failure.finding,
      expected: 1,
      change: "change-1",
      observation: "passed",
    }),
    { code: "verification_required" },
  );
  assert.equal(
    (
      await f.care.close(reviewer.token, business, "close", {
        finding: failure.finding,
        expected: 1,
        change: "change-1",
        observation: "passed",
      })
    ).state,
    "closed",
  );
  assert.equal(
    (await f.care.status(f.token, business, "booking-check")).status,
    "passed",
  );
  f.clock.now += 11000;
  assert.equal(
    (await f.care.status(f.token, business, "booking-check")).status,
    "unknown",
  );
});
test("unconfirmed identity and generated evidence cannot masquerade as verified health", async (t) => {
  const f = await fixture();
  t.after(() => f.close());
  await f.e.create(f.token, "pending", "pending-business", {
    type: "business",
    id: "pending",
    data: {
      name: "Pending",
      location: "Test",
      identityConfirmed: false,
      identitySource: "unconfirmed",
    },
  });
  await assert.rejects(
    f.e.create(f.token, "pending", "pending-contact", {
      type: "contact",
      id: "c",
      data: { name: "N", purpose: "service" },
    }),
    { code: "identity_unconfirmed" },
  );
  await f.care.define(f.token, "biz", "c", {
    id: "check",
    subject: { type: "business", id: "biz" },
    operator: "eq",
    expected: 0,
    unit: "count",
    intervalMs: 1000,
    maxAgeMs: 1000,
    owner: "owner",
  });
  assert.equal(
    (await f.care.observe(f.token, "biz", "o", { id: "obs", check: "check" }))
      .result,
    "unknown",
  );
});
test("job leases fence old workers and preserve uncertain outcomes", async (t) => {
  const f = await fixture();
  t.after(() => f.close());
  const s = await f.e.security.authenticate(f.token);
  await f.store.commit({
    session: s,
    key: "enqueue",
    operation: "jobs.enqueue",
    input: {},
    business: "biz",
    jobs: [{ id: "j", kind: "test.delivery", data: { reference: "safe" } }],
    result: { id: "j" },
  });
  const a = await f.store.claim(s.tenant, "worker-a", { leaseMs: 1000 });
  assert.equal(await f.store.claim(s.tenant, "worker-b"), null);
  f.clock.now += 1001;
  const b = await f.store.claim(s.tenant, "worker-b", { leaseMs: 1000 });
  assert.equal(b.fence, 2);
  await assert.rejects(f.store.finish(a), { code: "conflict" });
  await f.store.finish(b, { state: "uncertain" });
  f.clock.now += 10000;
  assert.equal(await f.store.claim(s.tenant, "worker-c"), null);
  await f.store.commit({
    session: s,
    key: "crashing-job",
    operation: "jobs.enqueue",
    input: {},
    business: "biz",
    jobs: [{ id: "crashing", kind: "crash.delivery", data: {} }],
    result: { id: "crashing" },
  });
  for (let i = 0; i < 5; i++) {
    const claim = await f.store.claim(s.tenant, "crash-worker", {
      leaseMs: 100,
      kinds: ["crash.delivery"],
    });
    assert(claim);
    f.clock.now += 101;
  }
  let calls = 0;
  const guarded = new Worker(f.store, {
    tenant: s.tenant,
    id: "guarded-worker",
    handlers: {
      "crash.delivery": async () => {
        calls++;
      },
    },
  });
  assert.equal((await guarded.once()).state, "dead");
  assert.equal(calls, 0);
});

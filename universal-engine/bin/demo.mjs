import { randomBytes } from "node:crypto";
import {
  Store,
  SQLiteDriver,
  codec,
  Engine,
  Workflows,
  Care,
  Catalog,
} from "../src/index.mjs";
let now = Date.UTC(2026, 10, 4, 12);
const store = new Store(new SQLiteDriver(), codec(randomBytes(32)), {
  clock: () => now,
});
await store.initialize();
await store.bootstrap("demo", "Synthetic restaurant");
const e = new Engine(store),
  flows = new Workflows(e),
  care = new Care(e),
  catalog = new Catalog(e);
const owner = await e.security.issue({
    tenant: "demo",
    actor: "operator",
    grant: { actions: ["*"], businesses: "all" },
    expiresAt: now + 86400000,
  }),
  reviewer = await e.security.issue({
    tenant: "demo",
    actor: "reviewer",
    grant: { actions: ["*"], businesses: "all" },
    expiresAt: now + 86400000,
  });
try {
  await e.create(owner.token, "restaurant", "identity", {
    type: "business",
    id: "restaurant",
    data: {
      name: "Synthetic Restaurant",
      location: "Synthetic locality",
      identityConfirmed: true,
      identitySource: "demonstration fixture; not Alma Chaab client data",
    },
  });
  await e.create(owner.token, "restaurant", "contact", {
    type: "contact",
    id: "contact",
    data: { name: "Synthetic customer", purpose: "service" },
  });
  await e.create(owner.token, "restaurant", "intake", {
    type: "intake",
    id: "request",
    data: {
      contact: { type: "contact", id: "contact" },
      request: "Review booking instructions",
      requestedAt: now,
    },
  });
  await catalog.select(owner.token, "restaurant", "selection", {
    id: "selection",
    selected: ["website", "crm", "monitoring"],
    expected: 0,
  });
  await care.define(owner.token, "restaurant", "check", {
    id: "instructions",
    subject: { type: "business", id: "restaurant" },
    operator: "eq",
    expected: true,
    unit: "boolean",
    intervalMs: 60000,
    maxAgeMs: 60000,
    owner: "operator",
  });
  await e.create(owner.token, "restaurant", "before", {
    type: "evidence",
    id: "before",
    data: {
      subject: { type: "business", id: "restaurant" },
      source: "synthetic initial observation",
      observedAt: now,
      validUntil: now + 60000,
      classification: "manual",
      value: false,
      unit: "boolean",
      method: "controlled demonstration",
    },
  });
  const failure = await care.observe(
    owner.token,
    "restaurant",
    "observe-before",
    { id: "obs-before", check: "instructions", evidence: "before" },
  );
  await flows.define(owner.token, "restaurant", "definition", {
    id: "delivery",
    states: ["open", "done"],
    initial: "open",
    transitions: [
      { name: "complete", from: "open", to: "done", requireEvidence: true },
    ],
  });
  await flows.start(owner.token, "restaurant", "work", {
    id: "work",
    definition: "delivery",
    subject: { type: "business", id: "restaurant" },
  });
  await flows.propose(owner.token, "restaurant", "proposal", {
    id: "change",
    run: "work",
    expected: 1,
    action: "complete",
    evidence: [{ type: "evidence", id: "before" }],
  });
  await flows.approve(reviewer.token, "restaurant", "approval", {
    id: "change",
    expected: 1,
  });
  await flows.execute(owner.token, "restaurant", "execute", {
    id: "change",
    expected: 2,
  });
  now += 1000;
  await e.create(reviewer.token, "restaurant", "after", {
    type: "evidence",
    id: "after",
    data: {
      subject: { type: "business", id: "restaurant" },
      source: "synthetic independent observation",
      observedAt: now,
      validUntil: now + 60000,
      classification: "manual",
      value: true,
      unit: "boolean",
      method: "independent controlled demonstration",
    },
  });
  await care.observe(reviewer.token, "restaurant", "observe-after", {
    id: "obs-after",
    check: "instructions",
    evidence: "after",
  });
  const closed = await care.close(reviewer.token, "restaurant", "verify", {
    finding: failure.finding,
    expected: 1,
    change: "change",
    observation: "obs-after",
  });
  console.log(
    JSON.stringify(
      {
        classification: "synthetic demonstration",
        business: "restaurant",
        work: (await e.store.get("demo", "restaurant", "workflow-run", "work"))
          .data.state,
        finding: closed.state,
        care: await care.status(reviewer.token, "restaurant", "instructions"),
        auditEvents: (await e.audit(reviewer.token, "restaurant")).items.length,
        liveProvidersUsed: false,
        independentProductionApproval: "pending",
      },
      null,
      2,
    ),
  );
} finally {
  await store.close();
}

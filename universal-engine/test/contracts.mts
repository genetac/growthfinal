import {
  Engine,
  Store,
  SQLiteDriver,
  codec,
  Workflows,
  Care,
  evaluateReadiness,
} from "../src/index.mjs";
const store = new Store(new SQLiteDriver(), codec(Buffer.alloc(32, 1)));
const engine = new Engine(store);
void engine.create("token", "biz", "key", {
  type: "contact",
  id: "contact",
  data: { name: "Typed fixture", purpose: "service" },
});
void engine.create("token", "biz", "key", {
  type: "contact",
  id: "contact",
  data: {
    name: "X",
    // @ts-expect-error marketing is not an allowed service purpose
    purpose: "marketing",
  },
});
void engine.create("token", "biz", "key", {
  type: "evidence",
  id: "e",
  data: {
    subject: { type: "business", id: "biz" },
    source: "synthetic",
    observedAt: 1,
    validUntil: 2,
    // @ts-expect-error generated assumptions cannot silently be marked verified
    classification: "verified",
    value: true,
    unit: "boolean",
    method: "synthetic",
  },
});
void new Workflows(engine).define("token", "biz", "key", {
  id: "flow",
  states: ["open", "done"],
  initial: "open",
  transitions: [
    { name: "finish", from: "open", to: "done", requireEvidence: true },
  ],
});
void new Care(engine).define("token", "biz", "key", {
  id: "check",
  subject: { type: "business", id: "biz" },
  operator: "eq",
  expected: true,
  unit: "boolean",
  intervalMs: 60000,
  maxAgeMs: 60000,
  owner: "staff",
});
evaluateReadiness();

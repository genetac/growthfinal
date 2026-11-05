import { fail, id, str, int, fields, httpsUrl, json } from "./core.mjs";
const text = (x) => str(x),
  flag = (x) => {
    if (typeof x !== "boolean") fail("invalid_input", "Boolean required");
    return x;
  },
  identifier = (x) => id(x),
  time = (x) => int(x, "time");
const one =
  (...choices) =>
  (x) => {
    if (!choices.includes(x)) fail("invalid_input", "Unsupported value");
    return x;
  };
const reference = (x) => {
  fields(x, ["type", "id"], ["type", "id"]);
  id(x.type);
  id(x.id);
  return x;
};
const array =
  (check, max = 100) =>
  (x) => {
    if (!Array.isArray(x) || x.length > max)
      fail("invalid_input", "Invalid list");
    x.forEach(check);
    return x;
  };
export class Schemas {
  constructor() {
    this.definitions = new Map();
  }
  register(type, { properties, required, publicWrite = true }) {
    id(type);
    if (this.definitions.has(type)) throw Error("Schema already registered");
    this.definitions.set(type, {
      properties: Object.freeze({ ...properties }),
      required: [...required],
      publicWrite,
    });
    return this;
  }
  validate(type, data, { publicWrite = false } = {}) {
    const def = this.definitions.get(type);
    if (!def || (publicWrite && !def.publicWrite))
      fail("unsupported", "Entity type is not directly writable");
    json(data);
    fields(data, Object.keys(def.properties), def.required);
    for (const [k, v] of Object.entries(data)) def.properties[k](v);
    return structuredClone(data);
  }
  list() {
    return [...this.definitions].map(([id, d]) => ({
      id,
      fields: Object.keys(d.properties),
      required: d.required,
      publicWrite: d.publicWrite,
    }));
  }
}
export function businessSchemas() {
  const s = new Schemas();
  const reg = (type, properties, required, publicWrite = true) =>
    s.register(type, { properties, required, publicWrite });
  reg(
    "business",
    {
      name: text,
      location: text,
      website: (x) => httpsUrl(x),
      identityConfirmed: flag,
      identitySource: text,
    },
    ["name", "location", "identityConfirmed", "identitySource"],
  );
  reg(
    "contact",
    {
      name: text,
      email: (x) => {
        str(x, "email", 254);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x))
          fail("invalid_input", "Invalid email");
      },
      phone: text,
      purpose: one("service", "recruitment", "supplier"),
      marketingConsent: flag,
    },
    ["name", "purpose"],
  );
  reg(
    "website",
    {
      url: (x) => httpsUrl(x),
      title: text,
      owner: reference,
      configuration: (x) => {
        if (!x || typeof x !== "object" || Array.isArray(x))
          fail("invalid_input", "Object required");
      },
    },
    ["url", "title", "owner"],
  );
  reg(
    "intake",
    {
      contact: reference,
      request: (x) => str(x, "request", 10000),
      requestedAt: time,
    },
    ["contact", "request", "requestedAt"],
  );
  reg(
    "document",
    {
      title: text,
      text: (x) => str(x, "document", 100000),
      source: text,
      classification: one("client", "research", "generated"),
    },
    ["title", "text", "source", "classification"],
  );
  reg(
    "evidence",
    {
      subject: reference,
      source: text,
      sourceUrl: (x) => httpsUrl(x),
      observedAt: time,
      validUntil: time,
      classification: one(
        "measured",
        "manual",
        "provider",
        "estimated",
        "generated",
      ),
      value: (x) => {
        if (!["number", "string", "boolean"].includes(typeof x) && x !== null)
          fail("invalid_input", "Scalar evidence required");
      },
      unit: text,
      method: text,
    },
    [
      "subject",
      "source",
      "observedAt",
      "validUntil",
      "classification",
      "value",
      "unit",
      "method",
    ],
  );
  reg(
    "proposal",
    {
      title: text,
      subject: reference,
      evidence: array(reference),
      recommendation: (x) => str(x, "recommendation", 10000),
    },
    ["title", "subject", "evidence", "recommendation"],
  );
  reg(
    "relationship",
    { source: reference, target: reference, relation: identifier },
    ["source", "target", "relation"],
    false,
  );
  for (const type of [
    "workflow-definition",
    "workflow-run",
    "finding",
    "check",
    "check-result",
    "connection",
    "resource",
    "binding",
    "usage",
    "prompt",
    "verification",
    "change",
    "blob",
    "secret",
    "erasure",
    "ai-budget",
    "ai-run",
    "expansion-bridge",
    "expansion-command",
    "module-selection",
    "erasure-watermark",
    "notification-ack",
  ])
    reg(type, {}, [], false);
  return s;
}
export const conditions = {
  eq: (a, b) => a === b,
  ne: (a, b) => a !== b,
  gt: (a, b) => typeof a === "number" && typeof b === "number" && a > b,
  gte: (a, b) => typeof a === "number" && typeof b === "number" && a >= b,
  lt: (a, b) => typeof a === "number" && typeof b === "number" && a < b,
  contains: (a, b) =>
    typeof a === "string" && typeof b === "string" && a.includes(b),
};
export function queryRows(rows, { filters = [] } = {}) {
  if (!Array.isArray(filters) || filters.length > 10)
    fail("invalid_input", "Too many filters");
  for (const f of filters) {
    fields(f, ["field", "operator", "value"], ["field", "operator", "value"]);
    if (
      !/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(f.field) ||
      !Object.hasOwn(conditions, f.operator)
    )
      fail("invalid_input", "Unsupported query");
  }
  return rows.filter((r) =>
    filters.every((f) => conditions[f.operator](r.data[f.field], f.value)),
  );
}

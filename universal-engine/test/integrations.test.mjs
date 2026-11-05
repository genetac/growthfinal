import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fixture } from "./helpers.mjs";
import { Integrations } from "../src/integrations.mjs";
import { R2Objects } from "../src/r2.mjs";
import { NetworkPolicy } from "../src/network.mjs";
import { usageReport } from "../src/analytics.mjs";
import { evaluateReadiness } from "../src/readiness.mjs";
test("real bucket probe, scoped resources and explicit bindings retain ownership and usage classifications", async (t) => {
  const f = await fixture(),
    server = createServer((req, res) => {
      res.statusCode = 200;
      res.end();
    });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(async () => {
    await new Promise((r) => server.close(r));
    await f.close();
  });
  const network = new NetworkPolicy({
      allowHosts: ["127.0.0.1"],
      allowLoopbackForTests: true,
    }),
    endpoint = "http://127.0.0.1:" + server.address().port,
    integrations = new Integrations(f.e, {
      factories: {
        r2: (connection, credentials) =>
          new R2Objects({
            ...connection.configuration,
            ...credentials,
            network,
            endpoint,
          }),
      },
    }),
    s = await f.e.security.authenticate(f.token);
  await f.e.vault.put(
    s,
    "secret",
    "r2-key",
    JSON.stringify({
      accessKeyId: "synthetic-key",
      secretAccessKey: "synthetic-secret",
    }),
  );
  await integrations.connect(f.token, "biz", "connect", {
    id: "r2",
    provider: "r2",
    secretRef: "r2-key",
    ownership: "customer",
    configuration: { accountId: "a".repeat(32), bucket: "bucket" },
  });
  await assert.rejects(
    integrations.resource(f.token, "biz", "too-early", {
      id: "objects",
      connection: "r2",
      kind: "object",
      namespace: "bucket",
    }),
    { code: "connection_unverified" },
  );
  const probe = await integrations.probe(f.token, "biz", "probe", {
    connection: "r2",
  });
  assert.deepEqual(probe.verifiedCapabilities, ["bucket.head"]);
  await integrations.resource(f.token, "biz", "resource", {
    id: "objects",
    connection: "r2",
    kind: "object",
    namespace: "bucket",
  });
  await integrations.bind(f.token, "biz", "binding", {
    id: "website-assets",
    application: "website",
    domain: "assets",
    resource: "objects",
  });
  assert.equal(
    (await integrations.route(f.token, "biz", "website-assets")).fallback,
    false,
  );
  assert.equal(
    (await f.e.get(f.token, "biz", "resource", "objects")).data.ownership,
    "customer",
  );
  for (const [i, classification] of [
    "estimated",
    "measured",
    "provider-invoice",
  ].entries())
    await integrations.usage(f.token, "biz", "usage-" + i, {
      id: "u" + i,
      resource: "objects",
      application: "website",
      quantity: "10",
      unit: "requests",
      classification,
      observedAt: f.clock.now,
      costMinor: "5",
      currency: "EUR",
      source: "synthetic receiver fixture",
    });
  const report = await usageReport(f.e, f.token, "biz");
  assert.equal(report.rows.length, 3);
  assert.equal(
    report.rows.find((r) => r.classification === "measured").quantity,
    "10",
  );
  await assert.rejects(f.e.get(f.token, "system", "secret", "r2-key"), {
    code: "forbidden",
  });
  assert(
    !JSON.stringify(await f.e.audit(f.token, "biz")).includes(
      "synthetic-secret",
    ),
  );
});
test("independent production readiness fails closed without exact evidence and fingerprints", () => {
  const r = evaluateReadiness();
  assert.equal(r.ready, false);
  assert(r.failures.includes("independent-code-review"));
  assert.equal(
    evaluateReadiness({
      codeDigest: "a".repeat(64),
      configurationDigest: "b".repeat(64),
      receipts: [
        {
          gate: "independent-code-review",
          result: "passed",
          evidenceClass: "synthetic",
        },
      ],
    }).ready,
    false,
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fixture } from "./helpers.mjs";
import { Integrations } from "../src/integrations.mjs";
import { Applications } from "../src/applications.mjs";
import { R2Objects } from "../src/r2.mjs";
import { NetworkPolicy } from "../src/network.mjs";
test("two bound applications share one business while relational and object operations use their selected paths", async (t) => {
  const f = await fixture("postgresql"),
    objects = new Map(),
    server = createServer(async (req, res) => {
      if (req.url === "/bucket") {
        res.statusCode = 200;
        res.end();
        return;
      }
      if (req.method === "PUT") {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        objects.set(req.url, Buffer.concat(chunks));
        res.end();
        return;
      }
      if (req.method === "GET") {
        const b = objects.get(req.url);
        res.statusCode = b ? 200 : 404;
        res.end(b);
        return;
      }
      res.statusCode = 204;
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
    s = await f.e.security.authenticate(f.token),
    integrations = new Integrations(f.e, {
      factories: {
        postgresql: () => ({
          health: async () => ({
            healthy:
              (await f.store.driver.pool.query("SELECT 1 AS n")).rows[0].n ===
              1,
            capabilities: ["relational.health"],
            discovery: "local embedded PostgreSQL fixture",
          }),
        }),
        r2: (c, credentials) =>
          new R2Objects({
            ...c.configuration,
            ...credentials,
            network,
            endpoint,
          }),
      },
    });
  await f.e.vault.put(
    s,
    "pg-secret",
    "pg",
    JSON.stringify({ user: "synthetic", password: "synthetic" }),
  );
  await f.e.vault.put(
    s,
    "r2-secret",
    "r2",
    JSON.stringify({ accessKeyId: "synthetic", secretAccessKey: "synthetic" }),
  );
  for (const c of [
    {
      id: "pg",
      provider: "postgresql",
      secretRef: "pg",
      ownership: "managed",
      configuration: { host: "localhost", database: "postgres" },
    },
    {
      id: "r2",
      provider: "r2",
      secretRef: "r2",
      ownership: "customer",
      configuration: { accountId: "a".repeat(32), bucket: "bucket" },
    },
  ]) {
    await integrations.connect(f.token, "biz", "connect-" + c.id, c);
    await integrations.probe(f.token, "biz", "probe-" + c.id, {
      connection: c.id,
    });
  }
  await integrations.resource(f.token, "biz", "db-resource", {
    id: "primary",
    connection: "pg",
    kind: "relational",
    namespace: "postgres",
  });
  await integrations.resource(f.token, "biz", "object-resource", {
    id: "objects",
    connection: "r2",
    kind: "object",
    namespace: "bucket",
  });
  await integrations.bind(f.token, "biz", "crm-binding", {
    id: "crm",
    application: "crm",
    domain: "contacts",
    resource: "primary",
  });
  await integrations.bind(f.token, "biz", "web-binding", {
    id: "web",
    application: "website",
    domain: "assets",
    resource: "objects",
  });
  const apps = new Applications(f.e, integrations, {
    primaryResourceId: "primary",
  });
  await apps.createRecord(f.token, "biz", "crm", "contact", {
    type: "contact",
    id: "shared-person",
    data: { name: "Bound CRM fixture", purpose: "service" },
  });
  assert.equal(
    (await apps.readRecord(f.token, "biz", "crm", "contact", "shared-person"))
      .data.name,
    "Bound CRM fixture",
  );
  await apps.putAsset(f.token, "biz", "web", "logo", {
    id: "logo",
    name: "logo.txt",
    contentType: "text/plain",
    bytes: Buffer.from("Bound website asset"),
  });
  assert.equal(
    (await apps.getAsset(f.token, "biz", "web", "logo")).bytes.toString(),
    "Bound website asset",
  );
  assert(
    [...objects.keys()].some((x) => x.startsWith("/bucket/tenant-a/biz/")),
  );
  await assert.rejects(
    new Applications(f.e, integrations, {
      primaryResourceId: "different",
    }).createRecord(f.token, "biz", "crm", "wrong", {
      type: "contact",
      id: "wrong",
      data: { name: "N", purpose: "service" },
    }),
    { code: "migration_required" },
  );
});

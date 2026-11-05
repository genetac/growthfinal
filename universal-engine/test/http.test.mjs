import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fixture } from "./helpers.mjs";
import { createService } from "../src/http.mjs";
import { Integrations } from "../src/integrations.mjs";
import { Intelligence } from "../src/intelligence.mjs";
import { LocalObjects, Assets } from "../src/assets.mjs";
import { Maintenance, ErasureJournal } from "../src/maintenance.mjs";
import { Catalog } from "../src/catalog.mjs";
import { UEClient } from "../src/client.mjs";
test("HTTP service and SDK preserve scope, origins, authentication, immutable assets and actual catalog", async (t) => {
  const f = await fixture(),
    dir = await mkdtemp(join(tmpdir(), "ue-http-")),
    objects = new LocalObjects(join(dir, "objects"));
  const server = createService({
    engine: f.e,
    workflows: f.flows,
    care: f.care,
    integrations: new Integrations(f.e),
    intelligence: new Intelligence(f.e),
    catalog: new Catalog(f.e),
    assets: new Assets(f.e, objects),
    maintenance: new Maintenance(f.e, {
      journal: new ErasureJournal(join(dir, "journal"), f.store.codec),
    }),
    allowedOrigins: ["https://operator.example"],
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(async () => {
    await new Promise((r) => server.close(r));
    await f.close();
    await rm(dir, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + server.address().port,
    client = new UEClient({ baseUrl: base, token: f.token });
  assert.equal(
    (await fetch(base + "/v1/entities?business=biz&type=contact")).status,
    401,
  );
  const catalog = await client.request("/v1/catalog");
  assert.equal(catalog.modules.length, 83);
  assert(catalog.modules.every((m) => m.hostAccepted === false));
  const input = {
    type: "contact",
    id: "web-person",
    data: { name: "<script>not executable</script>", purpose: "service" },
  };
  await client.command("biz", "data.create", "web-command", input);
  assert.equal(
    (await client.get("biz", "contact", "web-person")).data.name,
    input.data.name,
  );
  assert.equal((await client.list("biz", "contact")).items.length, 1);
  const denied = await fetch(base + "/v1/command", {
    method: "POST",
    headers: {
      origin: "https://evil.example",
      authorization: "Bearer " + f.token,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      business: "biz",
      operation: "data.create",
      key: "bad",
      input,
    }),
  });
  assert.equal(denied.status, 403);
  const uploaded = await fetch(base + "/v1/assets", {
    method: "POST",
    headers: {
      authorization: "Bearer " + f.token,
      "x-ue-business": "biz",
      "x-ue-command-key": "upload",
      "x-ue-asset-id": "file",
      "x-ue-asset-name": "file.html",
      "content-type": "text/html",
    },
    body: "<script>alert(1)</script>",
  });
  assert.equal(uploaded.status, 200);
  const downloaded = await fetch(base + "/v1/assets?business=biz&id=file", {
    headers: { authorization: "Bearer " + f.token },
  });
  assert.equal(
    downloaded.headers.get("content-type"),
    "application/octet-stream",
  );
  assert.match(downloaded.headers.get("content-disposition"), /attachment/);
  assert.equal(await downloaded.text(), "<script>alert(1)</script>");
  const html = await fetch(base + "/");
  assert.equal(html.status, 200);
  assert.match(
    html.headers.get("content-security-policy"),
    /frame-ancestors 'none'/,
  );
  assert(!(await html.text()).includes(f.token));
});

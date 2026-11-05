import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initializeDirectory, openRuntime } from "../src/runtime.mjs";
import { createGrowthfinalEngineBridge } from "../integration/growthfinal-host.example.mjs";
import { fixture } from "./helpers.mjs";
test("private disk installation survives cold reopen and rejects insecure key-file permissions", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "ue-runtime-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const created = await initializeDirectory(dir, { tenant: "durable" }),
    token = await readFile(created.tokenFile, "utf8");
  let r = await openRuntime(dir);
  await r.engine.create(token, "biz", "business", {
    type: "business",
    id: "biz",
    data: {
      name: "Durable synthetic",
      location: "Test",
      identityConfirmed: true,
      identitySource: "fixture",
    },
  });
  await r.engine.create(token, "biz", "person", {
    type: "contact",
    id: "p",
    data: { name: "Secret synthetic person", purpose: "service" },
  });
  await r.close();
  r = await openRuntime(dir);
  assert.equal(
    (await r.engine.get(token, "biz", "contact", "p")).data.name,
    "Secret synthetic person",
  );
  await r.close();
  assert(
    !(await readFile(join(dir, "engine.sqlite"))).includes(
      Buffer.from("Secret synthetic person"),
    ),
  );
  await chmod(join(dir, "keys.json"), 0o644);
  // Repair 2026-11-05 (Windows audit): the runtime checks POSIX mode bits only where they exist; Windows uses ACLs.
  if (process.platform !== "win32")
    await assert.rejects(openRuntime(dir), { code: "unsafe_permissions" });
});
test("host bridge requires enabled module, matching trusted identity and actual authorization hooks", async (t) => {
  const f = await fixture();
  t.after(() => f.close());
  let enabled = false,
    authorized = true;
  const bridge = createGrowthfinalEngineBridge({
      engine: f.e,
      workflows: f.flows,
      care: f.care,
      resolveCredential: async () => f.token,
      isEnabled: async () => enabled,
      authorize: async () => authorized,
    }),
    ctx = { tenantId: "tenant-a", actorId: "owner", businessId: "biz" };
  await assert.rejects(bridge.read(ctx, "business", "biz"), {
    code: "forbidden",
  });
  enabled = true;
  assert.equal((await bridge.read(ctx, "business", "biz")).id, "biz");
  await assert.rejects(
    bridge.read({ ...ctx, actorId: "another" }, "business", "biz"),
    { code: "forbidden" },
  );
  authorized = false;
  await assert.rejects(bridge.read(ctx, "business", "biz"), {
    code: "forbidden",
  });
});

import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture } from "./helpers.mjs";
import { LocalObjects, Assets } from "../src/assets.mjs";
import { NetworkPolicy, publicAddress } from "../src/network.mjs";
import { R2Objects, signS3 } from "../src/r2.mjs";
import { digest } from "../src/core.mjs";
test("AWS published GET range signature vector", () => {
  const signed = signS3({
    method: "GET",
    url: "https://examplebucket.s3.amazonaws.com/test.txt",
    region: "us-east-1",
    accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    date: new Date("2013-05-24T00:00:00Z"),
    headers: { range: "bytes=0-9" },
  });
  assert.equal(
    signed.signature,
    "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
  );
});
test("local private assets are encrypted, immutable, retriable and tenant-scoped", async (t) => {
  const f = await fixture(),
    dir = await mkdtemp(join(tmpdir(), "ue-assets-"));
  t.after(async () => {
    await f.close();
    await rm(dir, { recursive: true, force: true });
  });
  const objects = new LocalObjects(dir),
    assets = new Assets(f.e, objects),
    args = {
      id: "logo",
      name: "logo.txt",
      contentType: "text/plain",
      bytes: Buffer.from("Private logo bytes"),
    };
  const r = await assets.put(f.token, "biz", "asset-1", args);
  assert.equal(r.sha256, digest(args.bytes));
  assert.deepEqual(await assets.put(f.token, "biz", "asset-1", args), r);
  const stored = await objects.get("tenant-a/biz/logo");
  assert(!stored.includes(args.bytes));
  assert.deepEqual(
    (await assets.get(f.token, "biz", "logo")).bytes,
    args.bytes,
  );
  const boundary = Buffer.alloc(8 * 1024 * 1024, 7);
  await assets.put(f.token, "biz", "boundary", {
    id: "boundary",
    name: "boundary.bin",
    contentType: "application/octet-stream",
    bytes: boundary,
  });
  assert.equal(
    (await assets.get(f.token, "biz", "boundary")).bytes.length,
    boundary.length,
  );
  await assert.rejects(
    assets.put(f.token, "biz", "oversize", {
      ...args,
      id: "oversize",
      bytes: Buffer.alloc(boundary.length + 1),
    }),
    { code: "too_large" },
  );
  await assert.rejects(assets.get(f.other, "biz", "logo"), {
    code: "not_found",
  });
  await assert.rejects(
    assets.put(f.token, "biz", "changed", {
      ...args,
      bytes: Buffer.from("Changed"),
    }),
    { code: "conflict" },
  );
});
test("R2 adapter performs real HTTP against a loopback protocol fixture and denies redirects", async (t) => {
  const items = new Map();
  let sawSigned = false;
  const server = createServer(async (req, res) => {
    sawSigned =
      req.headers.authorization?.startsWith("AWS4-HMAC-SHA256 ") &&
      req.headers["x-amz-date"] !== undefined;
    if (req.url === "/bucket") {
      res.statusCode = 200;
      res.end();
      return;
    }
    if (req.url?.endsWith("/redirect")) {
      res.writeHead(307, { location: "http://169.254.169.254/" });
      res.end();
      return;
    }
    if (req.method === "PUT") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      assert.equal(req.headers["x-amz-content-sha256"], digest(body));
      if (items.has(req.url)) res.statusCode = 412;
      else {
        items.set(req.url, body);
        res.statusCode = 200;
      }
      res.end();
    } else if (req.method === "GET") {
      const b = items.get(req.url);
      res.statusCode = b ? 200 : 404;
      res.end(b);
    } else if (req.method === "DELETE") {
      items.delete(req.url);
      res.statusCode = 204;
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => server.close(r)));
  const endpoint = "http://127.0.0.1:" + server.address().port,
    network = new NetworkPolicy({
      allowHosts: ["127.0.0.1"],
      allowLoopbackForTests: true,
    }),
    r2 = new R2Objects({
      accountId: "a".repeat(32),
      bucket: "bucket",
      accessKeyId: "fixture-key",
      secretAccessKey: "fixture-secret",
      network,
      endpoint,
    });
  assert.equal((await r2.health()).healthy, true);
  await r2.put("tenant/business/file", Buffer.from("payload"));
  assert.equal((await r2.get("tenant/business/file")).toString(), "payload");
  await r2.put("tenant/business/file", Buffer.from("payload"));
  await assert.rejects(r2.put("tenant/business/file", Buffer.from("other")), {
    code: "conflict",
  });
  await assert.rejects(r2.get("tenant/redirect"), { code: "redirect_denied" });
  await r2.delete("tenant/business/file");
  await assert.rejects(r2.get("tenant/business/file"), { code: "not_found" });
  assert(sawSigned);
});
test("network policy blocks metadata, private addresses, userinfo, unlisted hosts and implicit HTTP", async () => {
  for (const ip of [
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "::1",
    "::ffff:127.0.0.1",
    "2001:db8::1",
  ])
    assert.equal(publicAddress(ip), false);
  const policy = new NetworkPolicy({
    allowHosts: ["127.0.0.1", "169.254.169.254"],
  });
  await assert.rejects(policy.resolve("https://169.254.169.254/"), {
    code: "destination_denied",
  });
  await assert.rejects(policy.resolve("https://unlisted.example/"), {
    code: "destination_denied",
  });
  await assert.rejects(policy.resolve("https://user:secret@127.0.0.1/"), {
    code: "destination_denied",
  });
  await assert.rejects(policy.resolve("http://127.0.0.1/"), {
    code: "destination_denied",
  });
});

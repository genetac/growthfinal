import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { fixture } from "./helpers.mjs";
import { Notifications } from "../src/notifications.mjs";
import { NetworkPolicy } from "../src/network.mjs";
import { Worker } from "../src/care.mjs";
test("queued notification delivers to an explicitly configured local receiver and needs separate acknowledgment", async (t) => {
  const f = await fixture();
  let received = null;
  const secret = "synthetic-notification-secret";
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    assert.equal(
      req.headers["x-ue-signature"],
      createHmac("sha256", secret)
        .update(req.headers["x-ue-timestamp"] + ".")
        .update(body)
        .digest("hex"),
    );
    received = JSON.parse(body);
    res.statusCode = 204;
    res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(async () => {
    await new Promise((r) => server.close(r));
    await f.close();
  });
  const s = await f.e.security.authenticate(f.token);
  await f.store.commit({
    session: s,
    key: "finding",
    operation: "fixture.create",
    input: {},
    business: "biz",
    changes: [
      { type: "finding", id: "finding", expected: 0, data: { state: "open" } },
    ],
    result: { id: "finding" },
  });
  const n = new Notifications(f.e, {
    targets: {
      local: {
        url: "http://127.0.0.1:" + server.address().port,
        signingSecret: secret,
      },
    },
    network: new NetworkPolicy({
      allowHosts: ["127.0.0.1"],
      allowLoopbackForTests: true,
    }),
  });
  await assert.rejects(
    n.queue(f.token, "biz", "not-enabled", {
      id: "d",
      target: "unknown",
      finding: "finding",
    }),
    { code: "unsupported" },
  );
  await n.queue(f.token, "biz", "queue", {
    id: "delivery",
    target: "local",
    finding: "finding",
  });
  await assert.rejects(
    n.acknowledge(f.token, "biz", "too-early", {
      id: "ack",
      delivery: "delivery",
    }),
    { code: "delivery_unconfirmed" },
  );
  const worker = new Worker(f.store, {
    tenant: "tenant-a",
    id: "notifier",
    handlers: { "notification.webhook": (job) => n.deliver(job) },
  });
  assert.equal((await worker.once()).state, "done");
  assert.equal(received.finding, "finding");
  assert.equal(
    (
      await n.acknowledge(f.token, "biz", "ack", {
        id: "ack",
        delivery: "delivery",
      })
    ).acknowledged,
    true,
  );
});

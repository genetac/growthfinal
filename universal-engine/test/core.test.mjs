import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { fixture } from "./helpers.mjs";
import { codec } from "../src/core.mjs";
for (const kind of ["sqlite", "postgresql"])
  test(`${kind}: tenant isolation, receipts, optimistic conflicts and encrypted fields`, async (t) => {
    const f = await fixture(kind);
    t.after(() => f.close());
    const input = {
      type: "contact",
      id: "contact-1",
      data: { name: "Private fixture", purpose: "service" },
    };
    const a = await f.e.create(f.token, "biz", "command-1", input);
    assert.deepEqual(await f.e.create(f.token, "biz", "command-1", input), a);
    await assert.rejects(
      f.e.create(f.token, "biz", "command-1", {
        ...input,
        data: { ...input.data, name: "Changed" },
      }),
      { code: "idempotency_conflict" },
    );
    await assert.rejects(f.e.get(f.other, "biz", "contact", "contact-1"), {
      code: "not_found",
    });
    const raw = await f.store.read(
      "tenant-a",
      "SELECT body FROM ue_entities WHERE tenant=? AND business=? AND type=? AND id=?",
      ["tenant-a", "biz", "contact", "contact-1"],
    );
    assert(!raw.body.includes("Private fixture"));
    assert.equal(
      (await f.e.get(f.token, "biz", "contact", "contact-1")).data.name,
      "Private fixture",
    );
    await f.e.update(f.token, "biz", "update-1", {
      ...input,
      expected: 1,
      data: { ...input.data, name: "Reviewed" },
    });
    await assert.rejects(
      f.e.update(f.token, "biz", "update-2", { ...input, expected: 1 }),
      { code: "conflict" },
    );
    assert.equal((await f.e.list(f.token, "biz", "contact")).items.length, 1);
    assert.equal((await f.e.audit(f.token, "biz")).items.length, 3);
  });
test("encryption binds data to tenant and row, and rejects tampering", () => {
  const c = codec(randomBytes(32)),
    body = c.seal("tenant-a:record", { secret: "x" });
  assert.deepEqual(c.open("tenant-a:record", body), { secret: "x" });
  assert.throws(() => c.open("tenant-b:record", body), {
    code: "integrity_error",
  });
  assert.throws(() => c.open("tenant-a:record", body.slice(0, -4) + "aaaa"), {
    code: "integrity_error",
  });
});
test("delegation cannot expand authority; revoked tokens cannot replay receipts", async (t) => {
  const f = await fixture();
  t.after(() => f.close());
  const s = await f.e.security.authenticate(f.token);
  const delegated = await f.e.security.issue(
    {
      tenant: s.tenant,
      actor: "reader",
      grant: { actions: ["data.read"], businesses: ["biz"] },
      expiresAt: f.clock.now + 60000,
    },
    s,
  );
  await assert.rejects(
    f.e.create(delegated.token, "biz", "bad-write", {
      type: "contact",
      id: "x",
      data: { name: "x", purpose: "service" },
    }),
    { code: "forbidden" },
  );
  await assert.rejects(
    f.e.get(delegated.token, "other-biz", "business", "other-biz"),
    { code: "forbidden" },
  );
  await f.e.security.revoke(f.token, delegated.tokenId);
  await assert.rejects(f.e.list(delegated.token, "biz", "contact"), {
    code: "unauthorized",
  });
});

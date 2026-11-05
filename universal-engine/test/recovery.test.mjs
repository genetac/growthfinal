import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fixture } from "./helpers.mjs";
import { Maintenance, ErasureJournal } from "../src/maintenance.mjs";
import { SQLiteDriver, Store } from "../src/store.mjs";
import { Engine } from "../src/engine.mjs";
import { codec } from "../src/core.mjs";
test("reviewed erasure, stale-journal rejection and encrypted restore prevent resurrection", async (t) => {
  const f = await fixture(),
    dir = await mkdtemp(join(tmpdir(), "ue-recovery-"));
  t.after(async () => {
    await f.close();
    await rm(dir, { recursive: true, force: true });
  });
  const journal = new ErasureJournal(join(dir, "erasures.log"), f.store.codec),
    m = new Maintenance(f.e, { journal });
  await f.e.create(f.token, "biz", "contact", {
    type: "contact",
    id: "person",
    data: { name: "Private Person", purpose: "service" },
  });
  const archive = await m.backup(f.token);
  assert(!archive.ciphertext.includes("Private Person"));
  await m.requestErasure(f.token, "biz", "request", {
    id: "erasure-1",
    records: [{ type: "contact", id: "person" }],
    reason: "synthetic request",
  });
  await assert.rejects(
    m.approveErasure(f.token, "biz", "self", { id: "erasure-1", expected: 1 }),
    { code: "approval_required" },
  );
  const parent = await f.e.security.authenticate(f.token),
    reviewer = await f.e.security.issue(
      {
        tenant: "tenant-a",
        actor: "reviewer",
        grant: { actions: ["*"], businesses: "all" },
        expiresAt: f.clock.now + 60000,
      },
      parent,
    );
  await m.approveErasure(reviewer.token, "biz", "approve", {
    id: "erasure-1",
    expected: 1,
  });
  await m.executeErasure(f.token, "biz", "erase", { id: "erasure-1" });
  await assert.rejects(f.e.get(f.token, "biz", "contact", "person"), {
    code: "not_found",
  });
  const signed = journal.export(),
    target = new Store(new SQLiteDriver(), codec(f.key), {
      clock: () => f.clock.now,
    });
  await target.initialize();
  t.after(() => target.close());
  await assert.rejects(
    m.restore(
      target,
      archive,
      { ...signed, sequence: 0 },
      { minimumJournalSequence: 1 },
    ),
    { code: "journal_stale" },
  );
  await m.restore(target, archive, signed, { minimumJournalSequence: 1 });
  assert.equal(await target.get("tenant-a", "biz", "contact", "person"), null);
  const restored = new Engine(target);
  await assert.rejects(restored.list(f.token, "biz", "contact"), {
    code: "unauthorized",
  });
  assert.equal((await target.tenant("tenant-a")).status, "staged");
  const log = await readFile(journal.path, "utf8");
  assert(!log.includes("Private Person"));
  await writeFile(journal.path, "");
  await assert.rejects(m.recover("tenant-a"), { code: "journal_stale" });
});
test("declared dependent records block erasure before durable intent is appended", async (t) => {
  const f = await fixture(),
    dir = await mkdtemp(join(tmpdir(), "ue-deps-"));
  t.after(async () => {
    await f.close();
    await rm(dir, { recursive: true, force: true });
  });
  const journal = new ErasureJournal(join(dir, "erasures.log"), f.store.codec),
    m = new Maintenance(f.e, { journal });
  await f.e.create(f.token, "biz", "c", {
    type: "contact",
    id: "c",
    data: { name: "Contact", purpose: "service" },
  });
  await f.e.create(f.token, "biz", "i", {
    type: "intake",
    id: "i",
    data: {
      contact: { type: "contact", id: "c" },
      request: "Help",
      requestedAt: f.clock.now,
    },
  });
  await m.requestErasure(f.token, "biz", "r", {
    id: "r",
    records: [{ type: "contact", id: "c" }],
    reason: "test",
  });
  const parent = await f.e.security.authenticate(f.token),
    r = await f.e.security.issue(
      {
        tenant: "tenant-a",
        actor: "reviewer",
        grant: { actions: ["*"], businesses: "all" },
        expiresAt: f.clock.now + 60000,
      },
      parent,
    );
  await m.approveErasure(r.token, "biz", "a", { id: "r", expected: 1 });
  await assert.rejects(m.executeErasure(f.token, "biz", "e", { id: "r" }), {
    code: "dependent_records",
  });
  assert.equal(journal.entries().length, 0);
});
test("migration fencing blocks source writes and restoration does not activate live bindings", async (t) => {
  const f = await fixture(),
    dir = await mkdtemp(join(tmpdir(), "ue-migrate-"));
  t.after(async () => {
    await f.close();
    await rm(dir, { recursive: true, force: true });
  });
  const m = new Maintenance(f.e, {
    journal: new ErasureJournal(join(dir, "erase.log"), f.store.codec),
  });
  const session = await f.e.security.authenticate(f.token);
  await f.store.commit({
    session,
    key: "queued",
    operation: "jobs.enqueue",
    business: "biz",
    input: {},
    jobs: [{ id: "inflight", kind: "test.work", data: {} }],
    result: { id: "inflight" },
  });
  const inflight = await f.store.claim(session.tenant, "worker");
  await assert.rejects(m.freeze(f.token, "freeze"), { code: "conflict" });
  await f.store.finish(inflight);
  await f.store.commit({
    session,
    key: "pending",
    operation: "jobs.enqueue",
    business: "biz",
    input: {},
    jobs: [{ id: "pending", kind: "test.work", data: {} }],
    result: { id: "pending" },
  });
  await m.freeze(f.token, "freeze");
  assert.equal(await f.store.claim(session.tenant, "after-freeze"), null);
  await assert.rejects(
    f.e.create(f.token, "biz", "blocked", {
      type: "contact",
      id: "blocked",
      data: { name: "N", purpose: "service" },
    }),
    { code: "conflict" },
  );
  assert.equal((await f.e.get(f.token, "biz", "business", "biz")).id, "biz");
  assert.equal((await m.backup(f.token)).format, "ue-encrypted-logical-v1");
});

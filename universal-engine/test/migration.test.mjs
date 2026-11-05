import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture } from "./helpers.mjs";
import { Maintenance, ErasureJournal } from "../src/maintenance.mjs";
test("SQLite to PostgreSQL staging preserves domain records, revokes credentials and fences the source", async (t) => {
  const source = await fixture(),
    target = await fixture("postgresql", { key: source.key }),
    dir = await mkdtemp(join(tmpdir(), "ue-port-"));
  t.after(async () => {
    await source.close();
    await target.close();
    await rm(dir, { recursive: true, force: true });
  });
  await source.store.bootstrap("moving", "Migration fixture");
  const owner = await source.e.security.issue({
    tenant: "moving",
    actor: "owner",
    grant: { actions: ["*"], businesses: "all" },
    expiresAt: source.clock.now + 60000,
  });
  await source.e.create(owner.token, "site", "business", {
    type: "business",
    id: "site",
    data: {
      name: "Migration fixture",
      location: "Test",
      identityConfirmed: true,
      identitySource: "synthetic",
    },
  });
  await source.e.create(owner.token, "site", "contact", {
    type: "contact",
    id: "person",
    data: { name: "Preserved fixture", purpose: "service" },
  });
  const journal = new ErasureJournal(join(dir, "journal"), source.store.codec),
    m = new Maintenance(source.e, { journal });
  await m.freeze(owner.token, "freeze");
  await assert.rejects(
    source.e.create(owner.token, "site", "after-freeze", {
      type: "contact",
      id: "blocked",
      data: { name: "Blocked", purpose: "service" },
    }),
    { code: "conflict" },
  );
  const archive = await m.backup(owner.token);
  await m.restore(target.store, archive, journal.export(), {
    minimumJournalSequence: 0,
  });
  const entity = await target.store.get("moving", "site", "contact", "person");
  assert.equal(entity.data.name, "Preserved fixture");
  assert.equal(entity.revision, 1);
  assert.equal((await target.store.tenant("moving")).status, "staged");
  await assert.rejects(target.e.list(owner.token, "site", "contact"), {
    code: "unauthorized",
  });
  assert.equal(
    await target.store.get("tenant-b", "site", "contact", "person"),
    null,
  );
  const pg = target.store.driver.pool;
  await pg.query("SELECT set_config('ue.tenant','moving',false)");
  assert.equal(
    (
      await pg.query(
        "SELECT count(*) AS n FROM ue_entities WHERE tenant='tenant-a'",
      )
    ).rows[0].n,
    "0",
  );
  await assert.rejects(
    pg.query("INSERT INTO ue_tenants VALUES('forbidden','Bad','active',1,0)"),
    (e) => e.code === "42501",
  );
});

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { codec } from "../src/core.mjs";
import { SQLiteDriver, PostgresDriver, Store } from "../src/store.mjs";
import { Engine, Workflows } from "../src/engine.mjs";
import { Care } from "../src/care.mjs";
export async function fixture(
  kind = "sqlite",
  { key = randomBytes(32), clock = { now: 1700000000000 } } = {},
) {
  let driver,
    cleanup = async () => {};
  if (kind === "sqlite") driver = new SQLiteDriver();
  else {
    const { PGlite } = await import("@electric-sql/pglite");
    const { PGLiteSocketServer } = await import("@electric-sql/pglite-socket");
    const { Pool } = await import("pg");
    const dir = await mkdtemp(join(tmpdir(), "ue-pg-")),
      db = await PGlite.create(),
      socket = new PGLiteSocketServer({
        db,
        host: "127.0.0.1",
        port: 0,
        maxConnections: 1,
      });
    await socket.start();
    const admin = new Pool({
      host: "127.0.0.1",
      port: Number(socket.getServerConn().split(":").pop()),
      database: "postgres",
      user: "postgres",
      max: 1,
    });
    driver = new PostgresDriver(admin);
    await assert.rejects(driver.validateRole(), { code: "unsafe_role" });
    await driver.migrate();
    await admin.query(
      "CREATE ROLE ue_app NOSUPERUSER NOBYPASSRLS; GRANT USAGE ON SCHEMA public TO ue_app; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ue_app; SET SESSION AUTHORIZATION ue_app",
    );
    await driver.validateRole();
    cleanup = async () => {
      await socket.stop();
      await db.close();
      await rm(dir, { recursive: true, force: true });
    };
  }
  const store = new Store(driver, codec(key), { clock: () => clock.now });
  if (kind === "sqlite") await store.initialize();
  await store.bootstrap("tenant-a", "Company A");
  await store.bootstrap("tenant-b", "Company B");
  const e = new Engine(store),
    root = await e.security.issue({
      tenant: "tenant-a",
      actor: "owner",
      grant: { actions: ["*"], businesses: "all" },
      expiresAt: clock.now + 86400000,
    }),
    other = await e.security.issue({
      tenant: "tenant-b",
      actor: "other",
      grant: { actions: ["*"], businesses: "all" },
      expiresAt: clock.now + 86400000,
    });
  const api = {
    store,
    e,
    token: root.token,
    other: other.token,
    clock,
    key,
    flows: new Workflows(e),
    care: new Care(e),
    close: async () => {
      await store.close();
      await cleanup();
    },
  };
  await e.create(root.token, "biz", "business-create", {
    type: "business",
    id: "biz",
    data: {
      name: "Synthetic business",
      location: "Test locality",
      identityConfirmed: true,
      identitySource: "synthetic fixture",
    },
  });
  return api;
}

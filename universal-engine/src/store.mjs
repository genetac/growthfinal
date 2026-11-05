import { DatabaseSync } from "node:sqlite";
import { chmodSync } from "node:fs";
import {
  EngineError,
  fail,
  id,
  int,
  uid,
  digest,
  json,
  scopeOf,
} from "./core.mjs";

export const TABLES = Object.freeze({
  ue_tenants: ["id", "name", "status", "epoch", "created_ms"],
  ue_tokens: [
    "tenant",
    "id",
    "hash",
    "actor",
    "grants",
    "expires_ms",
    "revoked",
  ],
  ue_entities: [
    "tenant",
    "business",
    "type",
    "id",
    "revision",
    "body",
    "updated_ms",
    "deleted",
  ],
  ue_commands: ["tenant", "id", "fingerprint", "result", "created_ms"],
  ue_events: [
    "tenant",
    "business",
    "id",
    "kind",
    "subject",
    "actor",
    "body",
    "created_ms",
  ],
  ue_jobs: [
    "tenant",
    "id",
    "business",
    "kind",
    "body",
    "state",
    "attempt",
    "available_ms",
    "lease_owner",
    "lease_until",
    "fence",
    "error",
  ],
});
const DDL = `
CREATE TABLE IF NOT EXISTS ue_schema(version INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS ue_tenants(id TEXT PRIMARY KEY,name TEXT NOT NULL,status TEXT NOT NULL,epoch INTEGER NOT NULL,created_ms BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS ue_tokens(tenant TEXT NOT NULL,id TEXT NOT NULL,hash TEXT NOT NULL,actor TEXT NOT NULL,grants TEXT NOT NULL,expires_ms BIGINT NOT NULL,revoked INTEGER NOT NULL,PRIMARY KEY(tenant,id));
CREATE TABLE IF NOT EXISTS ue_entities(tenant TEXT NOT NULL,business TEXT NOT NULL,type TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,updated_ms BIGINT NOT NULL,deleted INTEGER NOT NULL,PRIMARY KEY(tenant,business,type,id));
CREATE TABLE IF NOT EXISTS ue_commands(tenant TEXT NOT NULL,id TEXT NOT NULL,fingerprint TEXT NOT NULL,result TEXT NOT NULL,created_ms BIGINT NOT NULL,PRIMARY KEY(tenant,id));
CREATE TABLE IF NOT EXISTS ue_events(tenant TEXT NOT NULL,business TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL,subject TEXT NOT NULL,actor TEXT NOT NULL,body TEXT NOT NULL,created_ms BIGINT NOT NULL,PRIMARY KEY(tenant,id));
CREATE TABLE IF NOT EXISTS ue_jobs(tenant TEXT NOT NULL,id TEXT NOT NULL,business TEXT NOT NULL,kind TEXT NOT NULL,body TEXT NOT NULL,state TEXT NOT NULL,attempt INTEGER NOT NULL,available_ms BIGINT NOT NULL,lease_owner TEXT NOT NULL,lease_until BIGINT NOT NULL,fence INTEGER NOT NULL,error TEXT NOT NULL,PRIMARY KEY(tenant,id));
CREATE INDEX IF NOT EXISTS ue_entity_scope ON ue_entities(tenant,business,type,deleted,id);
CREATE INDEX IF NOT EXISTS ue_event_scope ON ue_events(tenant,business,created_ms,id);
CREATE INDEX IF NOT EXISTS ue_job_due ON ue_jobs(tenant,state,available_ms,lease_until);
INSERT INTO ue_schema(version) SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM ue_schema);`;

function check(step, result) {
  if (step.expect !== undefined) {
    const n =
      step.kind === "get"
        ? result
          ? 1
          : 0
        : step.kind === "all"
          ? result.length
          : result.changes;
    if (n !== step.expect)
      fail("conflict", "State or authorization changed", 409);
  }
}
export class SQLiteDriver {
  constructor(path = ":memory:") {
    this.db = new DatabaseSync(path);
    if (path !== ":memory:") chmodSync(path, 0o600);
    this.db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;",
    );
    this.kind = "sqlite";
  }
  async migrate() {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const exists = this.db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='ue_schema'",
        )
        .get();
      if (exists) {
        const versions = this.db.prepare("SELECT version FROM ue_schema").all();
        if (versions.length !== 1 || versions[0].version !== 1)
          fail(
            "unsupported_schema",
            "Unknown schema version; explicit migration review required",
            500,
          );
      }
      this.db.exec(DDL);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  _step(s, prior = []) {
    if (s.effect) {
      const r = s.effect(prior);
      if (r?.then) throw Error("SQLite batch effects must be synchronous");
      return r;
    }
    const params =
        typeof s.params === "function" ? s.params(prior) : (s.params ?? []),
      p = this.db.prepare(s.sql),
      r =
        s.kind === "get"
          ? p.get(...params)
          : s.kind === "all"
            ? p.all(...params)
            : p.run(...params);
    check(s, r);
    return r;
  }
  async read(tenant, step) {
    id(tenant);
    return this._step(step);
  }
  async batch(tenant, steps) {
    id(tenant);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const out = [];
      for (const s of steps) out.push(this._step(s, out));
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  async close() {
    this.db.close();
  }
}
const numbered = (sql) => {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
};
export class PostgresDriver {
  constructor(pool) {
    this.pool = pool;
    this.kind = "postgresql";
  }
  async migrate() {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const exists = await client.query(
        "SELECT to_regclass('ue_schema') AS name",
      );
      if (exists.rows[0].name) {
        const versions = await client.query("SELECT version FROM ue_schema");
        if (versions.rows.length !== 1 || versions.rows[0].version !== 1)
          fail(
            "unsupported_schema",
            "Unknown schema version; explicit migration review required",
            500,
          );
      }
      await client.query(DDL);
      for (const table of Object.keys(TABLES)) {
        const field = table === "ue_tenants" ? "id" : "tenant";
        await client.query(
          `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY; ALTER TABLE ${table} FORCE ROW LEVEL SECURITY; DROP POLICY IF EXISTS ue_tenant_scope ON ${table}; CREATE POLICY ue_tenant_scope ON ${table} USING (${field}=current_setting('ue.tenant',true)) WITH CHECK (${field}=current_setting('ue.tenant',true));`,
        );
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
  async validateRole() {
    const r = await this.pool.query(
      "SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname IN (current_user,session_user)",
    );
    if (
      !r.rows.length ||
      r.rows.some((role) => role.rolsuper || role.rolbypassrls)
    )
      fail(
        "unsafe_role",
        "Application role must not be superuser or bypass RLS",
        500,
      );
  }
  async _step(c, s, prior = []) {
    if (s.effect) {
      const r = s.effect(prior);
      if (r?.then) throw Error("Batch effects must be synchronous");
      return r;
    }
    const r = await c.query(
        numbered(s.sql),
        typeof s.params === "function" ? s.params(prior) : (s.params ?? []),
      ),
      v =
        s.kind === "get"
          ? r.rows[0]
          : s.kind === "all"
            ? r.rows
            : { changes: r.rowCount };
    check(s, v);
    return v;
  }
  async batch(tenant, steps) {
    id(tenant);
    const c = await this.pool.connect();
    try {
      await c.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
      await c.query("SELECT set_config('ue.tenant',$1,true)", [tenant]);
      const out = [];
      for (const s of steps) out.push(await this._step(c, s, out));
      await c.query("COMMIT");
      return out;
    } catch (e) {
      await c.query("ROLLBACK");
      if (e.code === "40001")
        fail(
          "conflict",
          "Concurrent transaction changed state; retry the same command",
          409,
        );
      throw e;
    } finally {
      c.release();
    }
  }
  async read(tenant, step) {
    return (await this.batch(tenant, [step]))[0];
  }
  async close() {
    await this.pool.end();
  }
}
const unique = (e) =>
  e.code === "23505" ||
  (e.code === "ERR_SQLITE_ERROR" && /UNIQUE constraint/.test(e.message));
export class Store {
  constructor(driver, codec, { clock = Date.now } = {}) {
    this.driver = driver;
    this.codec = codec;
    this.clock = clock;
  }
  async initialize() {
    await this.driver.migrate();
  }
  now() {
    return int(this.clock(), "clock");
  }
  async read(tenant, sql, params = [], kind = "get") {
    return this.driver.read(tenant, { kind, sql, params });
  }
  async tenant(tenant) {
    return this.read(tenant, "SELECT * FROM ue_tenants WHERE id=?", [tenant]);
  }
  async bootstrap(tenant, name) {
    id(tenant);
    await this.driver.batch(tenant, [
      {
        sql: "INSERT INTO ue_tenants VALUES(?,?,?,?,?)",
        params: [tenant, name, "active", 1, this.now()],
      },
    ]);
  }
  _scope(tenant, business, type, recordId) {
    return scopeOf(tenant, business, type, recordId);
  }
  /** Overwrites one record in place without a command or event row (worker heartbeats only). The session guard still
   * checks the tenant and the caller's token. Portable upsert: SQLite 3.24+ and PostgreSQL. */
  async touch(tenant, session, business, type, recordId, data) {
    id(business);
    id(type);
    id(recordId);
    const now = this.now(),
      body = this.codec.seal(this._scope(tenant, business, type, recordId), data);
    await this.driver.batch(tenant, [
      ...this.guard(tenant, session, true),
      {
        sql: "INSERT INTO ue_entities VALUES(?,?,?,?,1,?,?,0) ON CONFLICT(tenant,business,type,id) DO UPDATE SET revision=ue_entities.revision+1,body=excluded.body,updated_ms=excluded.updated_ms,deleted=0",
        params: [tenant, business, type, recordId, body, now],
      },
    ]);
  }
  async get(tenant, business, type, recordId, { includeDeleted = false } = {}) {
    [tenant, business, type, recordId].forEach((x) => id(x));
    const r = await this.read(
      tenant,
      "SELECT * FROM ue_entities WHERE tenant=? AND business=? AND type=? AND id=?",
      [tenant, business, type, recordId],
    );
    if (!r || (r.deleted && !includeDeleted)) return null;
    return {
      tenant,
      business,
      type,
      id: recordId,
      revision: Number(r.revision),
      updatedAt: Number(r.updated_ms),
      deleted: !!r.deleted,
      data: this.codec.open(
        this._scope(tenant, business, type, recordId),
        r.body,
      ),
    };
  }
  async list(tenant, business, type, { limit = 50, after = "" } = {}) {
    id(tenant);
    id(business);
    id(type);
    int(limit, "limit", 1, 200);
    if (after) id(after);
    const rows = await this.read(
      tenant,
      "SELECT * FROM ue_entities WHERE tenant=? AND business=? AND type=? AND deleted=0 AND id>? ORDER BY id LIMIT ?",
      [tenant, business, type, after, limit + 1],
      "all",
    );
    return {
      items: rows.slice(0, limit).map((r) => ({
        tenant,
        business,
        type,
        id: r.id,
        revision: Number(r.revision),
        updatedAt: Number(r.updated_ms),
        data: this.codec.open(
          this._scope(tenant, business, type, r.id),
          r.body,
        ),
      })),
      next: rows.length > limit ? rows[limit - 1].id : null,
    };
  }
  async token(tenant, tokenId) {
    return this.read(
      tenant,
      "SELECT * FROM ue_tokens WHERE tenant=? AND id=?",
      [tenant, tokenId],
    );
  }
  guard(tenant, session, write = true) {
    const out = [
      write
        ? {
            sql: "UPDATE ue_tenants SET epoch=epoch WHERE id=? AND status='active'",
            params: [tenant],
            expect: 1,
          }
        : {
            kind: "get",
            sql: "SELECT id FROM ue_tenants WHERE id=?",
            params: [tenant],
            expect: 1,
          },
    ];
    if (session)
      out.push({
        kind: "get",
        sql: "SELECT id FROM ue_tokens WHERE tenant=? AND id=? AND revoked=0 AND expires_ms>?",
        params: [tenant, session.tokenId, this.now()],
        expect: 1,
      });
    return out;
  }
  async commit({
    session,
    key,
    operation,
    input,
    business,
    changes = [],
    events = [],
    jobs = [],
    controlSteps = [],
    allowFrozen = false,
    result,
  }) {
    const tenant = session.tenant;
    id(key, "command key");
    id(business);
    const now = this.now(),
      fingerprint = this.codec.sign({
        actor: session.actor,
        operation,
        input,
        business,
      });
    const prior = await this.read(
      tenant,
      "SELECT * FROM ue_commands WHERE tenant=? AND id=?",
      [tenant, key],
    );
    const replay = async (row) => {
      await this.driver.batch(tenant, this.guard(tenant, session, false));
      if (row.fingerprint !== fingerprint)
        fail(
          "idempotency_conflict",
          "Command key already used for a different request",
          409,
        );
      return this.codec.open(`command:${tenant}:${key}`, row.result);
    };
    if (prior) return replay(prior);
    const steps = this.guard(tenant, session, !allowFrozen);
    steps.push({
      sql: "INSERT INTO ue_commands VALUES(?,?,?,?,?)",
      params: [
        tenant,
        key,
        fingerprint,
        this.codec.seal(`command:${tenant}:${key}`, result),
        now,
      ],
    });
    for (const c of changes) {
      id(c.type);
      id(c.id);
      const scope = this._scope(tenant, business, c.type, c.id),
        body = this.codec.seal(scope, c.data);
      if (c.expected === 0)
        steps.push({
          sql: "INSERT INTO ue_entities VALUES(?,?,?,?,?,?,?,0)",
          params: [tenant, business, c.type, c.id, 1, body, now],
        });
      else {
        int(c.expected, "expected revision", 1);
        steps.push({
          sql: "UPDATE ue_entities SET revision=revision+1,body=?,updated_ms=?,deleted=? WHERE tenant=? AND business=? AND type=? AND id=? AND revision=? AND deleted=0",
          params: [
            body,
            now,
            c.deleted ? 1 : 0,
            tenant,
            business,
            c.type,
            c.id,
            c.expected,
          ],
          expect: 1,
        });
      }
    }
    for (const e of events) {
      const eid = e.id ?? uid();
      steps.push({
        sql: "INSERT INTO ue_events VALUES(?,?,?,?,?,?,?,?)",
        params: [
          tenant,
          business,
          eid,
          id(e.kind),
          id(e.subject),
          session.actor,
          this.codec.seal(`event:${tenant}:${eid}`, e.data ?? {}),
          now,
        ],
      });
    }
    for (const j of jobs) {
      id(j.id);
      steps.push({
        sql: "INSERT INTO ue_jobs VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        params: [
          tenant,
          j.id,
          business,
          id(j.kind),
          this.codec.seal(`job:${tenant}:${j.id}`, j.data),
          "pending",
          0,
          j.availableAt ?? now,
          "",
          0,
          0,
          "",
        ],
      });
    }
    for (const change of changes) {
      const refs = [];
      for (const field of [
        "contact",
        "owner",
        "subject",
        "source",
        "target",
        "evidence",
        "records",
      ]) {
        const value = change.data[field];
        for (const candidate of Array.isArray(value) ? value : [value])
          if (
            candidate &&
            typeof candidate === "object" &&
            typeof candidate.type === "string" &&
            typeof candidate.id === "string"
          )
            refs.push({ ...candidate, business });
      }
      const implicit =
        {
          "workflow-run": { definition: "workflow-definition" },
          change: { run: "workflow-run" },
          "check-result": { check: "check", evidence: "evidence" },
          finding: { check: "check" },
          check: { lastObservation: "check-result" },
          resource: { connection: "connection" },
          binding: { resource: "resource" },
          usage: { resource: "resource" },
        }[change.type] ?? {};
      for (const [field, type] of Object.entries(implicit))
        if (change.data[field])
          refs.push({ type, id: change.data[field], business });
      if (change.type === "connection" && change.data.secretRef)
        refs.push({
          type: "secret",
          id: change.data.secretRef,
          business: "system",
        });
      if (change.type === "blob" && change.data.storage?.binding)
        refs.push({
          type: "binding",
          id: change.data.storage.binding,
          business,
        });
      for (const reference of refs) {
        id(reference.type);
        id(reference.id);
        steps.push({
          kind: "get",
          sql: "SELECT id FROM ue_entities WHERE tenant=? AND business=? AND type=? AND id=? AND deleted=0",
          params: [tenant, reference.business, reference.type, reference.id],
          expect: 1,
        });
      }
    }
    steps.push(...controlSteps);
    try {
      await this.driver.batch(tenant, steps);
    } catch (e) {
      if (unique(e)) {
        const row = await this.read(
          tenant,
          "SELECT * FROM ue_commands WHERE tenant=? AND id=?",
          [tenant, key],
        );
        if (row) return replay(row);
        fail("conflict", "Record already exists", 409);
      }
      throw e;
    }
    return result;
  }
  async audit(tenant, business, { after = 0, limit = 100 } = {}) {
    int(after);
    int(limit, "limit", 1, 200);
    const rows = await this.read(
      tenant,
      "SELECT * FROM ue_events WHERE tenant=? AND business=? AND created_ms>=? ORDER BY created_ms,id LIMIT ?",
      [tenant, business, after, limit + 1],
      "all",
    );
    return {
      items: rows.slice(0, limit).map((r) => ({
        id: r.id,
        kind: r.kind,
        subject: r.subject,
        actor: r.actor,
        createdAt: Number(r.created_ms),
        data: this.codec.open(`event:${tenant}:${r.id}`, r.body),
      })),
      truncated: rows.length > limit,
    };
  }
  async claim(tenant, worker, { leaseMs = 30000, kinds = [] } = {}) {
    if ((await this.tenant(tenant))?.status !== "active") return null;
    id(worker);
    int(leaseMs, "lease", 100, 300000);
    kinds.forEach((x) => id(x));
    const now = this.now();
    const kindFilter = kinds.length
      ? " AND kind IN (" + kinds.map(() => "?").join(",") + ")"
      : "";
    const rows = await this.read(
      tenant,
      "SELECT * FROM ue_jobs WHERE tenant=? AND ((state='pending' AND available_ms<=?) OR (state='running' AND lease_until<=?))" +
        kindFilter +
        " ORDER BY available_ms,id LIMIT 200",
      [tenant, now, now, ...kinds],
      "all",
    );
    for (const r of rows) {
      if (kinds.length && !kinds.includes(r.kind)) continue;
      try {
        await this.driver.batch(tenant, [
          ...this.guard(tenant, null),
          {
            sql: "UPDATE ue_jobs SET state='running',attempt=attempt+1,lease_owner=?,lease_until=?,fence=fence+1 WHERE tenant=? AND id=? AND fence=? AND ((state='pending' AND available_ms<=?) OR (state='running' AND lease_until<=?))",
            params: [worker, now + leaseMs, tenant, r.id, r.fence, now, now],
            expect: 1,
          },
        ]);
        return {
          tenant,
          id: r.id,
          business: r.business,
          kind: r.kind,
          data: this.codec.open(`job:${tenant}:${r.id}`, r.body),
          attempt: Number(r.attempt) + 1,
          fence: Number(r.fence) + 1,
          worker,
          leaseUntil: now + leaseMs,
        };
      } catch (e) {
        if (e.code !== "conflict") throw e;
      }
    }
    return null;
  }
  async finish(job, { state = "done", retryAt = this.now(), error = "" } = {}) {
    if (!["done", "pending", "dead", "uncertain"].includes(state))
      fail("invalid_input", "Invalid job result");
    await this.driver.batch(job.tenant, [
      {
        sql: "UPDATE ue_jobs SET state=?,available_ms=?,lease_owner=?,lease_until=0,error=? WHERE tenant=? AND id=? AND state='running' AND fence=? AND lease_owner=? AND lease_until>?",
        params: [
          state,
          retryAt,
          "",
          String(error).slice(0, 300),
          job.tenant,
          job.id,
          job.fence,
          job.worker,
          this.now(),
        ],
        expect: 1,
      },
    ]);
  }
  async snapshot(tenant) {
    const steps = Object.entries(TABLES).map(([table, cols]) => ({
      kind: "all",
      sql: `SELECT ${cols.join(",")} FROM ${table} WHERE ${table === "ue_tenants" ? "id" : "tenant"}=? ORDER BY ${cols.filter((c) => ["id", "business", "type"].includes(c)).join(",") || "tenant"}`,
      params: [tenant],
    }));
    const rows = await this.driver.batch(tenant, steps);
    return Object.fromEntries(Object.keys(TABLES).map((t, i) => [t, rows[i]]));
  }
  async close() {
    await this.driver.close();
  }
}

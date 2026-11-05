import { Pool } from "pg";
import { Socket } from "node:net";
import { fail, id, str, int, fields, digest, httpsUrl } from "./core.mjs";
import { R2Objects } from "./r2.mjs";
import { NetworkPolicy } from "./network.mjs";
const CAPABILITIES = {
  postgresql: ["relational.health", "relational.discover"],
  r2: ["object.read", "object.write", "object.delete"],
};
export class Integrations {
  constructor(
    engine,
    { allowedHosts = [], allowLoopbackForTests = false, factories = {} } = {},
  ) {
    this.e = engine;
    this.policy = new NetworkPolicy({
      allowHosts: allowedHosts,
      allowLoopbackForTests,
    });
    this.factories = factories;
  }
  catalog() {
    return Object.entries(CAPABILITIES).map(([id, operations]) => ({
      id,
      operations,
      provisioning: false,
      accountDiscovery: false,
      billingApi: false,
    }));
  }
  async connect(
    token,
    business,
    key,
    { id: connectionId, provider, secretRef, ownership, configuration },
  ) {
    id(connectionId);
    id(secretRef);
    if (
      !Object.hasOwn(CAPABILITIES, provider) ||
      !["managed", "customer"].includes(ownership)
    )
      fail("invalid_input", "Unsupported provider or ownership");
    if (provider === "r2") {
      fields(
        configuration,
        ["accountId", "bucket", "jurisdiction"],
        ["accountId", "bucket"],
      );
      if (!/^[a-f0-9]{32}$/.test(configuration.accountId))
        fail("invalid_input");
    } else
      fields(configuration, ["host", "port", "database"], ["host", "database"]);
    return this.e.execute(
      token,
      "connection.create",
      business,
      key,
      { id: connectionId, provider, secretRef, ownership, configuration },
      async (s) => {
        await this.e.vault.resolve(s.tenant, secretRef);
        return {
          changes: [
            {
              type: "connection",
              id: connectionId,
              expected: 0,
              data: {
                provider,
                secretRef,
                ownership,
                configuration,
                status: "untested",
                testedAt: null,
              },
            },
          ],
          events: [{ kind: "connection.registered", subject: connectionId }],
          result: { id: connectionId, status: "untested" },
        };
      },
    );
  }
  async adapter(session, business, connectionId) {
    const c = await this.e.required(
        session,
        business,
        "connection",
        connectionId,
      ),
      credentials = JSON.parse(
        await this.e.vault.resolve(session.tenant, c.data.secretRef),
      );
    if (this.factories[c.data.provider])
      return this.factories[c.data.provider](c.data, credentials);
    if (c.data.provider === "r2")
      return new R2Objects({ ...c.data.configuration, ...credentials });
    const cfg = c.data.configuration;
    const u = new URL(`https://${cfg.host}:${cfg.port ?? 5432}`);
    const pinned = (await this.policy.resolve(u)).pinned;
    const stream = () => {
      const socket = new Socket();
      const connect = socket.connect;
      socket.connect = function (port) {
        return connect.call(this, {
          port,
          host: pinned.address,
          family: pinned.family,
        });
      };
      return socket;
    };
    const pool = new Pool({
      stream,
      host: cfg.host,
      port: cfg.port ?? 5432,
      database: cfg.database,
      user: str(credentials.user),
      password: str(credentials.password),
      ssl: { rejectUnauthorized: true, servername: cfg.host },
      max: 1,
      connectionTimeoutMillis: 10000,
      query_timeout: 10000,
    });
    return {
      health: async () => {
        try {
          const r = await pool.query(
            "SELECT current_database() AS database,current_user AS actor",
          );
          const schemas = await pool.query(
            "SELECT schema_name FROM information_schema.schemata WHERE schema_name NOT LIKE 'pg_%' AND schema_name<>'information_schema' ORDER BY schema_name",
          );
          return {
            healthy: true,
            database: r.rows[0].database,
            schemas: schemas.rows.map((x) => x.schema_name),
            capabilities: CAPABILITIES.postgresql,
            discovery: "database schemas visible to the granted role only",
          };
        } finally {
          await pool.end();
        }
      },
    };
  }
  async probe(token, business, key, { connection }) {
    const s = await this.e.session(token, "connection.probe", business),
      adapter = await this.adapter(s, business, connection);
    let health;
    try {
      health = await adapter.health();
    } catch (e) {
      health = { healthy: false, reason: e.code ?? "connection_failed" };
    }
    return this.e.execute(
      token,
      "connection.probe",
      business,
      key,
      { connection, probeId: key },
      async (current) => {
        const row = await this.e.required(
          current,
          business,
          "connection",
          connection,
        );
        return {
          changes: [
            {
              type: "connection",
              id: connection,
              expected: row.revision,
              data: {
                ...row.data,
                status: health.healthy ? "verified" : "failed",
                testedAt: this.e.store.now(),
                health,
              },
            },
          ],
          events: [
            {
              kind: "connection.probed",
              subject: connection,
              data: { healthy: health.healthy },
            },
          ],
          result: { connection, ...health },
        };
      },
    );
  }
  async resource(
    token,
    business,
    key,
    { id: resourceId, connection, kind, namespace },
  ) {
    id(resourceId);
    str(namespace, "namespace", 256);
    if (!["relational", "object"].includes(kind)) fail("invalid_input");
    return this.e.execute(
      token,
      "resource.register",
      business,
      key,
      { id: resourceId, connection, kind, namespace },
      async (s) => {
        const c = await this.e.required(s, business, "connection", connection);
        if (
          c.data.status !== "verified" ||
          this.e.store.now() - c.data.testedAt > 1800000 ||
          (kind === "object" && c.data.provider !== "r2") ||
          (kind === "relational" && c.data.provider !== "postgresql")
        )
          fail(
            "connection_unverified",
            "Recent matching connection verification required",
            409,
          );
        if (
          (kind === "object" && namespace !== c.data.configuration.bucket) ||
          (kind === "relational" && namespace !== c.data.configuration.database)
        )
          fail("invalid_input", "Namespace must match verified connection");
        return {
          changes: [
            {
              type: "resource",
              id: resourceId,
              expected: 0,
              data: {
                connection,
                kind,
                namespace,
                ownership: c.data.ownership,
              },
            },
          ],
          events: [{ kind: "resource.registered", subject: resourceId }],
          result: { id: resourceId },
        };
      },
    );
  }
  async bind(
    token,
    business,
    key,
    { id: bindingId, application, domain, resource },
  ) {
    id(bindingId);
    id(application);
    id(domain);
    return this.e.execute(
      token,
      "binding.create",
      business,
      key,
      { id: bindingId, application, domain, resource },
      async (s) => {
        await this.e.required(s, business, "resource", resource);
        return {
          changes: [
            {
              type: "binding",
              id: bindingId,
              expected: 0,
              data: { application, domain, resource, active: true, version: 1 },
            },
          ],
          events: [{ kind: "binding.created", subject: bindingId }],
          result: { id: bindingId, version: 1 },
        };
      },
    );
  }
  async route(token, business, bindingId) {
    const s = await this.e.session(token, "binding.read", business),
      b = await this.e.required(s, business, "binding", bindingId);
    if (!b.data.active) fail("binding_unavailable", "Binding disabled", 503);
    const resource = await this.e.required(
        s,
        business,
        "resource",
        b.data.resource,
      ),
      connection = await this.e.required(
        s,
        business,
        "connection",
        resource.data.connection,
      );
    return {
      binding: b.id,
      version: b.data.version,
      resource: resource.id,
      kind: resource.data.kind,
      connection: connection.id,
      status: connection.data.status,
      fallback: false,
    };
  }
  async usage(
    token,
    business,
    key,
    {
      id: usageId,
      resource,
      application,
      quantity,
      unit,
      classification,
      observedAt,
      costMinor,
      currency,
      source,
    },
  ) {
    id(usageId);
    id(application);
    str(unit);
    str(source);
    if (
      !/^\d{1,60}$/.test(String(quantity)) ||
      (costMinor !== undefined && !/^\d{1,60}$/.test(String(costMinor))) ||
      (costMinor !== undefined && !/^[A-Z]{3}$/.test(currency ?? "")) ||
      !["measured", "estimated", "provider-invoice"].includes(classification)
    )
      fail("invalid_input", "Invalid usage");
    int(observedAt, "observedAt", 0, this.e.store.now());
    const input = {
      id: usageId,
      resource,
      application,
      quantity: String(quantity),
      unit,
      classification,
      observedAt,
      ...(costMinor !== undefined
        ? { costMinor: String(costMinor), currency }
        : {}),
      source,
    };
    return this.e.execute(
      token,
      "usage.record",
      business,
      key,
      input,
      async (s) => {
        await this.e.required(s, business, "resource", resource);
        return {
          changes: [{ type: "usage", id: usageId, expected: 0, data: input }],
          events: [
            {
              kind: "usage.recorded",
              subject: usageId,
              data: { classification },
            },
          ],
          result: { id: usageId },
        };
      },
    );
  }
}

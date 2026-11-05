import { calculate, usageReport } from "./analytics.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { uid, fields, fail, safeError, id } from "./core.mjs";
const web = fileURLToPath(new URL("../web/", import.meta.url));
export function createService({
  engine,
  workflows,
  care,
  integrations,
  intelligence,
  assets,
  maintenance,
  telemetry,
  catalog,
  applications,
  bridge = null,
  expansion = null,
  config = null,
  allowedOrigins = [],
}) {
  const commands = {
    "application.create": (t, b, k, i) => {
      if (!applications) fail("unsupported");
      fields(i, ["binding", "record"], ["binding", "record"]);
      return applications.createRecord(t, b, i.binding, k, i.record);
    },
    "calculation.preview": async (t, b, k, i) => {
      await engine.session(t, "calculation.preview", b);
      fields(i, ["id", "inputs"], ["id", "inputs"]);
      return calculate(i.id, i.inputs);
    },
    "catalog.select": (t, b, k, i) => catalog.select(t, b, k, i),
    "data.create": (t, b, k, i) => engine.create(t, b, k, i),
    "data.update": (t, b, k, i) => engine.update(t, b, k, i),
    "relation.create": (t, b, k, i) => engine.relate(t, b, k, i),
    "workflow.define": (t, b, k, i) => workflows.define(t, b, k, i),
    "workflow.start": (t, b, k, i) => workflows.start(t, b, k, i),
    "workflow.propose": (t, b, k, i) => workflows.propose(t, b, k, i),
    "workflow.approve": (t, b, k, i) => workflows.approve(t, b, k, i),
    "workflow.execute": (t, b, k, i) => workflows.execute(t, b, k, i),
    "care.define": (t, b, k, i) => care.define(t, b, k, i),
    "care.observe": (t, b, k, i) => care.observe(t, b, k, i),
    "care.close": (t, b, k, i) => care.close(t, b, k, i),
    "care.schedule": (t, b, k, i) => care.schedule(t, b, k, i),
    "connection.create": (t, b, k, i) => integrations.connect(t, b, k, i),
    "connection.probe": (t, b, k, i) => integrations.probe(t, b, k, i),
    "resource.register": (t, b, k, i) => integrations.resource(t, b, k, i),
    "binding.create": (t, b, k, i) => integrations.bind(t, b, k, i),
    "usage.record": (t, b, k, i) => integrations.usage(t, b, k, i),
    "intelligence.prompt": (t, b, k, i) => intelligence.prompt(t, b, k, i),
    "intelligence.budget": (t, b, k, i) => intelligence.budget(t, b, k, i),
    "intelligence.run": (t, b, k, i) => intelligence.run(t, b, k, i),
    "privacy.request": (t, b, k, i) => maintenance.requestErasure(t, b, k, i),
    "privacy.approve": (t, b, k, i) => maintenance.approveErasure(t, b, k, i),
    "privacy.execute": (t, b, k, i) => maintenance.executeErasure(t, b, k, i),
    "secret.put": async (t, b, k, i) => {
      if (b !== "system")
        fail("forbidden", "Secrets are tenant administration", 403);
      fields(i, ["id", "value"], ["id", "value"]);
      const s = await engine.session(t, "secret.put", b);
      return engine.vault.put(s, k, i.id, i.value);
    },
    "auth.issue": async (t, b, k, i) => {
      if (b !== "system") fail("forbidden");
      const parent = await engine.session(t, "auth.issue", b);
      fields(
        i,
        ["actor", "grant", "expiresAt"],
        ["actor", "grant", "expiresAt"],
      );
      return engine.security.issueCommand(engine, t, k, i);
    },
    "auth.revoke": async (t, b, k, i) => {
      if (b !== "system") fail("forbidden");
      fields(i, ["tokenId"], ["tokenId"]);
      return engine.security.revokeCommand(engine, t, k, i);
    },
  };
  if (bridge) {
    commands["bridge.event"] = (t, b, k, i) => bridge.ingest(t, b, k, i);
    commands["alert.acknowledge"] = (t, b, k, i) => bridge.acknowledge(t, b, k, i);
    commands["alert.resolve"] = (t, b, k, i) => bridge.resolve(t, b, k, i);
    commands["alert.configure"] = (t, b, k, i) => bridge.configure(t, b, k, i);
    commands["installation.register"] = (t, b, k, i) => bridge.installations.register(t, b, k, i);
    commands["installation.rotate"] = (t, b, k, i) => bridge.installations.rotate(t, b, k, i);
    commands["installation.revoke"] = (t, b, k, i) => bridge.installations.revoke(t, b, k, i);
    // Not idempotent by key: a heartbeat overwrites the worker's record in place.
    commands["worker.heartbeat"] = (t, b, k, i) => {
      if (b !== "system") fail("forbidden", "Heartbeats are recorded on the system business", 403);
      fields(i, ["worker", "kinds"], ["worker", "kinds"]);
      return bridge.heartbeats.beat(t, i);
    };
  }
  if (expansion)
    commands["expansion.execute"] = (t, b, k, i) =>
      expansion.execute(t, b, k, i);
  const server = createServer(async (req, res) => {
    const requestId = uid();
    res.setHeader("X-Request-ID", requestId);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
    const send = (status, body) => {
      res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify(body));
    };
    try {
      const u = new URL(req.url, "http://localhost");
      if (
        req.method === "GET" &&
        ["/", "/app.js", "/style.css"].includes(u.pathname)
      ) {
        const f = u.pathname === "/" ? "index.html" : u.pathname.slice(1);
        res.setHeader(
          "content-type",
          f.endsWith(".html")
            ? "text/html; charset=utf-8"
            : f.endsWith(".js")
              ? "text/javascript; charset=utf-8"
              : "text/css; charset=utf-8",
        );
        res.end(await readFile(web + f));
        return;
      }
      if (req.method === "GET" && u.pathname === "/health") {
        // Public liveness for uptime monitors: the API, and whether a worker is beating (alerts depend on it).
        let worker = {};
        if (bridge && config?.tenant)
          try {
            worker = await bridge.heartbeats.status(config.tenant);
          } catch {
            worker = { worker: "unknown" };
          }
        send(200, {
          status: "alive",
          readiness: "review-candidate",
          independentApproval: "pending",
          ...worker,
        });
        return;
      }
      const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "");
      if (!match) fail("unauthorized", "Bearer token required", 401);
      const token = match[1];
      const business = u.searchParams.get("business");
      if (req.method === "GET") {
        if (u.pathname === "/v1/catalog") {
          await engine.security.authenticate(token, "data.read");
          send(200, {
            ...(catalog ? catalog.describe() : {}),
            schemas: engine.schemas.list(),
            providers: integrations.catalog(),
            status: "local review candidate; no production approval",
          });
          return;
        }
        if (u.pathname === "/v1/entities") {
          send(
            200,
            await engine.list(token, business, u.searchParams.get("type"), {
              limit: Number(u.searchParams.get("limit") ?? 50),
              after: u.searchParams.get("after") ?? "",
            }),
          );
          return;
        }
        if (u.pathname === "/v1/bound-record") {
          if (!applications) fail("unsupported");
          send(
            200,
            await applications.readRecord(
              token,
              business,
              u.searchParams.get("binding"),
              u.searchParams.get("type"),
              u.searchParams.get("id"),
            ),
          );
          return;
        }
        if (u.pathname === "/v1/entity") {
          send(
            200,
            await engine.get(
              token,
              business,
              u.searchParams.get("type"),
              u.searchParams.get("id"),
            ),
          );
          return;
        }
        if (u.pathname === "/v1/alerts") {
          if (!bridge) fail("unsupported");
          send(
            200,
            await bridge.alerts(token, business, {
              state: u.searchParams.get("state") ?? undefined,
            }),
          );
          return;
        }
        if (u.pathname === "/v1/installations") {
          if (!bridge) fail("unsupported");
          send(200, await bridge.installations.list(token, business));
          return;
        }
        if (u.pathname === "/v1/health") {
          if (!bridge) fail("unsupported");
          send(200, await bridge.healthView(token, business));
          return;
        }
        if (u.pathname === "/v1/alert-route") {
          if (!bridge) fail("unsupported");
          send(200, await bridge.route(token, business));
          return;
        }
        if (u.pathname === "/v1/audit") {
          send(200, await engine.audit(token, business, { limit: 100 }));
          return;
        }
        if (u.pathname === "/v1/care") {
          send(
            200,
            await care.status(token, business, u.searchParams.get("check")),
          );
          return;
        }
        if (u.pathname === "/v1/context") {
          send(
            200,
            await intelligence.context(token, business, {
              query: u.searchParams.get("query"),
            }),
          );
          return;
        }
        if (u.pathname === "/v1/usage") {
          send(200, await usageReport(engine, token, business));
          return;
        }
        if (u.pathname === "/v1/assets") {
          const asset =
            u.searchParams.get("binding") && applications
              ? await applications.getAsset(
                  token,
                  business,
                  u.searchParams.get("binding"),
                  u.searchParams.get("id"),
                )
              : await assets.get(token, business, u.searchParams.get("id"));
          res.setHeader("content-type", "application/octet-stream");
          res.setHeader(
            "content-disposition",
            "attachment; filename=asset.bin",
          );
          res.end(asset.bytes);
          return;
        }
        if (u.pathname === "/v1/export") {
          send(200, await engine.exportBusiness(token, business));
          return;
        }
        if (u.pathname === "/v1/backup") {
          send(200, await maintenance.backup(token));
          return;
        }
      }
      if (req.method === "POST" && u.pathname === "/v1/assets") {
        const origin = req.headers.origin;
        if (origin && !allowedOrigins.includes(origin))
          fail("origin_denied", "Origin not allowed", 403);
        const biz = req.headers["x-ue-business"];
        await engine.session(token, "asset.write", biz);
        let length = 0;
        const chunks = [];
        for await (const chunk of req) {
          length += chunk.length;
          if (length > 8 * 1024 * 1024)
            fail("too_large", "Maximum asset size is 8 MiB", 413);
          chunks.push(chunk);
        }
        send(
          200,
          await (
            req.headers["x-ue-binding-id"] && applications
              ? applications.putAsset.bind(
                  applications,
                  token,
                  biz,
                  req.headers["x-ue-binding-id"],
                  req.headers["x-ue-command-key"],
                )
              : assets.put.bind(
                  assets,
                  token,
                  biz,
                  req.headers["x-ue-command-key"],
                )
          )({
            id: req.headers["x-ue-asset-id"],
            name: req.headers["x-ue-asset-name"],
            contentType: String(
              req.headers["content-type"] ?? "application/octet-stream",
            ),
            bytes: Buffer.concat(chunks),
          }),
        );
        return;
      }
      if (req.method === "POST" && u.pathname === "/v1/command") {
        const origin = req.headers.origin;
        if (origin && !allowedOrigins.includes(origin))
          fail("origin_denied", "Origin not allowed", 403);
        if (
          !String(req.headers["content-type"] ?? "").startsWith(
            "application/json",
          )
        )
          fail("invalid_content_type", "JSON required", 415);
        let length = 0;
        const chunks = [];
        for await (const c of req) {
          length += c.length;
          if (length > 300000) fail("too_large", "Command too large", 413);
          chunks.push(c);
        }
        let body;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString());
        } catch {
          fail("invalid_json", "Malformed JSON");
        }
        fields(
          body,
          ["business", "operation", "key", "input"],
          ["business", "operation", "key", "input"],
        );
        id(body.business);
        id(body.key);
        if (!Object.hasOwn(commands, body.operation))
          fail("unsupported", "Unsupported operation", 404);
        const call = () =>
          commands[body.operation](token, body.business, body.key, body.input);
        const result = telemetry
          ? await telemetry.run("http", "command", call)
          : await call();
        send(200, result);
        return;
      }
      fail("not_found", "Route unavailable", 404);
    } catch (e) {
      if (!res.headersSent)
        send(e.status ?? 500, { error: safeError(e), requestId });
      else res.destroy();
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.maxHeadersCount = 50;
  return server;
}

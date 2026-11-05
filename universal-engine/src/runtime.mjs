import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { resolve, join } from "node:path";
import { Pool } from "pg";
import { codec, fail, id } from "./core.mjs";
import { Store, SQLiteDriver, PostgresDriver } from "./store.mjs";
import { Engine, Workflows } from "./engine.mjs";
import { Care } from "./care.mjs";
import { LocalObjects, Assets } from "./assets.mjs";
import { Intelligence } from "./intelligence.mjs";
import { Integrations } from "./integrations.mjs";
import { ErasureJournal, Maintenance } from "./maintenance.mjs";
import { Catalog } from "./catalog.mjs";
import { Applications } from "./applications.mjs";
import { Telemetry } from "./observe.mjs";
import { Bridge } from "./bridge.mjs";
import nodemailer from "nodemailer";
import { NetworkPolicy } from "./network.mjs";
export async function privateRead(path) {
  const info = await stat(path);
  if (process.platform !== "win32" && info.mode & 0o077)
    fail("unsafe_permissions", "Private files must have mode 0600", 500);
  return readFile(path, "utf8");
}
export async function openRuntime(directory, { migrate = false } = {}) {
  directory = resolve(directory);
  const config = JSON.parse(
      await privateRead(join(directory, "configuration.json")),
    ),
    keys = JSON.parse(await privateRead(join(directory, "keys.json")));
  if (
    !/^[a-f0-9]{64}$/.test(keys.dataKey ?? "") ||
    !/^[a-f0-9]{64}$/.test(keys.journalKey ?? "")
  )
    throw Error("Invalid private key file");
  if (!["sqlite", "postgresql"].includes(config.database))
    fail("unsupported", "Unknown database profile", 500);
  let driver;
  if (config.database === "postgresql") {
    const secret = JSON.parse(
        await privateRead(resolve(directory, config.postgresCredentialsFile)),
      ),
      host = secret.host;
    const local =
      config.allowPlaintextLoopback === true &&
      ["127.0.0.1", "::1", "localhost"].includes(host);
    const pool = new Pool({
      ...secret,
      ssl: local ? false : { rejectUnauthorized: true },
      max: config.maxConnections ?? 4,
      connectionTimeoutMillis: 10000,
      query_timeout: 15000,
    });
    driver = new PostgresDriver(pool);
    if (migrate) await driver.migrate();
    await driver.validateRole();
  } else {
    driver = new SQLiteDriver(join(directory, "engine.sqlite"));
    await driver.migrate();
  }
  const store = new Store(driver, codec(Buffer.from(keys.dataKey, "hex"))),
    engine = new Engine(store),
    objects = new LocalObjects(join(directory, "objects")),
    maintenance = new Maintenance(engine, {
      objects,
      journal: new ErasureJournal(
        join(directory, "erasures.log"),
        codec(Buffer.from(keys.journalKey, "hex")),
      ),
    });
  await maintenance.recover(config.tenant);
  const alertEmail = config.alertEmail ? await alertMailer(directory, config.alertEmail) : null;
  const alertWebhooks = await webhookTargets(directory, config);
  const integrations = new Integrations(engine, {
    allowedHosts: config.allowedProviderHosts ?? [],
  });
  return {
    directory,
    config,
    store,
    engine,
    objects,
    maintenance,
    workflows: new Workflows(engine),
    care: new Care(engine),
    assets: new Assets(engine, objects),
    integrations,
    applications: new Applications(engine, integrations, {
      primaryResourceId: config.primaryResourceId,
    }),
    intelligence: new Intelligence(engine),
    catalog: new Catalog(engine),
    bridge: new Bridge(engine, { webhookTargets: alertWebhooks.public, health: healthThresholds(config.health) }),
    alertEmail,
    alertWebhooks,
    telemetry: new Telemetry(),
    close: () => store.close(),
  };
}
/** Optional health-view thresholds from configuration.json "health" (whole minutes or hours, each within a sane range). */
export function healthThresholds(h = {}) {
  const limits = { reportStaleMinutes: [5, 10080], backlogMinutes: [5, 10080], careCheckHours: [1, 720], jobOverdueMinutes: [1, 1440], resourceStaleHours: [1, 720], workerStaleMinutes: [1, 1440] };
  const out = {};
  for (const [k, v] of Object.entries(h ?? {})) {
    if (!limits[k]) fail("invalid_configuration", `Unknown health setting ${k}`, 500);
    if (!Number.isSafeInteger(v) || v < limits[k][0] || v > limits[k][1]) fail("invalid_configuration", `health.${k} is out of range`, 500);
    out[k] = v;
  }
  return out;
}
/** Operator-defined webhook targets for alerts: { id: { url, secretFile, businesses: [..] | "all", label } }. URLs must
 * be https on allowlisted public hosts (loopback http only with allowLoopbackWebhooks for tests); each signing secret
 * lives in a private file { "secret": "...at least 32 characters..." }. Businesses only ever see the id and label. */
export async function webhookTargets(directory, config) {
  const targets = {},
    pub = {},
    hosts = [];
  for (const [tid, t] of Object.entries(config.alertWebhooks ?? {})) {
    id(tid, "webhook target");
    const u = new URL(String(t.url));
    if (u.username || u.password || u.hash) fail("invalid_configuration", "Webhook URLs carry no credentials or fragments", 500);
    if (t.businesses !== "all" && (!Array.isArray(t.businesses) || !t.businesses.length))
      fail("invalid_configuration", "Each webhook target names its businesses", 500);
    if (Array.isArray(t.businesses)) t.businesses.forEach((b) => id(b, "business"));
    const secret = JSON.parse(await privateRead(resolve(directory, String(t.secretFile)))).secret;
    if (typeof secret !== "string" || secret.length < 32) fail("invalid_configuration", "Webhook secrets need at least 32 characters", 500);
    targets[tid] = { url: u.href, secret, businesses: t.businesses };
    pub[tid] = { businesses: t.businesses, label: typeof t.label === "string" ? t.label.slice(0, 80) : tid };
    hosts.push(u.hostname.replace(/^\[|\]$/g, ""));
  }
  return {
    targets,
    public: pub,
    network: new NetworkPolicy({ allowHosts: hosts, allowLoopbackForTests: config.allowLoopbackWebhooks === true }),
    consoleUrl: config.alertEmail?.consoleUrl,
  };
}
/** Alert email over SMTP (operator configuration only). TLS is required and certificates are verified; plain SMTP is
 * allowed only for a loopback test server when allowPlaintextLoopback is set. Credentials live in a private file. */
export async function alertMailer(directory, c) {
  const host = String(c.host ?? ""),
    port = Number(c.port ?? 587),
    loopback = ["127.0.0.1", "::1", "localhost"].includes(host);
  if (!host || !Number.isSafeInteger(port) || port < 1 || port > 65535)
    fail("invalid_configuration", "alertEmail needs a host and port", 500);
  if (typeof c.from !== "string" || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(c.from))
    fail("invalid_configuration", "alertEmail.from must be an email address", 500);
  const plain = loopback && c.allowPlaintextLoopback === true;
  if (c.consoleUrl !== undefined) {
    const u = new URL(c.consoleUrl);
    if (u.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname))
      fail("invalid_configuration", "alertEmail.consoleUrl must be https", 500);
  }
  const auth = c.credentialsFile
    ? JSON.parse(await privateRead(resolve(directory, c.credentialsFile)))
    : undefined;
  const mailer = nodemailer.createTransport({
    host,
    port,
    secure: plain ? false : c.secure === true || port === 465,
    requireTLS: !plain,
    ignoreTLS: plain,
    ...(auth ? { auth: { user: auth.user, pass: auth.pass } } : {}),
    tls: { rejectUnauthorized: true },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  return { mailer, from: c.from, consoleUrl: c.consoleUrl };
}
export async function initializeDirectory(
  directory,
  { tenant = "tenant", owner = "owner" } = {},
) {
  id(tenant);
  id(owner);
  directory = resolve(directory);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(
    join(directory, "keys.json"),
    JSON.stringify({
      dataKey: randomBytes(32).toString("hex"),
      journalKey: randomBytes(32).toString("hex"),
    }),
    { flag: "wx", mode: 0o600 },
  );
  await writeFile(
    join(directory, "configuration.json"),
    JSON.stringify(
      { tenant, owner, database: "sqlite", allowedProviderHosts: [] },
      null,
      2,
    ),
    { flag: "wx", mode: 0o600 },
  );
  const r = await openRuntime(directory);
  try {
    await r.store.bootstrap(tenant, "Private organization");
    const issued = await r.engine.security.issue({
      tenant,
      actor: owner,
      grant: { actions: ["*"], businesses: "all" },
      expiresAt: Date.now() + 86400000,
    });
    await writeFile(join(directory, "owner.token"), issued.token, {
      flag: "wx",
      mode: 0o600,
    });
    return {
      directory,
      tokenFile: join(directory, "owner.token"),
      expiresAt: issued.expiresAt,
    };
  } finally {
    await r.close();
  }
}

import { createHmac } from "node:crypto";
import { fail, id, str, int, fields, digest } from "./core.mjs";
import { Installations, view as registrationView } from "./installations.mjs";
import { Heartbeats } from "./heartbeat.mjs";
/** Growthfinal ↔ UE bridge, engine side (contracts/ue-bridge-v1.json in the Growthfinal repository).
 * Installations send care-finding events as idempotent "bridge.event" commands: the event ID is the command key, and the
 * business comes from the installation token's grant, never from the payload alone. Each finding becomes one alert,
 * shown to the business owners in the UE dashboard (v0.1 delivery). Acknowledgement and resolution are separate,
 * attributed commands by a person; delivery is not acknowledgement and acknowledgement is not resolution. */
export const BRIDGE_EVENTS = Object.freeze({
  "care.finding.opened": {
    schemaVersion: 1,
    entity: "care-finding",
    payload: ["recordId", "rule", "reason", "openedAt"],
  },
  "care.finding.closed": {
    schemaVersion: 1,
    entity: "care-finding",
    payload: ["recordId", "rule", "reason", "openedAt", "closedAt"],
  },
  "installation.health_reported": {
    schemaVersion: 1,
    entity: "installation",
    payload: ["reportedAt", "scheduled", "outbox", "oldestPendingAt", "deliveryFailed", "care"],
  },
});
/** Health state vocabulary (spec 14.2). UNKNOWN, STALE and NOT_CONFIGURED are never shown as HEALTHY. */
export const HEALTH_STATES = Object.freeze(["HEALTHY", "DEGRADED", "UNAVAILABLE", "UNKNOWN", "NOT_CONFIGURED", "NOT_AUTHORIZED", "MAINTENANCE", "STALE"]);
const RANK = { HEALTHY: 0, NOT_CONFIGURED: 1, MAINTENANCE: 1, UNKNOWN: 2, STALE: 3, DEGRADED: 4, NOT_AUTHORIZED: 5, UNAVAILABLE: 6 };
const worst = (states, empty = "NOT_CONFIGURED") =>
  states.length ? states.reduce((a, b) => (RANK[b] > RANK[a] ? b : a)) : empty;
const count = (x, name) => int(x, name, 0, 1_000_000_000);
const maybeInstant = (x, name) => (x === null ? null : instant(x, name));
/** Counts and times only: no records, amounts, names or error text leave the installation. */
function healthPayload(p) {
  instant(p.reportedAt, "reportedAt");
  fields(p.scheduled, ["jobs", "failed", "skipped"], ["jobs", "failed", "skipped"]);
  for (const k of ["jobs", "failed", "skipped"]) count(p.scheduled[k], "scheduled." + k);
  fields(p.outbox, ["pending", "leased", "retry", "dead"], ["pending", "leased", "retry", "dead"]);
  for (const k of ["pending", "leased", "retry", "dead"]) count(p.outbox[k], "outbox." + k);
  maybeInstant(p.oldestPendingAt, "oldestPendingAt");
  if (typeof p.deliveryFailed !== "boolean") fail("invalid_input", "Invalid deliveryFailed");
  fields(p.care, ["lastCheckAt", "modules", "openFindings"], ["lastCheckAt", "modules", "openFindings"]);
  maybeInstant(p.care.lastCheckAt, "care.lastCheckAt");
  count(p.care.modules, "care.modules");
  count(p.care.openFindings, "care.openFindings");
}
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const instant = (x, name) => {
  str(x, name, 40);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(x) || !Number.isFinite(Date.parse(x)))
    fail("invalid_input", `Invalid ${name}`);
  return x;
};
function envelope(e, business) {
  fields(
    e,
    ["eventId", "eventType", "schemaVersion", "businessId", "installationId", "source", "entity", "occurredAt", "correlationId", "classification", "payload"],
    ["eventId", "eventType", "schemaVersion", "businessId", "installationId", "source", "entity", "occurredAt", "correlationId", "classification", "payload"],
  );
  if (typeof e.eventId !== "string" || !uuid.test(e.eventId))
    fail("invalid_input", "Invalid eventId");
  const def = BRIDGE_EVENTS[e.eventType];
  if (!def) fail("unsupported_event", "Unknown event type");
  if (e.schemaVersion !== def.schemaVersion)
    fail("unsupported_event", "Unsupported schema version");
  if (e.businessId !== business)
    fail("forbidden", "Event business does not match the command", 403);
  id(e.installationId, "installationId");
  fields(e.source, ["application", "moduleId", "runtime"], ["application", "moduleId", "runtime"]);
  if (e.source.application !== "growthfinal" || !["node", "php"].includes(e.source.runtime))
    fail("invalid_input", "Invalid source");
  id(e.source.moduleId, "moduleId");
  fields(e.entity, ["type", "id"], ["type", "id"]);
  if (e.entity.type !== def.entity) fail("invalid_input", "Invalid entity type");
  id(e.entity.id, "entity id");
  instant(e.occurredAt, "occurredAt");
  str(e.correlationId, "correlationId", 120);
  if (e.classification !== "internal")
    fail("invalid_input", "Only internal events are accepted in v1");
  fields(e.payload, def.payload, def.payload);
  if (def.entity === "installation") {
    if (e.entity.id !== e.installationId || e.source.moduleId !== "kernel")
      fail("invalid_input", "A health report describes its own installation");
    healthPayload(e.payload);
    return e;
  }
  if (typeof e.payload.recordId !== "string" || !uuid.test(e.payload.recordId))
    fail("invalid_input", "Invalid recordId");
  id(e.payload.rule, "rule");
  id(e.payload.reason, "reason");
  instant(e.payload.openedAt, "openedAt");
  if (e.payload.closedAt !== undefined) instant(e.payload.closedAt, "closedAt");
  if (e.entity.id !== `${e.payload.recordId}:${e.payload.rule}`)
    fail("invalid_input", "Entity does not match the finding");
  return e;
}
/** A new open alert plus its delivery and escalation jobs, from the business's routing settings. */
function newAlert({ alertId, ...fields }, r, now) {
  const emailTo = r.enabled ? r.email : [],
    webhook = r.webhook ?? null,
    escalateMs = r.escalateAfterMinutes ? r.escalateAfterMinutes * 60000 : null;
  const jobs = [];
  if (emailTo.length) jobs.push({ id: "email-" + alertId, kind: "alert.email", data: { alert: alertId } });
  if (webhook) jobs.push({ id: "webhook-" + alertId, kind: "alert.webhook", data: { alert: alertId, event: "alert.opened" } });
  if (escalateMs)
    jobs.push({ id: "escalate-" + alertId, kind: "alert.escalate", data: { alert: alertId }, availableAt: now + escalateMs });
  return {
    change: {
      type: "ue-alert",
      id: alertId,
      expected: 0,
      data: {
        state: "open",
        findingState: "open",
        ...fields,
        assignedTo: "business-owners",
        delivery: {
          channel: "dashboard",
          state: "delivered",
          atMs: now,
          ...(emailTo.length ? { email: { state: "queued", recipients: emailTo.length, job: "email-" + alertId } } : {}),
          ...(webhook ? { webhook: { state: "queued", target: webhook, job: "webhook-" + alertId } } : {}),
        },
        ...(escalateMs ? { escalation: { state: "scheduled", dueMs: now + escalateMs, job: "escalate-" + alertId } } : {}),
        receivedMs: now,
      },
    },
    jobs,
    emailQueued: emailTo.length > 0,
  };
}
const slug = (name) => name.replace(/[^a-z0-9]+/gi, "_").toLowerCase();
const PROBLEM = new Set(["DEGRADED", "STALE", "UNAVAILABLE"]);
const emailList = (list, name) => {
  if (!Array.isArray(list) || list.length > 10) fail("invalid_input", `List up to 10 ${name}`);
  return [
    ...new Set(
      list.map((x) => {
        str(x, "email", 254);
        if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(x.trim())) fail("invalid_input", "Invalid email address");
        return x.trim().toLowerCase();
      }),
    ),
  ];
};
export class Bridge {
  /** webhookTargets: operator-defined destinations { id: { businesses: [..] | "all", label } }. Their URLs and signing
   * secrets stay in the operator runtime; a business may only choose a target granted to it. */
  constructor(engine, { webhookTargets = {}, health = {} } = {}) {
    this.e = engine;
    this.installations = new Installations(engine);
    this.webhookTargets = webhookTargets;
    // Thresholds for the health view; an operator may tighten them for a host whose cron runs more often.
    this.health = { reportStaleMinutes: 90, backlogMinutes: 60, careCheckHours: 48, jobOverdueMinutes: 15, resourceStaleHours: 24, workerStaleMinutes: 5, ...health };
    this.heartbeats = new Heartbeats(engine, this.health);
  }
  targetsFor(business) {
    return Object.entries(this.webhookTargets)
      .filter(([, t]) => t.businesses === "all" || (Array.isArray(t.businesses) && t.businesses.includes(business)))
      .map(([id, t]) => ({ id, label: t.label ?? id }));
  }
  /** One alert per finding: installation, module, record, rule and opening time. */
  alertId(e) {
    return (
      "alert-" +
      digest(
        [e.installationId, e.source.moduleId, e.entity.id, e.payload.openedAt].join("\u0000"),
      ).slice(0, 32)
    );
  }
  async ingest(token, business, key, input) {
    const e = envelope(input, business);
    if (key !== e.eventId)
      fail("invalid_input", "The command key must be the event ID");
    return this.e.execute(token, "bridge.event", business, key, e, async (s) => {
      const changes = [],
        alertId = this.alertId(e),
        now = this.e.store.now();
      const reg = await this.installations.check(s, business, e.installationId);
      const inst = await this.e.store.get(s.tenant, business, "ue-installation", e.installationId);
      const instData = {
        installationId: e.installationId,
        registered: !!reg,
        runtime: e.source.runtime,
        lastEventAt: e.occurredAt,
        lastSeenMs: now,
        actor: s.actor,
      };
      changes.push(
        inst
          ? { type: "ue-installation", id: e.installationId, expected: inst.revision, data: instData }
          : { type: "ue-installation", id: e.installationId, expected: 0, data: instData },
      );
      if (e.eventType === "installation.health_reported") return this.healthReport(s, business, e, changes, now);
      const prior = await this.e.store.get(s.tenant, business, "ue-alert", alertId);
      const route = await this.e.store.get(s.tenant, business, "ue-alert-route", "route");
      const r = route?.data ?? {};
      const jobs = [];
      let result;
      if (e.eventType === "care.finding.opened") {
        if (prior) result = { alert: alertId, created: false, state: prior.data.state };
        else {
          const made = newAlert(
            {
              alertId,
              installationId: e.installationId,
              module: e.source.moduleId,
              runtime: e.source.runtime,
              recordId: e.payload.recordId,
              rule: e.payload.rule,
              reason: e.payload.reason,
              openedAt: e.payload.openedAt,
              eventId: e.eventId,
            },
            r,
            now,
          );
          changes.push(made.change);
          jobs.push(...made.jobs);
          result = { alert: alertId, created: true, state: "open", ...(made.emailQueued ? { emailQueued: true } : {}) };
        }
      } else if (prior) {
        changes.push({
          type: "ue-alert",
          id: alertId,
          expected: prior.revision,
          data: { ...prior.data, findingState: "closed", closedAt: e.payload.closedAt },
        });
        result = { alert: alertId, created: false, state: prior.data.state, findingState: "closed" };
      } else result = { alert: null, created: false, ignored: "no open alert for this finding" };
      return {
        changes,
        jobs,
        events: [
          { kind: "bridge.event.accepted", subject: e.eventId, data: { type: e.eventType, alert: result.alert } },
        ],
        result,
      };
    });
  }
  async acknowledge(token, business, key, input) {
    fields(input, ["alert", "note"], ["alert"]);
    id(input.alert, "alert");
    if (input.note !== undefined) str(input.note, "note", 500);
    return this.e.execute(token, "alert.acknowledge", business, key, input, async (s) => {
      const a = await this.e.required(s, business, "ue-alert", input.alert);
      if (a.data.state !== "open")
        fail("invalid_state", "Only an open alert can be acknowledged", 409);
      return {
        changes: [
          {
            type: "ue-alert",
            id: input.alert,
            expected: a.revision,
            data: { ...a.data, state: "acknowledged", acknowledgedBy: s.actor, acknowledgedMs: this.e.store.now(), ...(input.note ? { acknowledgementNote: input.note } : {}) },
          },
        ],
        events: [{ kind: "alert.acknowledged", subject: input.alert }],
        result: { alert: input.alert, state: "acknowledged", by: s.actor },
      };
    });
  }
  async resolve(token, business, key, input) {
    fields(input, ["alert", "note"], ["alert", "note"]);
    id(input.alert, "alert");
    str(input.note, "note", 500);
    return this.e.execute(token, "alert.resolve", business, key, input, async (s) => {
      const a = await this.e.required(s, business, "ue-alert", input.alert);
      if (a.data.state !== "acknowledged")
        fail("invalid_state", "Acknowledge the alert before resolving it", 409);
      return {
        changes: [
          {
            type: "ue-alert",
            id: input.alert,
            expected: a.revision,
            data: { ...a.data, state: "resolved", resolvedBy: s.actor, resolvedMs: this.e.store.now(), resolutionNote: input.note },
          },
        ],
        events: [{ kind: "alert.resolved", subject: input.alert }],
        result: { alert: input.alert, state: "resolved", by: s.actor, findingState: a.data.findingState },
      };
    });
  }
  /** Alert routing for this business: email recipients, an operator-defined webhook target and escalation. Only people
   * with alert.configure for the business may change it. */
  async configure(token, business, key, input) {
    fields(input, ["email", "enabled", "expected", "webhook", "escalateAfterMinutes", "escalationEmail"], ["email", "enabled", "expected"]);
    const email = emailList(input.email, "email addresses");
    if (typeof input.enabled !== "boolean") fail("invalid_input", "enabled must be true or false");
    if (input.enabled && !email.length) fail("invalid_input", "Add at least one address to enable email");
    int(input.expected, "expected revision", 0);
    const webhook = input.webhook ?? null;
    if (webhook !== null) {
      id(webhook, "webhook target");
      if (!this.targetsFor(business).some((t) => t.id === webhook))
        fail("invalid_input", "That webhook target is not available for this business");
    }
    const escalateAfterMinutes = input.escalateAfterMinutes ?? null;
    if (escalateAfterMinutes !== null) int(escalateAfterMinutes, "escalateAfterMinutes", 5, 10080);
    const escalationEmail = emailList(input.escalationEmail ?? [], "escalation addresses");
    if (escalateAfterMinutes !== null && !escalationEmail.length && !webhook)
      fail("invalid_input", "Escalation needs escalation addresses or a webhook");
    return this.e.execute(token, "alert.configure", business, key, input, async (s) => {
      const prior = await this.e.store.get(s.tenant, business, "ue-alert-route", "route");
      if ((prior?.revision ?? 0) !== input.expected)
        fail("conflict", "The recipients changed; reload them", 409);
      const data = { email, enabled: input.enabled, webhook, escalateAfterMinutes, escalationEmail, updatedBy: s.actor, updatedMs: this.e.store.now() };
      return {
        changes: [{ type: "ue-alert-route", id: "route", expected: prior ? prior.revision : 0, data }],
        events: [{ kind: "alert.route.changed", subject: "route", data: { recipients: email.length, enabled: input.enabled, webhook: !!webhook, escalation: escalateAfterMinutes } }],
        result: { revision: input.expected + 1, ...data },
      };
    });
  }
  async route(token, business) {
    const s = await this.e.session(token, "data.read", business);
    const r = await this.e.store.get(s.tenant, business, "ue-alert-route", "route");
    const targets = this.targetsFor(business);
    return {
      ...(r ? { revision: r.revision, ...r.data } : { revision: 0, email: [], enabled: false }),
      ...(targets.length ? { webhookTargets: targets } : {}),
    };
  }
  /** Worker step for an "alert.email" job: send one message, then record it on the alert. A failure throws, so the
   * worker retries with backoff and finally marks the job dead; the alert list shows the job's state. An escalation
   * email goes to the escalation addresses and says how long the alert has waited. */
  async sendEmail(job, token, { mailer, from, consoleUrl } = {}) {
    if (!mailer || !from) fail("destination_denied", "Alert email is not configured", 503);
    const tenant = job.tenant,
      business = job.business,
      escalation = job.data.escalation === true,
      channel = escalation ? "escalationEmail" : "email";
    const a = await this.e.store.get(tenant, business, "ue-alert", job.data.alert);
    if (!a) fail("not_found", "Alert unavailable", 404);
    const done = escalation ? a.data.escalation?.email?.state : a.data.delivery?.email?.state;
    if (["sent", "skipped"].includes(done)) return { skipped: "already recorded" };
    const route = await this.e.store.get(tenant, business, "ue-alert-route", "route");
    const to = escalation ? route?.data.escalationEmail ?? [] : route?.data.enabled ? route.data.email : [];
    if (!to.length) {
      await this.recordChannel(token, business, job, channel, { state: "skipped", reason: "recipients removed" });
      return { skipped: "no recipients" };
    }
    const d = a.data,
      waited = Math.round((this.e.store.now() - d.receivedMs) / 60000);
    const info = await mailer.sendMail({
      from,
      to,
      subject:
        d.kind === "health" || d.kind === "credential"
          ? `${escalation ? `Escalated: ${d.kind} alert not acknowledged` : d.kind === "health" ? "Health alert" : "Credential alert"} - ${d.installationId} - ${d.rule}`
          : escalation
            ? `Escalated: care alert not acknowledged - ${d.module} - ${d.rule}`
            : `Care alert: ${d.module} - ${d.rule}`,
      text: [
        ...(escalation ? [`Nobody has acknowledged this alert after ${waited} minutes.`, ""] : []),
        `Business: ${business}`,
        `Module: ${d.module}`,
        `Check: ${d.rule} (${d.reason})`,
        `Opened: ${d.openedAt}`,
        `Installation: ${d.installationId} (${d.runtime})`,
        "",
        consoleUrl ? `Open the alert to acknowledge it: ${consoleUrl}#alerts` : "Open the UE console to acknowledge it.",
        "",
        "This email is a notification only. Acknowledging and resolving happen in the console, by a person.",
      ].join("\n"),
      headers: { "X-UE-Alert": job.data.alert },
    });
    await this.recordChannel(token, business, job, channel, {
      state: "sent",
      messageId: String(info?.messageId ?? "").slice(0, 200),
      accepted: Array.isArray(info?.accepted) ? info.accepted.length : 0,
    });
    return { sent: true };
  }
  /** Worker step for an "alert.webhook" job: a signed POST to the operator-defined target, through the network policy
   * (operator allowlist, HTTPS, public addresses). Signature: HMAC-SHA256 of "timestamp.body" with the target secret. */
  async sendWebhook(job, token, { targets = {}, network, consoleUrl } = {}) {
    const tenant = job.tenant,
      business = job.business,
      escalated = job.data.event === "alert.escalated",
      channel = escalated ? "escalationWebhook" : "webhook";
    const a = await this.e.store.get(tenant, business, "ue-alert", job.data.alert);
    if (!a) fail("not_found", "Alert unavailable", 404);
    const route = await this.e.store.get(tenant, business, "ue-alert-route", "route");
    const targetId = route?.data.webhook;
    const target = targetId ? targets[targetId] : null;
    if (!targetId || !this.targetsFor(business).some((t) => t.id === targetId)) {
      await this.recordChannel(token, business, job, channel, { state: "skipped", reason: "webhook removed" });
      return { skipped: "no webhook" };
    }
    if (!target || !network) fail("destination_denied", "Webhook target is not configured", 503);
    const d = a.data,
      body = Buffer.from(
        JSON.stringify({
          type: job.data.event,
          alert: job.data.alert,
          business,
          module: d.module,
          rule: d.rule,
          reason: d.reason,
          state: d.state,
          openedAt: d.openedAt,
          installationId: d.installationId,
          ...(consoleUrl ? { link: consoleUrl + "#alerts" } : {}),
          note: "Notification only; acknowledgement happens in the UE console.",
        }),
      ),
      timestamp = String(this.e.store.now()),
      signature = createHmac("sha256", target.secret).update(timestamp + ".").update(body).digest("hex");
    const r = await network.send(target.url, {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "x-ue-delivery-id": job.id,
        "x-ue-timestamp": timestamp,
        "x-ue-signature": "sha256=" + signature,
      },
    });
    if (r.status < 200 || r.status >= 300) fail("delivery_rejected", "Webhook receiver rejected delivery", 502);
    await this.recordChannel(token, business, job, channel, { state: "sent", status: r.status });
    return { sent: true };
  }
  /** Worker step for an "alert.escalate" job, due escalateAfterMinutes after the alert opened. If nobody has
   * acknowledged it, the alert is marked escalated and the escalation email and webhook are queued in the same commit. */
  async escalate(job, token) {
    const business = job.business;
    return this.e.execute(token, "alert.delivery", business, "escalation-" + job.id, { alert: job.data.alert }, async (s) => {
      const a = await this.e.required(s, business, "ue-alert", job.data.alert);
      const route = await this.e.store.get(s.tenant, business, "ue-alert-route", "route");
      const now = this.e.store.now();
      if (a.data.state !== "open") {
        return {
          changes: [{ type: "ue-alert", id: job.data.alert, expected: a.revision, data: { ...a.data, escalation: { ...a.data.escalation, state: "not-needed", reason: "acknowledged in time", atMs: now } } }],
          events: [{ kind: "alert.escalation.not-needed", subject: job.data.alert }],
          result: { escalated: false },
        };
      }
      const r = route?.data ?? {},
        jobs = [],
        escalation = { ...a.data.escalation, state: "escalated", atMs: now };
      if (r.escalationEmail?.length) {
        jobs.push({ id: "escalation-email-" + job.data.alert, kind: "alert.email", data: { alert: job.data.alert, escalation: true } });
        escalation.email = { state: "queued", recipients: r.escalationEmail.length, job: "escalation-email-" + job.data.alert };
      }
      if (r.webhook) {
        jobs.push({ id: "escalation-webhook-" + job.data.alert, kind: "alert.webhook", data: { alert: job.data.alert, event: "alert.escalated" } });
        escalation.webhook = { state: "queued", target: r.webhook, job: "escalation-webhook-" + job.data.alert };
      }
      return {
        changes: [{ type: "ue-alert", id: job.data.alert, expected: a.revision, data: { ...a.data, escalation } }],
        jobs,
        events: [{ kind: "alert.escalated", subject: job.data.alert }],
        result: { escalated: true, queued: jobs.length },
      };
    });
  }
  /** Records a channel outcome on the alert. Delivery channels live under delivery; escalation channels under escalation. */
  async recordChannel(token, business, job, channel, outcome) {
    return this.e.execute(token, "alert.delivery", business, `${channel}-result-${job.id}`, { alert: job.data.alert, channel, ...outcome }, async (s) => {
      const a = await this.e.required(s, business, "ue-alert", job.data.alert);
      const at = this.e.store.now(),
        data = { ...a.data };
      if (channel === "escalationEmail" || channel === "escalationWebhook") {
        const k = channel === "escalationEmail" ? "email" : "webhook";
        data.escalation = { ...data.escalation, [k]: { ...(data.escalation?.[k] ?? {}), ...outcome, atMs: at } };
      } else data.delivery = { ...data.delivery, [channel]: { ...(data.delivery?.[channel] ?? {}), ...outcome, atMs: at } };
      return {
        changes: [{ type: "ue-alert", id: job.data.alert, expected: a.revision, data }],
        events: [{ kind: `alert.${channel}.${outcome.state}`.toLowerCase(), subject: job.data.alert }],
        result: { alert: job.data.alert, channel, ...outcome },
      };
    });
  }
  async listAll(token, business, type) {
    const out = [];
    let after;
    do {
      const page = await this.e.list(token, business, type, { limit: 200, ...(after ? { after } : {}) });
      out.push(...page.items);
      after = page.next;
    } while (after && out.length < 2000);
    return out;
  }
  /** One installation's state from its latest report: bridge delivery, scheduled jobs and care checks, or STALE. */
  assess(r, now) {
    const h = this.health,
      component = (name, state, detail) => ({ name, state, detail }),
      // Installation times are compared with the report's own time, so a skewed client clock cannot fake a backlog;
      // only the arrival of reports is judged by the engine's clock.
      ago = (iso) => Date.parse(r.reportedAt) - Date.parse(iso);
    const bridge =
      r.outbox.dead > 0
        ? component("bridge delivery", "DEGRADED", `${r.outbox.dead} event(s) could not be delivered and wait for an operator.`)
        : r.oldestPendingAt && ago(r.oldestPendingAt) > h.backlogMinutes * 60000
          ? component("bridge delivery", "DEGRADED", `Events have waited since ${r.oldestPendingAt}.`)
          : r.deliveryFailed
            ? component("bridge delivery", "DEGRADED", "The last delivery run stopped with an error.")
            : component("bridge delivery", "HEALTHY", `${r.outbox.pending + r.outbox.leased + r.outbox.retry} event(s) waiting.`);
    const scheduled =
      r.scheduled.failed > 0
        ? component("scheduled jobs", "DEGRADED", `${r.scheduled.failed} of ${r.scheduled.jobs} scheduled job(s) failed in the last run.`)
        : r.scheduled.jobs - r.scheduled.skipped > 0
          ? component("scheduled jobs", "HEALTHY", `${r.scheduled.jobs - r.scheduled.skipped} job(s) ran.`)
          : component("scheduled jobs", "UNKNOWN", "No scheduled job ran for an enabled module.");
    const care = !r.care.lastCheckAt
      ? component("care checks", "UNKNOWN", "No care check has run.")
      : ago(r.care.lastCheckAt) > h.careCheckHours * 3600000
        ? component("care checks", "STALE", `Care checks last ran at ${r.care.lastCheckAt}.`)
        : component("care checks", "HEALTHY", `${r.care.modules} module(s) checked; ${r.care.openFindings} open finding(s).`);
    const components = [bridge, scheduled, care],
      stale = now - r.receivedMs > h.reportStaleMinutes * 60000;
    return {
      state: stale ? "STALE" : worst(components.map((c) => c.state)),
      components,
      ...(stale ? { staleReason: `No report since ${new Date(r.receivedMs).toISOString()}; the details below are from then.` } : {}),
    };
  }
  /** Stores a newer health report. A report with problems opens one health alert per incident (routed like care alerts);
   * a report without problems marks that alert "healthy again" (people still acknowledge and resolve it); any fresh report
   * ends a missing-report incident. Each report schedules a check that raises an alert if no newer report arrives in time. */
  async healthReport(s, business, e, changes, now) {
    const old = await this.e.store.get(s.tenant, business, "ue-installation-health", e.installationId);
    if (old && Date.parse(old.data.reportedAt) >= Date.parse(e.payload.reportedAt))
      return { changes, result: { installation: e.installationId, stored: false, ignored: "older than the stored report" } };
    const route = (await this.e.store.get(s.tenant, business, "ue-alert-route", "route"))?.data ?? {};
    const data = { installationId: e.installationId, runtime: e.source.runtime, eventId: e.eventId, receivedMs: now, ...e.payload },
      jobs = [],
      events = [];
    let incident = old?.data.incident ?? null;
    const close = async (why) => {
      const a = await this.e.store.get(s.tenant, business, "ue-alert", incident.alert);
      if (a && a.data.findingState === "open")
        changes.push({ type: "ue-alert", id: incident.alert, expected: a.revision, data: { ...a.data, findingState: "closed", closedAt: e.payload.reportedAt, closedReason: why } });
      events.push({ kind: "health.incident.closed", subject: incident.alert });
      incident = null;
    };
    if (incident?.rule === "report_stale") await close("a new health report arrived");
    const problems = this.assess(data, now).components.filter((c) => PROBLEM.has(c.state));
    let opened = null;
    if (problems.length && !incident) {
      const alertId = "alert-" + digest([e.installationId, "health", e.payload.reportedAt].join("\u0000")).slice(0, 32);
      const made = newAlert(
        {
          alertId,
          kind: "health",
          installationId: e.installationId,
          module: "installation-health",
          runtime: e.source.runtime,
          recordId: null,
          rule: slug(problems[0].name),
          reason: problems.map((c) => `${c.name}: ${c.detail}`).join(" "),
          openedAt: e.payload.reportedAt,
          eventId: e.eventId,
        },
        route,
        now,
      );
      changes.push(made.change);
      jobs.push(...made.jobs);
      incident = { alert: alertId, rule: made.change.data.rule, openedAt: e.payload.reportedAt };
      opened = alertId;
      events.push({ kind: "health.incident.opened", subject: alertId });
    } else if (!problems.length && incident) await close("the installation reported healthy again");
    jobs.push({
      id: "stale-" + e.eventId,
      kind: "health.stale",
      data: { installation: e.installationId, eventId: e.eventId },
      availableAt: now + this.health.reportStaleMinutes * 60000,
    });
    changes.push({
      type: "ue-installation-health",
      id: e.installationId,
      expected: old ? old.revision : 0,
      data: { ...data, ...(incident ? { incident } : {}) },
    });
    return {
      changes,
      jobs,
      events,
      result: { installation: e.installationId, stored: true, ...(opened ? { alert: opened } : {}), incident: incident?.alert ?? null },
    };
  }
  /** Worker: 14 days before a token expires, and again at expiry, open a credential alert if that token is still the
   * installation's current one (a rotation or revocation since then means nothing is due). */
  async credentialCheck(job, token) {
    const { business } = job,
      { installation, tokenId, stage } = job.data;
    return this.e.execute(token, "alert.delivery", business, "credential-check-" + job.id, job.data, async (s) => {
      const reg = await this.e.store.get(s.tenant, business, "ue-installation-registration", installation);
      if (!reg || reg.data.state !== "active" || reg.data.token.id !== tokenId)
        return { result: { skipped: "the token was rotated or the installation revoked" } };
      const now = this.e.store.now(),
        expires = new Date(reg.data.token.expiresMs).toISOString(),
        route = (await this.e.store.get(s.tenant, business, "ue-alert-route", "route"))?.data ?? {};
      const alertId = "alert-" + digest([installation, tokenId, stage].join("\u0000")).slice(0, 32);
      if (await this.e.store.get(s.tenant, business, "ue-alert", alertId)) return { result: { skipped: "already raised", alert: alertId } };
      const made = newAlert(
        {
          alertId,
          kind: "credential",
          installationId: installation,
          module: "installation-credential",
          runtime: reg.data.runtime,
          recordId: null,
          rule: stage === "expired" ? "token_expired" : "token_expiring",
          reason:
            stage === "expired"
              ? `The token of ${reg.data.label} expired at ${expires}; the site can no longer send events. Rotate it in Installations.`
              : `The token of ${reg.data.label} expires at ${expires}. Rotate it in Installations before then.`,
          openedAt: new Date(now).toISOString(),
          eventId: null,
        },
        route,
        now,
      );
      return {
        changes: [
          made.change,
          { type: "ue-installation-registration", id: installation, expected: reg.revision, data: { ...reg.data, credentialAlerts: [...(reg.data.credentialAlerts ?? []), alertId] } },
        ],
        jobs: made.jobs,
        events: [{ kind: "installation.credential_" + (stage === "expired" ? "expired" : "expiring"), subject: alertId }],
        result: { alert: alertId },
      };
    });
  }
  /** Worker: if no newer report arrived since this one, open a missing-report alert (unless an incident is already open). */
  async staleCheck(job, token) {
    const { business } = job;
    return this.e.execute(token, "alert.delivery", business, "stale-check-" + job.id, job.data, async (s) => {
      const h = await this.e.store.get(s.tenant, business, "ue-installation-health", job.data.installation);
      if (!h || h.data.eventId !== job.data.eventId) return { result: { skipped: "a newer report arrived" } };
      if (h.data.incident) return { result: { skipped: "an incident is already open", alert: h.data.incident.alert } };
      const now = this.e.store.now(),
        openedAt = new Date(now).toISOString();
      const route = (await this.e.store.get(s.tenant, business, "ue-alert-route", "route"))?.data ?? {};
      const alertId = "alert-" + digest([job.data.installation, "health-stale", job.data.eventId].join("\u0000")).slice(0, 32);
      const made = newAlert(
        {
          alertId,
          kind: "health",
          installationId: job.data.installation,
          module: "installation-health",
          runtime: h.data.runtime,
          recordId: null,
          rule: "report_stale",
          reason: `No health report since ${h.data.reportedAt}.`,
          openedAt,
          eventId: job.data.eventId,
        },
        route,
        now,
      );
      const incident = { alert: alertId, rule: "report_stale", openedAt };
      return {
        changes: [made.change, { type: "ue-installation-health", id: job.data.installation, expected: h.revision, data: { ...h.data, incident } }],
        jobs: made.jobs,
        events: [{ kind: "health.incident.opened", subject: alertId }],
        result: { alert: alertId },
      };
    });
  }
  /** Separate health dimensions for one business (spec 14.1); there is deliberately no single overall state. */
  async healthView(token, business) {
    const s = await this.e.session(token, "data.read", business),
      now = this.e.store.now(),
      h = this.health,
      component = (name, state, detail) => ({ name, state, detail });
    // 1. UE service: this answer proves the API; the job table shows backlog, not worker liveness.
    let db = component("control database", "HEALTHY", "Read succeeded for this view."),
      jobs;
    try {
      jobs = await this.e.store.read(
        s.tenant,
        "SELECT state,count(*) AS n,min(available_ms) AS oldest FROM ue_jobs WHERE tenant=? AND business=? GROUP BY state",
        [s.tenant, business],
        "all",
      );
    } catch {
      db = component("control database", "UNAVAILABLE", "The job table could not be read.");
      jobs = null;
    }
    let jobState;
    if (!jobs) jobState = component("job processing", "UNKNOWN", "The job table could not be read.");
    else {
      const by = Object.fromEntries(jobs.map((j) => [j.state, { n: Number(j.n), oldest: Number(j.oldest) }]));
      const pending = by.pending,
        overdue = pending && now - pending.oldest > h.jobOverdueMinutes * 60000,
        dead = by.dead?.n ?? 0,
        total = jobs.reduce((a, j) => a + Number(j.n), 0);
      jobState = overdue
        ? component("job processing", "DEGRADED", `A job has waited since ${new Date(pending.oldest).toISOString()}; the worker may be stopped.`)
        : dead
          ? component("job processing", "DEGRADED", `${dead} job(s) failed after their last attempt.`)
          : total
            ? component("job processing", "HEALTHY", "No overdue or failed jobs. This measures the backlog, not whether a worker is running now.")
            : component("job processing", "UNKNOWN", "No jobs yet, so worker activity cannot be confirmed.");
    }
    const workerParts = await this.heartbeats.components(s.tenant, now);
    const service = [
      component("API", "HEALTHY", "Answered this request."),
      db,
      jobState,
      component("secrets", "UNKNOWN", "Not checked by this view."),
      ...workerParts,
    ];
    // 3. Resources: the last direct check of each registered connection.
    const conns = await this.listAll(token, business, "connection");
    const resources = conns.map((c) => {
      const t = c.data.testedAt,
        st =
          c.data.status === "failed"
            ? "UNAVAILABLE"
            : c.data.status !== "verified" || !t
              ? "UNKNOWN"
              : now - t > h.resourceStaleHours * 3600000
                ? "STALE"
                : "HEALTHY";
      return {
        id: c.id,
        provider: c.data.provider,
        ownership: c.data.ownership,
        state: st,
        checkedMs: t ?? null,
        ...(c.data.status === "failed" ? { reason: c.data.health?.reason ?? "connection_failed" } : {}),
      };
    });
    // 4. Application: the latest report of each installation that has contacted the engine.
    const insts = await this.listAll(token, business, "ue-installation");
    const regs = new Map((await this.listAll(token, business, "ue-installation-registration")).map((x) => [x.id, registrationView(x.data, now, x.revision)]));
    for (const id of regs.keys()) if (!insts.some((i) => i.id === id)) insts.push({ id, data: { runtime: regs.get(id).runtime } });
    // A registered installation's credential is its own component: revoked or expired is UNAVAILABLE, under 14 days DEGRADED.
    const credential = (reg) =>
      !reg
        ? []
        : [
            reg.credential === "valid"
              ? component("credential", "HEALTHY", `Token valid until ${new Date(reg.token.expiresMs).toISOString()}.`)
              : reg.credential === "expires-soon"
                ? component("credential", "DEGRADED", `Token expires at ${new Date(reg.token.expiresMs).toISOString()}; rotate it.`)
                : reg.credential === "revoked"
                  ? component("credential", "NOT_CONFIGURED", "The installation was revoked; it is no longer expected to report.")
                  : component("credential", "UNAVAILABLE", "The token has expired; rotate it."),
          ];
    const installations = [];
    for (const i of insts) {
      const reg = regs.get(i.id),
        cred = credential(reg),
        r = (await this.e.store.get(s.tenant, business, "ue-installation-health", i.id))?.data;
      const label = reg ? { label: reg.label, registered: true } : { registered: false };
      if (!r) {
        const components = [component("health report", "UNKNOWN", "No health report received."), ...cred];
        installations.push({ id: i.id, runtime: i.data.runtime, ...label, state: reg?.state === "revoked" ? "NOT_CONFIGURED" : worst(components.map((c) => c.state)), ...(i.data.lastSeenMs ? { lastSeenMs: i.data.lastSeenMs } : {}), ...(reg?.state === "revoked" ? { retired: true } : {}), components });
        continue;
      }
      const a = this.assess(r, now),
        components = [...a.components, ...cred];
      installations.push({
        id: i.id,
        runtime: r.runtime,
        ...label,
        reportedAt: r.reportedAt,
        receivedMs: r.receivedMs,
        state: reg?.state === "revoked" ? "NOT_CONFIGURED" : a.staleReason ? "STALE" : worst(components.map((c) => c.state)),
        ...(reg?.state === "revoked" ? { retired: true } : {}),
        ...(a.staleReason ? { staleReason: a.staleReason } : {}),
        components,
        ...(r.incident ? { incident: r.incident } : {}),
      });
    }
    return {
      business,
      generatedMs: now,
      dimensions: [
        {
          id: "ue-service",
          title: "UE service",
          state: worst(service.map((c) => c.state)),
          ...(workerParts.length ? {} : { note: "No worker heartbeat has been recorded, so whether a worker is running is unknown." }),
          components: service,
        },
        {
          id: "provider-api",
          title: "Provider API",
          state: "NOT_CONFIGURED",
          note: "No provider management API adapters exist yet; databases and buckets are checked directly under Resources.",
          components: [],
        },
        {
          id: "resources",
          title: "Resources",
          state: worst(resources.map((r) => r.state)),
          ...(resources.length ? {} : { note: "No connections are registered for this business." }),
          resources,
        },
        {
          id: "application",
          title: "Application",
          // Revoked (retired) installations are listed but do not count towards the dimension's state.
          state: worst(installations.filter((i) => !i.retired).map((i) => i.state)),
          ...(installations.some((i) => !i.retired) ? {} : { note: "No active Growthfinal installation has contacted the engine or been registered for this business." }),
          installations,
        },
        {
          id: "data-integrity",
          title: "Data integrity",
          state: "UNKNOWN",
          note: "Backups, migrations and checksums are not reported to this view yet.",
          components: [],
        },
      ],
    };
  }
  async alerts(token, business, { state, limit = 100 } = {}) {
    int(limit, "limit", 1, 500);
    const s = await this.e.session(token, "data.read", business);
    const page = await this.e.list(token, business, "ue-alert", { limit });
    const items = [];
    for (const x of page.items.filter((x) => !state || x.data.state === state)) {
      for (const c of [x.data.delivery?.email, x.data.delivery?.webhook, x.data.escalation, x.data.escalation?.email, x.data.escalation?.webhook]) {
        if (!c?.job || !["queued", "scheduled"].includes(c.state)) continue;
        const j = await this.e.store.read(s.tenant, "SELECT state,attempt,error FROM ue_jobs WHERE tenant=? AND id=? AND business=?", [s.tenant, c.job, business]);
        if (j) c.jobState = { state: j.state, attempts: Number(j.attempt), error: j.error || null };
      }
      items.push({ id: x.id, revision: x.revision, ...x.data });
    }
    return { items, next: page.next ?? null };
  }
}

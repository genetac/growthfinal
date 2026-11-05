import { fail, id, str, int, fields, digest } from "./core.mjs";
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
});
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
export class Bridge {
  constructor(engine) {
    this.e = engine;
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
      const inst = await this.e.store.get(s.tenant, business, "ue-installation", e.installationId);
      const instData = {
        installationId: e.installationId,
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
      const prior = await this.e.store.get(s.tenant, business, "ue-alert", alertId);
      const route = await this.e.store.get(s.tenant, business, "ue-alert-route", "route");
      const emailTo = route?.data.enabled ? route.data.email : [];
      const jobs = [];
      let result;
      if (e.eventType === "care.finding.opened") {
        if (prior) result = { alert: alertId, created: false, state: prior.data.state };
        else {
          changes.push({
            type: "ue-alert",
            id: alertId,
            expected: 0,
            data: {
              state: "open",
              findingState: "open",
              installationId: e.installationId,
              module: e.source.moduleId,
              runtime: e.source.runtime,
              recordId: e.payload.recordId,
              rule: e.payload.rule,
              reason: e.payload.reason,
              openedAt: e.payload.openedAt,
              eventId: e.eventId,
              assignedTo: "business-owners",
              delivery: {
                channel: "dashboard",
                state: "delivered",
                atMs: now,
                ...(emailTo.length ? { email: { state: "queued", recipients: emailTo.length, job: "email-" + alertId } } : {}),
              },
              receivedMs: now,
            },
          });
          if (emailTo.length)
            jobs.push({ id: "email-" + alertId, kind: "alert.email", data: { alert: alertId } });
          result = { alert: alertId, created: true, state: "open", ...(emailTo.length ? { emailQueued: true } : {}) };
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
  /** Who receives alert emails for this business. Only people with alert.configure for the business may change it. */
  async configure(token, business, key, input) {
    fields(input, ["email", "enabled", "expected"], ["email", "enabled", "expected"]);
    if (!Array.isArray(input.email) || input.email.length > 10)
      fail("invalid_input", "List up to 10 email addresses");
    const email = [
      ...new Set(
        input.email.map((x) => {
          str(x, "email", 254);
          if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(x.trim()))
            fail("invalid_input", "Invalid email address");
          return x.trim().toLowerCase();
        }),
      ),
    ];
    if (typeof input.enabled !== "boolean")
      fail("invalid_input", "enabled must be true or false");
    if (input.enabled && !email.length)
      fail("invalid_input", "Add at least one address to enable email");
    int(input.expected, "expected revision", 0);
    return this.e.execute(token, "alert.configure", business, key, input, async (s) => {
      const prior = await this.e.store.get(s.tenant, business, "ue-alert-route", "route");
      if ((prior?.revision ?? 0) !== input.expected)
        fail("conflict", "The recipients changed; reload them", 409);
      const data = { email, enabled: input.enabled, updatedBy: s.actor, updatedMs: this.e.store.now() };
      return {
        changes: [{ type: "ue-alert-route", id: "route", expected: prior ? prior.revision : 0, data }],
        events: [{ kind: "alert.route.changed", subject: "route", data: { recipients: email.length, enabled: input.enabled } }],
        result: { revision: input.expected + 1, ...data },
      };
    });
  }
  async route(token, business) {
    const s = await this.e.session(token, "data.read", business);
    const r = await this.e.store.get(s.tenant, business, "ue-alert-route", "route");
    return r ? { revision: r.revision, ...r.data } : { revision: 0, email: [], enabled: false };
  }
  /** Worker step for an "alert.email" job: send one message, then record it on the alert. A failure throws, so the
   * worker retries with backoff and finally marks the job dead; the alert list shows the job's state. */
  async sendEmail(job, token, { mailer, from, consoleUrl } = {}) {
    if (!mailer || !from) fail("destination_denied", "Alert email is not configured", 503);
    const tenant = job.tenant,
      business = job.business;
    const a = await this.e.store.get(tenant, business, "ue-alert", job.data.alert);
    if (!a) fail("not_found", "Alert unavailable", 404);
    if (["sent", "skipped"].includes(a.data.delivery?.email?.state)) return { skipped: "already recorded" };
    const route = await this.e.store.get(tenant, business, "ue-alert-route", "route");
    if (!route?.data.enabled || !route.data.email.length) {
      await this.recordEmail(token, business, job, { state: "skipped", reason: "recipients removed" });
      return { skipped: "no recipients" };
    }
    const d = a.data;
    const info = await mailer.sendMail({
      from,
      to: route.data.email,
      subject: `Care alert: ${d.module} - ${d.rule}`,
      text: [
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
    await this.recordEmail(token, business, job, {
      state: "sent",
      messageId: String(info?.messageId ?? "").slice(0, 200),
      accepted: Array.isArray(info?.accepted) ? info.accepted.length : 0,
    });
    return { sent: true };
  }
  async recordEmail(token, business, job, outcome) {
    return this.e.execute(token, "alert.delivery", business, "email-result-" + job.id, { alert: job.data.alert, ...outcome }, async (s) => {
      const a = await this.e.required(s, business, "ue-alert", job.data.alert);
      return {
        changes: [
          {
            type: "ue-alert",
            id: job.data.alert,
            expected: a.revision,
            data: { ...a.data, delivery: { ...a.data.delivery, email: { ...(a.data.delivery?.email ?? {}), ...outcome, atMs: this.e.store.now() } } },
          },
        ],
        events: [{ kind: "alert.email." + outcome.state, subject: job.data.alert }],
        result: { alert: job.data.alert, ...outcome },
      };
    });
  }
  async alerts(token, business, { state, limit = 100 } = {}) {
    int(limit, "limit", 1, 500);
    const s = await this.e.session(token, "data.read", business);
    const page = await this.e.list(token, business, "ue-alert", { limit });
    const items = [];
    for (const x of page.items.filter((x) => !state || x.data.state === state)) {
      const email = x.data.delivery?.email;
      if (email?.job && email.state === "queued") {
        const j = await this.e.store.read(s.tenant, "SELECT state,attempt,error FROM ue_jobs WHERE tenant=? AND id=? AND business=?", [s.tenant, email.job, business]);
        if (j) email.jobState = { state: j.state, attempts: Number(j.attempt), error: j.error || null };
      }
      items.push({ id: x.id, revision: x.revision, ...x.data });
    }
    return { items, next: page.next ?? null };
  }
}

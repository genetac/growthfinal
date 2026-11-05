let token = "",
  business = "",
  catalog = [],
  selected = new Set(),
  selectionRevision = 0;
const $ = (id) => document.getElementById(id);
const key = () => crypto.randomUUID();
$("command-key").value = key();
function status(message, error = false) {
  $("status").textContent = message;
  $("status").style.color = error ? "#9b2828" : "#176b70";
}
async function request(path, { method = "GET", body } = {}) {
  if (!token) throw Error("Open a private workspace first.");
  const r = await fetch(path, {
    method,
    headers: {
      authorization: "Bearer " + token,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    redirect: "error",
  });
  const x = await r.json();
  if (!r.ok) throw Error(x.error?.message ?? "Request failed");
  return x;
}
const command = (operation, input, commandKey = key()) =>
  request("/v1/command", {
    method: "POST",
    body: { business, operation, key: commandKey, input },
  });
function showModules() {
  const q = $("filter").value.toLowerCase(),
    grid = $("module-grid");
  grid.replaceChildren();
  for (const m of catalog.filter((m) => m.id.includes(q))) {
    const label = document.createElement("label");
    label.className = "module";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = selected.has(m.id);
    input.addEventListener("change", () =>
      input.checked ? selected.add(m.id) : selected.delete(m.id),
    );
    const span = document.createElement("span"),
      name = document.createElement("strong"),
      detail = document.createElement("small");
    name.textContent = m.id;
    detail.textContent =
      m.status +
      " · " +
      (m.group === "expansion-22"
        ? "separate kit prototype"
        : "existing scope reference");
    span.append(name, detail);
    label.append(input, span);
    grid.append(label);
  }
}
async function run(fn) {
  try {
    await fn();
  } catch (e) {
    status(e.message, true);
  }
}
$("access-form").addEventListener("submit", (e) => {
  e.preventDefault();
  run(async () => {
    token = $("token").value;
    business = $("business").value;
    let catalogNote = "";
    try {
      const data = await request("/v1/catalog");
      catalog = data.modules ?? [];
    } catch (e) {
      catalog = [];
      catalogNote = " The module catalog is unavailable: " + e.message;
    }
    selected = new Set();
    selectionRevision = 0;
    try {
      const s = await request(
        "/v1/entity?" +
          new URLSearchParams({
            business,
            type: "module-selection",
            id: "selection",
          }),
      );
      selected = new Set(s.data.selected);
      selectionRevision = s.revision;
    } catch {}
    $("business-node").textContent = business;
    showModules();
    try {
      await loadAlerts();
      await loadRoute();
    } catch (e) {
      $("alert-summary").textContent = "Alerts are not available with this token: " + e.message;
    }
    try {
      await loadHealth();
    } catch (e) {
      $("health-summary").textContent = "Health is not available with this token: " + e.message;
    }
    status(
      "Private workspace opened. Source scope and live acceptance are shown separately." +
        catalogNote,
    );
  });
});
$("business-form").addEventListener("submit", (e) => {
  e.preventDefault();
  run(async () => {
    const x = await command("data.create", {
      type: "business",
      id: business,
      data: {
        name: $("business-name").value,
        location: $("location").value,
        identityConfirmed: $("confirmed").checked,
        identitySource: $("identity-source").value,
      },
    });
    $("records").textContent = JSON.stringify(x, null, 2);
    $("business-node").textContent = $("business-name").value;
    status("Business identity recorded.");
  });
});
const when = (ms) => (ms ? new Date(ms).toLocaleString() : "—");
function emailLine(e) {
  if (!e) return "Not sent (no recipients were set when it opened)";
  if (e.state === "sent") return `Sent to ${e.recipients} recipient(s) · ${when(e.atMs)}`;
  if (e.state === "skipped") return "Not sent: " + (e.reason ?? "skipped");
  const j = e.jobState;
  if (!j) return `Queued for ${e.recipients} recipient(s)`;
  if (j.state === "dead") return `Failed after ${j.attempts} attempt(s) (${j.error ?? "error"}); check the mail settings`;
  if (!j.attempts) return `Waiting to be sent to ${e.recipients} recipient(s)`;
  return `Not sent yet · attempt ${j.attempts}${j.error ? " · last error " + j.error : ""}`;
}
function channelLine(c, noun) {
  if (!c) return null;
  if (c.state === "sent") return `${noun} sent · ${when(c.atMs)}`;
  if (c.state === "skipped") return `${noun} not sent: ${c.reason ?? "skipped"}`;
  const j = c.jobState;
  if (j?.state === "dead") return `${noun} failed after ${j.attempts} attempt(s) (${j.error ?? "error"})`;
  if (j?.attempts) return `${noun} not sent yet · attempt ${j.attempts}${j.error ? " · last error " + j.error : ""}`;
  return `${noun} waiting to be sent`;
}
function escalationLine(x) {
  if (!x) return null;
  if (x.state === "scheduled") return `Escalates at ${when(x.dueMs)} if nobody acknowledges`;
  if (x.state === "not-needed") return "Not needed: acknowledged in time";
  if (x.state === "escalated")
    return [`Escalated ${when(x.atMs)}`, channelLine(x.email, "escalation email"), channelLine(x.webhook, "escalation webhook")].filter(Boolean).join(" · ");
  return x.state;
}
function row(dl, term, value) {
  const dt = document.createElement("dt"),
    dd = document.createElement("dd");
  dt.textContent = term;
  dd.textContent = value;
  dl.append(dt, dd);
}
function alertCard(a) {
  const li = document.createElement("li");
  li.className = "alert";
  li.dataset.state = a.state;
  const head = document.createElement("div"),
    title = document.createElement("strong"),
    chip = document.createElement("span");
  head.className = "alert-head";
  title.textContent = a.kind === "health" ? `Installation health · ${a.installationId} · ${a.rule}` : `${a.module} · ${a.rule}`;
  chip.className = "chip";
  chip.textContent =
    a.state + (a.findingState === "closed" ? (a.kind === "health" ? " · healthy again" : " · check passing again") : "");
  head.append(title, chip);
  const dl = document.createElement("dl");
  row(dl, "Reason", a.reason);
  row(dl, "Opened", new Date(a.openedAt).toLocaleString());
  row(dl, "Installation", `${a.installationId} (${a.runtime})`);
  if (a.recordId) row(dl, "Record", a.recordId);
  if (a.closedReason) row(dl, "Closed", `${a.closedReason} · ${when(Date.parse(a.closedAt))}`);
  row(dl, "Assigned to", a.assignedTo === "business-owners" ? "Business owners" : a.assignedTo);
  row(dl, "Dashboard", "Delivered " + when(a.delivery?.atMs));
  row(dl, "Email", emailLine(a.delivery?.email));
  if (a.delivery?.webhook) row(dl, "Webhook", channelLine(a.delivery.webhook, a.delivery.webhook.target));
  if (a.escalation) row(dl, "Escalation", escalationLine(a.escalation));
  if (a.acknowledgedBy) row(dl, "Acknowledged", `${a.acknowledgedBy} · ${when(a.acknowledgedMs)}${a.acknowledgementNote ? " · " + a.acknowledgementNote : ""}`);
  if (a.resolvedBy) row(dl, "Resolved", `${a.resolvedBy} · ${when(a.resolvedMs)} · ${a.resolutionNote}`);
  li.append(head, dl);
  if (a.state === "open" || a.state === "acknowledged") {
    const form = document.createElement("form"),
      label = document.createElement("label"),
      note = document.createElement("input"),
      button = document.createElement("button");
    const ack = a.state === "open";
    note.id = "note-" + a.id;
    note.maxLength = 500;
    note.required = !ack;
    label.htmlFor = note.id;
    label.textContent = ack ? "Note (optional)" : "What was done (required)";
    label.append(note);
    button.textContent = ack ? "Acknowledge" : "Resolve";
    form.append(label, button);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      run(async () => {
        const input = { alert: a.id, ...(note.value.trim() ? { note: note.value.trim() } : {}) };
        await command(ack ? "alert.acknowledge" : "alert.resolve", input);
        status(ack ? "Alert acknowledged." : "Alert resolved.");
        await loadAlerts();
      });
    });
    li.append(form);
  }
  return li;
}
const HEALTH_WORDS = {
  HEALTHY: "Healthy",
  DEGRADED: "Degraded",
  UNAVAILABLE: "Unavailable",
  UNKNOWN: "Unknown",
  NOT_CONFIGURED: "Not configured",
  NOT_AUTHORIZED: "Not authorised",
  MAINTENANCE: "Maintenance",
  STALE: "Stale",
};
const word = (s) => HEALTH_WORDS[s] ?? "Unknown";
function line(ul, text) {
  const li = document.createElement("li");
  li.textContent = text;
  ul.append(li);
}
function healthCard(d) {
  const li = document.createElement("li"),
    head = document.createElement("div"),
    title = document.createElement("h3"),
    chip = document.createElement("span"),
    ul = document.createElement("ul");
  li.className = "health";
  li.dataset.health = d.state;
  head.className = "alert-head";
  title.textContent = d.title;
  chip.className = "chip";
  chip.textContent = word(d.state);
  head.append(title, chip);
  li.append(head);
  if (d.note) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = d.note;
    li.append(p);
  }
  for (const c of d.components ?? []) line(ul, `${c.name}: ${word(c.state)} · ${c.detail}`);
  for (const r of d.resources ?? [])
    line(ul, `${r.id} (${r.provider}, ${r.ownership}): ${word(r.state)} · checked ${when(r.checkedMs)}${r.reason ? " · " + r.reason : ""}`);
  for (const i of d.installations ?? []) {
    line(ul, `${i.id} (${i.runtime}): ${word(i.state)} · reported ${i.reportedAt ? when(Date.parse(i.reportedAt)) : "never"}`);
    const sub = document.createElement("ul");
    if (i.staleReason) line(sub, i.staleReason);
    for (const c of i.components) line(sub, `${c.name}: ${word(c.state)} · ${c.detail}`);
    if (i.incident) line(sub, `Open health alert since ${when(Date.parse(i.incident.openedAt))} (${i.incident.rule}); see Care alerts.`);
    ul.lastElementChild.append(sub);
  }
  if (ul.childElementCount) li.append(ul);
  return li;
}
async function loadHealth() {
  const x = await request("/v1/health?" + new URLSearchParams({ business }));
  $("health-list").replaceChildren(...x.dimensions.map(healthCard));
  $("health-summary").textContent = `Health for ${business} as of ${when(x.generatedMs)}.`;
}
$("health-form").addEventListener("submit", (e) => {
  e.preventDefault();
  run(loadHealth);
});
async function loadAlerts() {
  const state = $("alert-state").value;
  const x = await request("/v1/alerts?" + new URLSearchParams({ business, ...(state ? { state } : {}) }));
  const items = [...x.items].sort((a, b) => String(b.openedAt).localeCompare(String(a.openedAt)));
  $("alert-list").replaceChildren(...items.map(alertCard));
  $("alert-summary").textContent = x.items.length
    ? `${x.items.length} alert(s) shown for ${business}.`
    : "No alerts in this view.";
}
let routeRevision = 0;
async function loadRoute() {
  const r = await request("/v1/alert-route?" + new URLSearchParams({ business }));
  routeRevision = r.revision;
  $("recipient-email").value = r.email.join(", ");
  $("recipient-enabled").checked = r.enabled;
  const select = $("recipient-webhook"),
    none = document.createElement("option");
  none.value = "";
  none.textContent = "None";
  select.replaceChildren(
    none,
    ...(r.webhookTargets ?? []).map((t) => {
      const o = document.createElement("option");
      o.value = t.id;
      o.textContent = t.label;
      return o;
    }),
  );
  select.value = r.webhook ?? "";
  $("escalate-minutes").value = r.escalateAfterMinutes ?? "";
  $("escalation-email").value = (r.escalationEmail ?? []).join(", ");
  $("recipient-status").textContent = r.revision
    ? `Last changed by ${r.updatedBy} · ${when(r.updatedMs)}.`
    : "No recipients yet; alerts appear here only.";
}
$("alerts-form").addEventListener("submit", (e) => {
  e.preventDefault();
  run(loadAlerts);
});
$("recipients-form").addEventListener("submit", (e) => {
  e.preventDefault();
  run(async () => {
    const email = $("recipient-email").value.split(",").map((x) => x.trim()).filter(Boolean);
    const list = (v) => v.split(",").map((x) => x.trim()).filter(Boolean);
    const minutes = $("escalate-minutes").value.trim();
    const x = await command("alert.configure", {
      email,
      enabled: $("recipient-enabled").checked,
      expected: routeRevision,
      webhook: $("recipient-webhook").value || null,
      escalateAfterMinutes: minutes ? Number(minutes) : null,
      escalationEmail: list($("escalation-email").value),
    });
    routeRevision = x.revision;
    status("Recipients saved.");
    await loadRoute();
  });
});
$("filter").addEventListener("input", showModules);
$("save-selection").addEventListener("click", () =>
  run(async () => {
    const x = await command("catalog.select", {
      id: "selection",
      selected: [...selected].sort(),
      expected: selectionRevision,
    });
    selectionRevision = x.revision;
    $("selection-status").textContent =
      x.selected.length +
      " scopes selected; this is a proposal, with no automatic installation.";
  }),
);
$("records-form").addEventListener("submit", (e) => {
  e.preventDefault();
  run(async () => {
    $("records").textContent = JSON.stringify(
      await request(
        "/v1/entities?" +
          new URLSearchParams({
            business,
            type: $("record-type").value,
            limit: "100",
          }),
      ),
      null,
      2,
    );
  });
});
$("audit").addEventListener("click", () =>
  run(async () => {
    $("audit-output").textContent = JSON.stringify(
      await request("/v1/audit?" + new URLSearchParams({ business })),
      null,
      2,
    );
  }),
);
$("command-form").addEventListener("submit", (e) => {
  e.preventDefault();
  run(async () => {
    const x = await command(
      $("operation").value,
      JSON.parse($("command-input").value),
      $("command-key").value,
    );
    $("command-output").textContent = JSON.stringify(x, null, 2);
    $("command-key").value = key();
    status("Command completed.");
  });
});

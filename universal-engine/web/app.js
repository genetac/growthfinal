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
    const data = await request("/v1/catalog");
    catalog = data.modules ?? [];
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
    status(
      "Private workspace opened. Source scope and live acceptance are shown separately.",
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

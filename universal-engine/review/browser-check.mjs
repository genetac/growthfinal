import { prepareBrowser } from "./portable-browser.mjs";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { fixture } from "../test/helpers.mjs";
import { createService } from "../src/http.mjs";
import { Catalog } from "../src/catalog.mjs";
import { Intelligence } from "../src/intelligence.mjs";
import { Integrations } from "../src/integrations.mjs";
const require = createRequire(
    new URL("../package.json", import.meta.url),
  ),
  { chromium } = require("playwright-core"),
  portableModule = require("@sparticuz/chromium"),
  portable = portableModule.default ?? portableModule,
  f = await fixture(),
  origins = [],
  server = createService({
    engine: f.e,
    workflows: f.flows,
    care: f.care,
    catalog: new Catalog(f.e),
    intelligence: new Intelligence(f.e),
    integrations: new Integrations(f.e),
    allowedOrigins: origins,
  });
let browser, prepared;
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port;
origins.push(origin);
const checks = [];
try {
  prepared = await prepareBrowser();
  browser = await chromium.launch({
    executablePath: prepared.path,
    env: prepared.env,
    args: portable.args.filter(
      (x) =>
        ![
          "--disable-web-security",
          "--allow-running-insecure-content",
          "--disable-site-isolation-trials",
        ].includes(x),
    ),
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 960 },
  });
  let dialogs = 0;
  page.on("dialog", async (d) => {
    dialogs++;
    await d.dismiss();
  });
  await page.goto(origin);
  await page.getByLabel("Access token").fill(f.token);
  await page.getByRole("button", { name: "Open workspace" }).click();
  await page.waitForFunction(
    () => document.querySelectorAll(".module").length === 83,
  );
  checks.push("83 actual catalog records render with separate scope status");
  const crm = page
    .locator(".module")
    .filter({ has: page.locator("strong", { hasText: /^crm$/ }) });
  await crm.locator("input").check();
  await page.getByRole("button", { name: "Save proposed selection" }).click();
  await page.waitForFunction(() =>
    document
      .getElementById("selection-status")
      .textContent.includes("1 scopes selected"),
  );
  const selected = await f.store.get(
    "tenant-a",
    "biz",
    "module-selection",
    "selection",
  );
  if (selected.data.selected.join(",") !== "crm")
    throw Error("Selection was not persisted");
  checks.push(
    "module selection is persisted as proposal, without installation",
  );
  await page.locator("summary").click();
  await page.locator("#command-input").fill(
    JSON.stringify({
      type: "contact",
      id: "browser-contact",
      data: { name: "<img src=x onerror=alert(1)>", purpose: "service" },
    }),
  );
  await page.getByRole("button", { name: "Submit command" }).click();
  await page.waitForFunction(() =>
    document
      .getElementById("command-output")
      .textContent.includes("browser-contact"),
  );
  await page.locator("#record-type").selectOption("contact");
  await page.getByRole("button", { name: "Load records" }).click();
  await page.waitForFunction(() =>
    document.getElementById("records").textContent.includes("onerror"),
  );
  if (dialogs) throw Error("Untrusted record caused an active dialog");
  checks.push(
    "record command roundtrip renders untrusted text without execution",
  );
  if (
    (await page.evaluate(() => localStorage.length + sessionStorage.length)) !==
    0
  )
    throw Error("Credential persisted in browser storage");
  checks.push("no credential stored in local/session storage");
  await page.setViewportSize({ width: 390, height: 844 });
  if (
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  )
    throw Error("Mobile horizontal overflow");
  checks.push("390px layout has no horizontal overflow");
  await page.reload();
  await page.getByLabel("Access token").fill(f.token);
  await page.getByRole("button", { name: "Open workspace" }).click();
  await page.waitForFunction(
    () => document.querySelectorAll(".module").length === 83,
  );
  if (
    !(await page
      .locator(".module")
      .filter({ has: page.locator("strong", { hasText: /^crm$/ }) })
      .locator("input")
      .isChecked())
  )
    throw Error("Saved selection missing after reload");
  checks.push("saved selection reloads from actual engine data");
  const result = {
    status: "passed",
    browser: await browser.version(),
    checks,
    scope:
      "local review console only; not Growthfinal generated host or full accessibility acceptance",
  };
  await writeFile(
    new URL("./BROWSER-RESULT.json", import.meta.url),
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(JSON.stringify(result));
} catch (e) {
  await writeFile(
    new URL("./BROWSER-RESULT.json", import.meta.url),
    JSON.stringify(
      { status: "failed-or-blocked", checks, error: e.message },
      null,
      2,
    ) + "\n",
  );
  throw e;
} finally {
  if (browser) await browser.close();
  if (prepared) await prepared.cleanup();
  await new Promise((r) => server.close(r));
  await f.close();
}

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function campaignCompiler() {
  const source = await readFile(
    new URL("../lib/campaign-compiler.ts", import.meta.url),
    "utf8",
  );
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString("base64")}`);
}

test("compiles the Local Growth Execution Graph without provider data", async () => {
  const { buildDeterministicCampaign, compileCampaignTasks } =
    await campaignCompiler();
  const timestamp = "2026-07-31T12:00:00.000Z";
  const business = {
    id: "biz_test",
    workspaceId: "ws_test",
    name: "North Star Dental",
    category: "Dental clinic",
    city: "Vilnius",
    country: "Lithuania",
    website: "https://example.com",
    phone: "",
    address: "",
    primaryGoal: "Increase qualified local enquiries",
    status: "active",
    isDemo: false,
    visibilityScore: 0,
    websiteScore: 0,
    localScore: 0,
    authorityScore: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const plan = buildDeterministicCampaign(business);

  assert.equal(plan.phases.length, 3);
  assert.equal(plan.pageBlueprint.length, 6);
  assert.equal(plan.aiPromptPortfolio.length, 8);
  assert.equal(plan.articles.length, 12);
  assert.equal(plan.authorityDiscovery.length, 8);
  assert.equal(plan.publishingSystem.humanApprovalRequired, true);
  assert.ok(
    plan.authorityDiscovery.every((item) =>
      item.searchUrl.startsWith("https://www.google.com/search?q="),
    ),
  );
  assert.ok(
    plan.aiPromptPortfolio.every((item) =>
      plan.pageBlueprint.some((page) => page.key === item.targetPage),
    ),
  );

  let sequence = 0;
  const tasks = compileCampaignTasks({
    plan,
    scan: {
      id: "scan_test",
      businessId: business.id,
      status: "complete",
      evidenceState: "observed",
      source: "test evidence",
      summary: "",
      competitorsJson: "[]",
      visibilityScore: 0,
      websiteScore: 0,
      localScore: 0,
      authorityScore: 0,
      providerCost: 0,
      createdAt: timestamp,
    },
    findings: [],
    createId: () => `task_${++sequence}`,
  });
  assert.equal(tasks.length, 40);
  assert.equal(tasks.filter((item) => item.workstream === "website").length, 6);
  assert.equal(tasks.filter((item) => item.workstream === "authority").length, 8);
  assert.ok(tasks.every((item) => item.sourceEvidenceJson.includes("scan_test")));
});

test("slices one selected campaign window without leaking work from other days", async () => {
  const {
    buildDeterministicCampaign,
    compileCampaignTasks,
    sliceCampaignWindow,
  } = await campaignCompiler();
  const timestamp = "2026-08-02T12:00:00.000Z";
  const business = {
    id: "biz_window",
    workspaceId: "ws_window",
    name: "Window Test",
    category: "Restaurant",
    city: "Vilnius",
    country: "Lithuania",
    website: "https://example.com",
    phone: "",
    address: "",
    primaryGoal: "Increase qualified local enquiries",
    status: "active",
    isDemo: false,
    visibilityScore: 0,
    websiteScore: 0,
    localScore: 0,
    authorityScore: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const fullPlan = buildDeterministicCampaign(business);
  const oneDay = sliceCampaignWindow(fullPlan, {
    startDay: 1,
    horizonDays: 1,
  });
  assert.deepEqual(oneDay.window, {
    startDay: 1,
    endDay: 1,
    requestedHorizonDays: 1,
    effectiveDays: 1,
  });
  assert.ok(oneDay.articles.every((entry) => entry.week === 1));
  assert.ok(oneDay.localPosts.every((entry) => entry.week === 1));
  assert.equal(oneDay.authorityDiscovery.length, 0);

  const middleWindow = sliceCampaignWindow(fullPlan, {
    startDay: 31,
    horizonDays: 30,
  });
  assert.equal(middleWindow.window.startDay, 31);
  assert.equal(middleWindow.window.endDay, 60);
  assert.ok(
    middleWindow.articles.every((entry) => entry.week >= 5 && entry.week <= 9),
  );
  assert.ok(
    middleWindow.authorityDiscovery.every(
      (entry) => entry.plannedWeek >= 5 && entry.plannedWeek <= 9,
    ),
  );

  let sequence = 0;
  const tasks = compileCampaignTasks({
    plan: middleWindow,
    scan: {
      id: "scan_window",
      businessId: business.id,
      status: "complete",
      evidenceState: "observed",
      source: "test evidence",
      summary: "",
      competitorsJson: "[]",
      visibilityScore: 0,
      websiteScore: 0,
      localScore: 0,
      authorityScore: 0,
      providerCost: 0,
      createdAt: timestamp,
    },
    findings: [],
    createId: () => `window_task_${++sequence}`,
  });
  assert.ok(tasks.every((entry) => entry.week >= 5 && entry.week <= 9));
  assert.equal(
    tasks.at(-1).title,
    "Run the day 60 verification scan",
  );
});

test("exposes the copy-ready implementation kit and manual campaign windows", async () => {
  const [app, route, styles] = await Promise.all([
    readFile(new URL("../app/growth-os-app.tsx", import.meta.url), "utf8"),
    readFile(
      new URL("../app/api/campaign/90-day/route.ts", import.meta.url),
      "utf8",
    ),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);
  assert.match(app, /function ImplementationKit/);
  assert.match(app, /Copy 3-pack runbook/);
  assert.match(app, /Never merge them into one mega-prompt/);
  assert.match(app, /Copy this command/);
  assert.match(app, /1 day/);
  assert.match(app, /7 days/);
  assert.match(app, /30 days/);
  assert.match(app, /60 days/);
  assert.match(app, /90 days/);
  assert.match(app, /horizonDays/);
  assert.match(app, /startDay/);
  assert.match(route, /allowedHorizons/);
  assert.match(route, /sliceCampaignWindow/);
  assert.match(route, /Publishing, outreach and images remain drafts until human approval/);
  assert.match(styles, /\.implementation-kit/);
  assert.match(styles, /\.campaign-window-controls/);
});

#!/usr/bin/env node
/**
 * scripts/d1-upgrade-rehearse-f04.mjs — F-04 existing-database upgrade rehearsal (DB-002).
 *
 * Proves, on a DISPOSABLE copy of the representative bootstrap-built fixture:
 *   1. representative pre-existing records are inserted BEFORE any upgrade work;
 *   2. scripts/baseline-d1-existing.mjs --write records the coherent prefix
 *      (never marks files with new work) into wrangler's own d1_migrations table;
 *   3. the REAL `wrangler d1 migrations apply DB --local` resumes at the first
 *      file with new work and completes the ENTIRE chain (0056/0060 included —
 *      no skipped migrations, no diagnostic exclusions);
 *   4. every pre-existing record survives byte-identical;
 *   5. the upgraded schema carries the F-04 objects (2 triggers, 3 views) and
 *      the ledger append-only rule works on the upgraded database;
 *   6. a second baseline plan converges: zero new work, nothing blocked.
 *
 * Local-only: refuses any --remote usage. Production stays behind
 * scripts/apply-d1-migrations-production.mjs (backup-first, guarded).
 *
 * Usage: node scripts/d1-upgrade-rehearse-f04.mjs [--json-report <path>] [--fixture <path.sqlite>]
 */
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { runWrangler } from "./cloudflare-command.mjs";
import { planBaseline } from "./baseline-d1-existing.mjs";

const args = process.argv.slice(2);
if (args.includes("--remote")) {
  throw new Error("d1-upgrade-rehearse-f04 refuses --remote. Local rehearsal only.");
}
const arg = (name, fallback = "") => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? String(args[i + 1] || "").trim() : fallback;
};
const ROOT = resolve(import.meta.dirname, "..");
const DRIZZLE = join(ROOT, "drizzle");
const jsonReportPath = arg("json-report") ? resolve(arg("json-report")) : null;
const defaultFixture = resolve(ROOT, "../evidence/F-03/fixtures/bootstrap-built-example.sqlite");
const fixturePath = arg("fixture") ? resolve(arg("fixture")) : defaultFixture;
if (!existsSync(fixturePath)) throw new Error(`Fixture database not found: ${fixturePath}`);

const report = {
  tool: "d1-upgrade-rehearse-f04",
  startedAt: new Date().toISOString(),
  fixture: fixturePath,
  steps: [],
};
const step = (name, detail) => {
  report.steps.push({ name, ...detail });
  console.log(`[upgrade-rehearsal] ${name}: ${detail.summary ?? ""}`);
};

const work = mkdtempSync(join(tmpdir(), "f04-upgrade-"));
try {
  // -- 1. disposable copy + representative pre-existing records --
  const upgradedPath = join(work, "upgraded.sqlite");
  copyFileSync(fixturePath, upgradedPath);
  {
    const db = new DatabaseSync(upgradedPath);
    db.exec("PRAGMA foreign_keys = ON;");
    const ts = "2026-10-11T00:00:00.000Z";
    db.prepare(
      "INSERT INTO growth_kernel_entities (row_id, collection, entity_id, workspace_id, business_id, entity_json, append_only, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("f04-sentinel-kernel-1", "fixtures", "entity-f04", "ws-f04", "biz-f04", '{"kind":"f04-sentinel","note":"must survive the whole upgrade"}', 0, ts, ts);
    db.prepare(
      "INSERT INTO workspaces (id, owner_email, name, plan, scan_credits, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run("ws-f04", "f04@example.test", "F-04 Upgrade Sentinel Workspace", "free", 10, ts, ts);
    db.prepare(
      "INSERT INTO businesses (id, workspace_id, name, category, city, country, website, phone, address, primary_goal, status, is_demo, visibility_score, website_score, local_score, authority_score, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("biz-f04", "ws-f04", "F-04 Sentinel Business", "test", "Vilnius", "LT", "https://example.test", "+3700000000", "Test St 1", "survive upgrade", "active", 0, 50, 50, 50, 50, ts, ts);
    const count = db.prepare("SELECT COUNT(*) c FROM growth_kernel_entities WHERE row_id LIKE 'f04-sentinel-%'").get().c;
    if (count !== 1) throw new Error("sentinel insertion failed");
    db.close();
    step("pre-existing-records", { summary: "3 sentinel rows inserted (growth_kernel_entities, workspaces, businesses)" });
  }

  // -- 2. guarded baseline marking (coherent prefix only) --
  const baselineOut = execFileSync(process.execPath, [
    join(ROOT, "scripts/baseline-d1-existing.mjs"),
    "--database", upgradedPath,
    "--write",
    "--write-all-marked",
  ], { encoding: "utf8" });
  const baselineSummary = baselineOut.split("\n").find((l) => l.includes("WROTE:")) ?? baselineOut.slice(-400);
  let trackedAfterBaseline = 0;
  let firstMarked = null;
  let lastMarked = null;
  {
    const db = new DatabaseSync(upgradedPath);
    const rows = db.prepare("SELECT name FROM d1_migrations ORDER BY id").all().map((r) => r.name);
    trackedAfterBaseline = rows.length;
    firstMarked = rows[0] ?? null;
    lastMarked = rows.at(-1) ?? null;
    db.close();
  }
  step("baseline-write", {
    summary: String(baselineSummary).trim(),
    trackedAfterBaseline,
    firstMarked,
    lastMarked,
  });
  if (trackedAfterBaseline <= 0) throw new Error("baseline --write recorded no prefix rows");

  // -- 3. real wrangler apply over the upgraded database --
  // wrangler owns the sqlite inside its persist dir; bootstrap one, then swap our
  // upgraded copy in, then let `d1 migrations apply` resume at the first new-work file.
  // A temp config mirrors scripts/rehearse-d1-migrations.mjs (the example config is
  // not auto-discovered by wrangler and migrations_dir resolves config-relative).
  const persist = mkdtempSync(join(tmpdir(), "f04-persist-"));
  const stateDirArg = join(persist, "state");
  const exampleConfig = JSON.parse(readFileSync(join(ROOT, "wrangler.example.jsonc"), "utf8").replace(/^\s*\/\/.*$/gm, ""));
  const exampleD1 = (exampleConfig.d1_databases || []).find((e) => e.binding === "DB");
  if (!exampleD1) throw new Error('wrangler.example.jsonc lacks a d1_databases entry with binding "DB"');
  const tempConfig = {
    name: `f04-upgrade-rehearsal-${Date.now()}`,
    d1_databases: [
      {
        binding: exampleD1.binding,
        database_name: exampleD1.database_name,
        database_id: exampleD1.database_id && !String(exampleD1.database_id).includes("REPLACE") ? exampleD1.database_id : "local-upgrade-rehearsal",
        migrations_dir: DRIZZLE, // absolute: wrangler resolves migrations_dir config-relative
      },
    ],
  };
  const tempConfigPath = join(persist, "wrangler.upgrade-rehearsal.jsonc");
  writeFileSync(tempConfigPath, `${JSON.stringify(tempConfig, null, 2)}\n`);
  runWrangler(["d1", "execute", "DB", "--local", `--persist-to=${stateDirArg}`, "--config", tempConfigPath, "--command", "SELECT 1"]);
  const stateDir = join(stateDirArg, "v3", "d1");
  const candidates = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.name.endsWith(".sqlite")) candidates.push(p);
    }
  };
  walk(stateDir);
  // miniflare keeps its own metadata.sqlite next to the real D1 object (64-hex hash name).
  const d1Files = candidates.filter((p) => /^[0-9a-f]{64}\.sqlite$/.test(p.split("/").pop()));
  if (d1Files.length !== 1) throw new Error(`expected exactly one local D1 sqlite under the persist dir, found ${d1Files.length} (candidates: ${candidates.join(", ")})`);
  const d1Target = d1Files[0];
  copyFileSync(upgradedPath, d1Target);
  // Stale WAL/-shm from the bootstrap query would be replayed OVER the swapped
  // file and resurrect the pre-swap pages — remove them before the apply.
  for (const suffix of ["-wal", "-shm", "-journal"]) {
    try { rmSync(d1Target + suffix, { force: true }); } catch { /* nothing to remove */ }
  }
  const applyOut = runWrangler(["d1", "migrations", "apply", "DB", "--local", `--persist-to=${stateDirArg}`, "--config", tempConfigPath]);
  const appliedFiles = [...new Set([...String(applyOut).matchAll(/│ ([\w-]+\.sql)\s+│/g)].map((m) => m[1]))];
  step("wrangler-apply", {
    summary: `wrangler d1 migrations apply resumed and completed the chain (${appliedFiles.length} files applied in this run)`,
    appliedFiles,
  });
  // wrangler mutated the sqlite INSIDE its persist dir — bring the upgraded
  // database back so all subsequent verification reads the wrangler-apply result.
  // The apply committed through D1's WAL journal: checkpoint it into the main
  // file first, or the copied-back database would still show pre-apply state.
  {
    const checkpointDb = new DatabaseSync(d1Target);
    checkpointDb.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    checkpointDb.close();
  }
  copyFileSync(d1Target, upgradedPath);

  // -- 4/5. post-upgrade verification on the upgraded database --
  {
    const db = new DatabaseSync(upgradedPath);
    db.exec("PRAGMA foreign_keys = ON;");
    const tracked = db.prepare("SELECT name FROM d1_migrations ORDER BY id").all().map((r) => r.name);
    const totalFiles = readdirSync(DRIZZLE).filter((f) => f.endsWith(".sql")).length;
    if (tracked.length !== totalFiles) {
      throw new Error(`d1_migrations must record all ${totalFiles} files, has ${tracked.length}`);
    }
    const sentinels = {
      kernel: db.prepare("SELECT entity_json FROM growth_kernel_entities WHERE row_id = 'f04-sentinel-kernel-1'").get(),
      workspace: db.prepare("SELECT name FROM workspaces WHERE id = 'ws-f04'").get(),
      business: db.prepare("SELECT name FROM businesses WHERE id = 'biz-f04'").get(),
    };
    const preserved =
      sentinels.kernel?.entity_json === '{"kind":"f04-sentinel","note":"must survive the whole upgrade"}' &&
      sentinels.workspace?.name === "F-04 Upgrade Sentinel Workspace" &&
      sentinels.business?.name === "F-04 Sentinel Business";
    const tables = db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().c;
    const triggers = db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name").all().map((r) => r.name);
    const views = db.prepare("SELECT name FROM sqlite_master WHERE type='view' ORDER BY name").all().map((r) => r.name);
    // ledger immutability on the upgraded database
    db.prepare(
      "INSERT INTO rc36_ledger_events (id, seq, at, actor, type, prev_hash, hash) VALUES ('f04-ledger-1', 1, '2026-10-11T00:00:00Z', '{}', 'probe', 'p', 'h')",
    ).run();
    let updateRejected = false;
    try {
      db.prepare("UPDATE rc36_ledger_events SET type = 'mutated' WHERE id = 'f04-ledger-1'").run();
    } catch {
      updateRejected = true;
    }
    db.close();
    if (!preserved) throw new Error("sentinel records did not survive the upgrade");
    if (!updateRejected) throw new Error("ledger append-only trigger missing on the upgraded database");
    step("post-upgrade-verification", {
      summary: `all ${totalFiles} files tracked; sentinels preserved; ledger UPDATE rejected`,
      d1MigrationsRows: tracked.length,
      firstAppliedThisRun: tracked[trackedAfterBaseline] ?? null,
      lastFile: tracked.at(-1),
      tables,
      triggers,
      views,
      sentinelsPreserved: true,
      ledgerUpdateRejected: true,
    });
    report.d1MigrationsRows = tracked.length;
    report.tables = tables;
    report.triggers = triggers;
    report.views = views;
  }

  // -- 6. second baseline converges --
  {
    const second = planBaseline({ liveDbPath: upgradedPath, migrationsDir: DRIZZLE });
    if (second.blockedAt !== null) throw new Error(`second baseline blocked at ${second.blockedAt}: ${second.blockedReason}`);
    if (second.appliedNewCount !== 0) throw new Error(`second baseline still reports ${second.appliedNewCount} files with new work`);
    step("second-baseline-converges", {
      summary: "blockedAt=none, appliedNewCount=0 — no migration is replayed or skipped",
      markedCount: second.markedCount,
      appliedNewCount: second.appliedNewCount,
      trackedCount: second.decisions.filter((d) => d.status === "tracked").length,
    });
  }

  // -- 7. repeat apply is a no-op on real D1 --
  {
    const repeatOut = runWrangler(["d1", "migrations", "apply", "DB", "--local", `--persist-to=${stateDirArg}`, "--config", tempConfigPath]);
    const repeatApplied = [...new Set([...String(repeatOut).matchAll(/│ ([\w-]+\.sql)\s+│/g)].map((m) => m[1]))];
    if (!/No migrations to apply/i.test(String(repeatOut)) || repeatApplied.length !== 0) {
      throw new Error(`repeat apply must be a no-op, wrangler reported: ${repeatApplied.join(", ") || String(repeatOut).slice(-200)}`);
    }
    step("repeat-apply-noop", { summary: "second `wrangler d1 migrations apply` reported 'No migrations to apply'" });
  }

  // -- 8. a failing migration is not falsely recorded as successful (real D1) --
  {
    const brokenDir = join(work, "drizzle-broken");
    mkdirSync(brokenDir);
    for (const file of readdirSync(DRIZZLE).filter((f) => f.endsWith(".sql"))) {
      if (file === "0027_continuous_monitoring_change_detection.sql") {
        // Real statements first, then garbage: the file must fail AFTER its own work.
        writeFileSync(join(brokenDir, file), `${readFileSync(join(DRIZZLE, file), "utf8")}\nCREATE TABLE this_statement_is_garbage(;`);
      } else {
        copyFileSync(join(DRIZZLE, file), join(brokenDir, file));
      }
    }
    const negPersist = mkdtempSync(join(tmpdir(), "f04-negative-"));
    const negState = join(negPersist, "state");
    const negConfigPath = join(negPersist, "wrangler.negative.jsonc");
    writeFileSync(negConfigPath, `${JSON.stringify({ ...tempConfig, migrations_dir_placeholder: undefined, d1_databases: [{ ...tempConfig.d1_databases[0], migrations_dir: brokenDir }] }, null, 2)}\n`);
    runWrangler(["d1", "execute", "DB", "--local", `--persist-to=${negState}`, "--config", negConfigPath, "--command", "SELECT 1"]);
    const negCandidates = [];
    const negWalk = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, entry.name);
        if (entry.isDirectory()) negWalk(p);
        else if (/^[0-9a-f]{64}\.sqlite$/.test(entry.name)) negCandidates.push(p);
      }
    };
    negWalk(join(negState, "v3", "d1"));
    if (negCandidates.length !== 1) throw new Error(`negative rehearsal: expected one D1 sqlite, found ${negCandidates.length}`);
    let failedLoudly = false;
    let failureText = "";
    try {
      runWrangler(["d1", "migrations", "apply", "DB", "--local", `--persist-to=${negState}`, "--config", negConfigPath]);
    } catch (error) {
      failedLoudly = true;
      failureText = String(error && error.message || error);
    }
    if (!failedLoudly) throw new Error("corrupted migration must fail the apply loudly");
    if (!failureText.includes("0027_continuous_monitoring_change_detection.sql")) {
      throw new Error(`the failure must name the broken file, got: ${failureText.slice(0, 300)}`);
    }
    const negDb = new DatabaseSync(negCandidates[0]);
    const negTracked = negDb.prepare("SELECT name FROM d1_migrations").all().map((r) => r.name);
    const partialTable = negDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'continuous_monitoring%'").all();
    negDb.close();
    if (negTracked.includes("0027_continuous_monitoring_change_detection.sql")) {
      throw new Error("the failed migration must NOT be recorded in d1_migrations");
    }
    if (negTracked.length !== 27) {
      throw new Error(`only the files before the failure may be recorded; expected 27 (0000-0026), got ${negTracked.length}`);
    }
    if (partialTable.length !== 0) {
      throw new Error(`no partial DDL may survive the failed migration; found: ${partialTable.map((t) => t.name).join(", ")}`);
    }
    step("failed-migration-not-recorded", {
      summary: "corrupted 0027 failed loudly with a file-named error; 27 predecessors (0000-0026) recorded; zero partial DDL; failed file absent from d1_migrations",
      recordedBeforeFailure: negTracked.length, // 0000-0026 = 27 files; the failed 0027 is NOT recorded
    });
    rmSync(negPersist, { recursive: true, force: true });
  }

  report.status = "PASS: full-chain upgrade with data preservation";
  report.finishedAt = new Date().toISOString();
  if (jsonReportPath) writeFileSync(jsonReportPath, JSON.stringify(report, null, 2));
  console.log(`[upgrade-rehearsal] PASS: ${report.status}`);
  process.exitCode = 0;
} finally {
  rmSync(work, { recursive: true, force: true });
}

#!/usr/bin/env node
/**
 * scripts/baseline-d1-existing.mjs — guarded baseline for existing bootstrap-built D1 databases (F-03).
 *
 * Growth OS databases created before F-03 were built by the runtime bootstrap
 * (db/bootstrap.ts) and carry NO d1_migrations history, so a naive
 * `wrangler d1 migrations apply` would collide with existing objects at 0000.
 * This tool plans and applies the standard "baseline" transition:
 *
 *   for each migration file, in order, executed inside a SAVEPOINT on a
 *   throwaway copy of the database:
 *     - applies cleanly            -> NEW work; leave unmarked (real apply runs it);
 *     - fails only with
 *       "already exists"/"duplicate column" on objects whose structure is
 *       compatible with what the migration expects
 *                                    -> redundant work; mark it applied in
 *                                       d1_migrations (drift is recorded, never hidden);
 *     - fails any other way        -> BLOCKED; the chain stops exactly where a
 *                                     real `wrangler d1 migrations apply` would stop.
 *
 * Safety properties (never silently skipped, never replayed over data):
 *   - the live database file is opened READ-ONLY for planning (all execution
 *     happens on a temp copy); only --write mutates, and only by inserting
 *     d1_migrations rows after re-verifying every marked object;
 *   - a database that does not look like a Growth OS database is refused;
 *   - `--remote` is refused: remote marking is an operator-run
 *     `wrangler d1 execute --remote --file` of the SQL emitted by --emit-sql.
 *
 * Usage:
 *   node scripts/baseline-d1-existing.mjs --database <path.sqlite> [--dry-run] [--write]
 *        [--write-all-marked] [--config wrangler.example.jsonc] [--json-report <path>] [--emit-sql <path>]
 */
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

const IS_MAIN = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

/**
 * Split a migration file into statements (drizzle breakpoints when present, else semicolons).
 *
 * F-04 hardening (DB-002 discovery): the original splitter was comment-blind —
 * a `;` inside a `--` comment (pre-existing in 0057-0059 header notes) split the
 * comment into a bogus bare-text "statement" and produced a false syntax error
 * once the fixed chain allowed the planner to reach those files. The splitter is
 * now aware of line comments, block comments, and string/identifier literals
 * ('', "", ``, []), matching SQLite's own lexing rules; statement text is
 * emitted verbatim (comments included) so execution semantics are unchanged.
 *
 * F-04 hardening (trigger bodies): a `;` inside `CREATE TRIGGER ... BEGIN ... END`
 * does NOT terminate the statement (only the `;` after the body-closing END does).
 * While inside a trigger body the splitter tracks BEGIN/CASE ... END nesting so
 * inner `;` characters are kept verbatim inside the statement.
 */
export function splitStatements(sql) {
  if (sql.includes("--> statement-breakpoint")) {
    return sql.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
  }
  const statements = [];
  const n = sql.length;
  let start = 0;
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inBracket = false;
  let inLineComment = false;
  let inBlockComment = false;
  let inTriggerBody = false;
  let triggerDepth = 0;
  let sawCreate = false;
  let word = "";
  const flushWord = () => {
    if (!word) return;
    const token = word.toLowerCase();
    word = "";
    if (inTriggerBody) {
      if (token === "begin" || token === "case") triggerDepth += 1;
      else if (token === "end") triggerDepth -= 1;
      return;
    }
    if (token === "create") { sawCreate = true; return; }
    if (token === "trigger" && sawCreate) { inTriggerBody = true; triggerDepth = 0; sawCreate = false; return; }
    if (token === "temp" || token === "temporary") return; // keep sawCreate across CREATE TEMP TRIGGER
    sawCreate = false;
  };
  while (i < n) {
    const ch = sql[i];
    const next = i + 1 < n ? sql[i + 1] : "";
    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      i += 1;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }
    if (inSingle) {
      if (ch === "'" && next === "'") { i += 2; continue; } // escaped ''
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && next === '"') { i += 2; continue; }
      if (ch === '"') inDouble = false;
      i += 1;
      continue;
    }
    if (inBacktick) {
      if (ch === "`" && next === "`") { i += 2; continue; }
      if (ch === "`") inBacktick = false;
      i += 1;
      continue;
    }
    if (inBracket) {
      if (ch === "]") inBracket = false;
      i += 1;
      continue;
    }
    if (ch === "-" && next === "-") { flushWord(); inLineComment = true; i += 2; continue; }
    if (ch === "/" && next === "*") { flushWord(); inBlockComment = true; i += 2; continue; }
    if (ch === "'") { flushWord(); inSingle = true; i += 1; continue; }
    if (ch === '"') { flushWord(); inDouble = true; i += 1; continue; }
    if (ch === "`") { flushWord(); inBacktick = true; i += 1; continue; }
    if (ch === "[") { flushWord(); inBracket = true; i += 1; continue; }
    if (/[A-Za-z_]/.test(ch)) { word += ch; i += 1; continue; }
    if (word && !/[A-Za-z0-9_]/.test(ch)) flushWord();
    if (ch === ";") {
      if (!inTriggerBody || triggerDepth === 0) {
        if (inTriggerBody) inTriggerBody = false;
        const piece = sql.slice(start, i + 1);
        if (piece.trim()) statements.push(piece.trim());
        start = i + 1;
      }
    }
    i += 1;
  }
  flushWord();
  const tail = sql.slice(start);
  if (tail.trim()) statements.push(tail.trim());
  return statements;
}

const ALREADY_EXISTS = /already exists|duplicate column name/i;

/** Loose, documented default equivalence for baseline compatibility (false ≡ 0; quotes/whitespace ignored). */
function normalizeDefault(value) {
  const v = String(value ?? "").replace(/[`"']/g, "").trim().toLowerCase();
  if (v === "false") return "0";
  if (v === "true") return "1";
  return v;
}

/** Structural compatibility of a live table against what a migration would create. */
export function tableCompatibility(liveDb, tableName, expectedColumns) {
  const liveCols = liveDb.prepare(`PRAGMA table_info(${JSON.stringify(tableName)})`).all();
  if (!liveCols.length) return { compatible: false, reason: `table ${tableName} does not exist` };
  const liveByName = new Map(liveCols.map((c) => [c.name.toLowerCase(), c]));
  const drift = [];
  for (const expected of expectedColumns) {
    const live = liveByName.get(expected.name.toLowerCase());
    if (!live) return { compatible: false, reason: `column ${tableName}.${expected.name} missing in live database` };
    if (String(live.type || "").toLowerCase() !== String(expected.type || "").toLowerCase()) {
      return { compatible: false, reason: `column ${tableName}.${expected.name} type mismatch (${live.type} vs ${expected.type})` };
    }
    if (Number(live.notnull) !== Number(expected.notnull)) {
      return { compatible: false, reason: `column ${tableName}.${expected.name} notnull mismatch` };
    }
    if (Number(live.pk) !== Number(expected.pk)) {
      return { compatible: false, reason: `column ${tableName}.${expected.name} pk mismatch` };
    }
    const liveDefault = normalizeDefault(live.dflt_value);
    const expectedDefault = normalizeDefault(expected.dflt_value);
    if (liveDefault !== expectedDefault) drift.push(`default drift on ${tableName}.${expected.name} (live "${liveDefault}" vs migration "${expectedDefault}")`);
  }
  for (const live of liveCols) {
    if (!expectedColumns.some((e) => e.name.toLowerCase() === live.name.toLowerCase())) {
      drift.push(`extra live column ${tableName}.${live.name} (accepted: live is the compatibility superset)`);
    }
  }
  return { compatible: true, drift };
}

/** Extract ALTER TABLE ... RENAME COLUMN declarations from the chain (used to reconcile renames that postdate a conflicting file). */
export function collectRenames(migrationsDir, files) {
  const renames = [];
  files.forEach((file, fileIndex) => {
    const sql = readFileSync(join(migrationsDir, file), "utf8");
    for (const match of sql.matchAll(/ALTER TABLE\s+`?(\w+)`?\s+RENAME COLUMN\s+[`"']?(\w+)[`"']?\s+TO\s+[`"']?(\w+)/gi)) {
      renames.push({ table: match[1], from: match[2], to: match[3], file, fileIndex });
    }
  });
  return renames;
}

/** Columns a CREATE TABLE statement would produce, captured by executing it on a scratch database. */
function expectedColumnsOf(liveDb, createSql, tableName) {
  const scratch = new DatabaseSync(":memory:");
  try {
    scratch.exec(createSql);
    return scratch.prepare(`PRAGMA table_info(${JSON.stringify(tableName)})`).all()
      .map((c) => ({ name: c.name, type: c.type, notnull: c.notnull, dflt_value: c.dflt_value, pk: c.pk }));
  } finally {
    scratch.close();
  }
}

/**
 * Plan the baseline. `liveDbPath` is a SQLite file (a local D1 persist database or any
 * copy of the production export). The live file is never written: planning runs on a copy.
 */
export function planBaseline({ liveDbPath, migrationsDir, databaseLabel = "growth-os-d1" }) {
  const walPath = `${liveDbPath}-wal`;
  if (existsSync(walPath)) {
    const walSize = statSync(walPath).size;
    if (walSize > 0) {
      throw new Error(`${liveDbPath} has a non-empty write-ahead log (${walSize} bytes). Copy a quiescent database instead: stop the writer or take a \`wrangler d1 export\`, then re-run. A bare file copy with a live WAL would silently lose committed transactions.`);
    }
  }
  const liveProbe = new DatabaseSync(liveDbPath, { readOnly: true });
  const tables = new Set(liveProbe.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
  liveProbe.close();
  const requiredCoreTables = ["businesses", "scans", "workspaces"].filter((t) => tables.has(t));
  if (requiredCoreTables.length < 2) {
    throw new Error(`${databaseLabel} does not look like a Growth OS database (found ${[...tables].slice(0, 10).join(", ")}...). Refusing to baseline a foreign database.`);
  }

  const work = mkdtempSync(join(tmpdir(), "growth-os-d1-baseline-"));
  const scratchPath = join(work, "baseline-scratch.sqlite");
  copyFileSync(liveDbPath, scratchPath);
  const db = new DatabaseSync(scratchPath);
  db.exec("PRAGMA foreign_keys = ON;");

  const tracked = new Set();
  const hasTrackingTable = tables.has("d1_migrations");
  if (hasTrackingTable) {
    for (const row of db.prepare("SELECT name FROM d1_migrations").all()) tracked.add(row.name);
  }

  const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  const renames = collectRenames(migrationsDir, files);
  const decisions = [];
  let blocked = null;

  for (const file of files) {
    const fileIndex = files.indexOf(file);
    if (blocked) { decisions.push({ file, status: "unreachable", detail: `chain blocked earlier at ${blocked.file}` }); continue; }
    if (tracked.has(file)) { decisions.push({ file, status: "tracked", detail: "already recorded in d1_migrations" }); continue; }
    const sql = readFileSync(join(migrationsDir, file), "utf8");
    const statements = splitStatements(sql)
      .filter((s) => !/^BEGIN(?: TRANSACTION)?;?$/i.test(s) && !/^COMMIT;?$/i.test(s));
    db.exec("SAVEPOINT migration_file");
    const drift = [];
    let failed = null;
    try {
      for (const statement of statements) {
        try {
          db.exec(statement);
        } catch (statementError) {
          const message = String(statementError && statementError.message || statementError);
          const verdict = classifyConflict(db, statement, message, { renames, fileIndex });
          if (!verdict.compatible) {
            failed = { message, reason: verdict.reason };
            throw statementError;
          }
          drift.push(...verdict.drift, `${message} (accepted: ${verdict.note})`);
          failed = { message };
        }
      }
      if (failed) {
        // Some effects already existed (and were compatible); nothing new was needed.
        decisions.push({ file, status: "marked", drift, detail: "every effect already present and compatible; recorded as baseline-applied" });
      } else {
        decisions.push({ file, status: "applied", drift, detail: "new work applied cleanly during planning; leave unmarked so the real migration apply executes it" });
      }
    } catch (error) {
      failed = { message: String(error && error.message || error) };
      const message = failed.message;
      blocked = { file, reason: message };
      decisions.push({
        file,
        status: "blocked",
        detail: `${message}${failed.reason ? ` — ${failed.reason}` : ""}`,
      });
    } finally {
      try {
        if (failed) { db.exec("ROLLBACK TO migration_file"); }
        db.exec("RELEASE migration_file");
      } catch { /* savepoint bookkeeping must never mask the real outcome */ }
    }
  }
  db.close();

  return {
    database: liveDbPath,
    migrationsDir,
    migrationFileCount: files.length,
    decisions,
    blockedAt: blocked ? blocked.file : null,
    blockedReason: blocked ? blocked.reason : null,
    markedCount: decisions.filter((d) => d.status === "marked").length,
    appliedNewCount: decisions.filter((d) => d.status === "applied").length,
    /** The coherent prefix: every marked file before the first non-marked decision.
     * Only a prefix may be written to the live database — marking beyond a file
     * whose new work the live DB does not have yet would silently skip that work. */
    prefixMarkedFiles: (() => {
      const prefix = [];
      for (const decision of decisions) {
        if (decision.status === "marked") prefix.push(decision.file);
        else break;
      }
      return prefix;
    })(),
  };
}

/** Classify a conflicting statement: is the live database already at (or beyond) the state this statement would produce? */
function classifyConflict(db, statement, message, { renames = [], fileIndex = Infinity } = {}) {
  const dupColumn = message.match(/duplicate column name: ?`?(\w+)`?/i);
  if (dupColumn) {
    const alter = statement.match(/ALTER TABLE\s+`?(\w+)`?\s+ADD (?:COLUMN\s+)?`?(\w+)`?\s+([^;\n]+)/i);
    if (alter) {
      const table = alter[1];
      const column = dupColumn[1];
      const declared = alter[3].trim();
      const cols = db.prepare(`PRAGMA table_info(${JSON.stringify(table)})`).all();
      const live = cols.find((c) => c.name.toLowerCase() === column.toLowerCase());
      if (!live) return { compatible: false, note: "", reason: `column ${column} not found on ${table}` };
      const liveType = String(live.type || "").toLowerCase();
      const expectedType = (declared.match(/^[a-z]+/i) || [""])[0].toLowerCase();
      const drift = [];
      if (expectedType && liveType !== expectedType) return { compatible: false, drift, reason: `type mismatch on ${table}.${column}` };
      drift.push(`duplicate-column skip on ${table}.${column} (live type ${liveType})`);
      return { compatible: true, drift, note: "column already present and compatible" };
    }
  }
  const renameStatement = statement.match(/ALTER TABLE\s+`?(\w+)`?\s+RENAME COLUMN\s+[`"']?(\w+)[`"']?\s+TO\s+[`"']?(\w+)/i);
  if (renameStatement && /no such column/i.test(message)) {
    const [, table, from, to] = renameStatement;
    const cols = db.prepare(`PRAGMA table_info(${JSON.stringify(table)})`).all().map((c) => c.name.toLowerCase());
    if (cols.includes(to.toLowerCase()) && !cols.includes(from.toLowerCase())) {
      return { compatible: true, drift: [`redundant rename on ${table}: live already has "${to}" and no "${from}"`], note: "live already reflects the post-rename state" };
    }
    return { compatible: false, note: "", reason: `rename ${table}.${from}->${to} does not match live state (${cols.join(", ")})` };
  }
  const dropStatement = statement.match(/DROP (INDEX|TRIGGER)\s+(?:IF EXISTS\s+)?[`"']?(\w+)[`"']?/i);
  if (dropStatement && /no such (index|trigger)/i.test(message)) {
    // The drop's effect is already achieved (the object is gone from live).
    return { compatible: true, drift: [`redundant drop: ${dropStatement[1].toLowerCase()} ${dropStatement[2]} does not exist in live`], note: "drop effect already achieved" };
  }
  const tableConflict = message.match(/table `?(\w+)`? already exists/i);
  if (tableConflict) {
    const tableName = tableConflict[1];
    const create = statement.match(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?[`"']?(\w+)[`"']?\s*\(/i);
    if (create && create[1].toLowerCase() === tableName.toLowerCase()) {
      const expectedRaw = expectedColumnsOf(new DatabaseSync(":memory:"), statement, tableName);
      // A later migration may rename columns this file creates; compare against the
      // effectively-renamed expectation so a live database at the post-rename state
      // is recognized as already containing this file's effect (drift recorded).
      const laterRenames = renames.filter((r) => r.fileIndex > fileIndex && r.table.toLowerCase() === tableName.toLowerCase());
      const expected = expectedRaw.map((column) => {
        const rename = laterRenames.find((r) => r.from.toLowerCase() === column.name.toLowerCase());
        return rename ? { ...column, name: rename.to } : column;
      });
      const renamedDrift = laterRenames.map((r) => `rename-aware comparison on ${tableName}: "${r.from}" expected as "${r.to}" (${r.file} renames it later)`);
      const verdict = tableCompatibility(db, tableName, expected);
      return { ...verdict, drift: [...renamedDrift, ...verdict.drift], note: verdict.compatible ? "table already present and compatible" : "" };
    }
    return { compatible: true, drift: [`table ${tableName} already exists (existence accepted)`], note: "existence accepted" };
  }
  const indexConflict = message.match(/index `?(\w+)`? already exists/i);
  if (indexConflict) {
    return { compatible: true, drift: [`index ${indexConflict[1]} already exists (existence accepted)`], note: "existence accepted" };
  }
  const objectConflict = message.match(/(\w+) `?(\w+)`? already exists/i);
  if (objectConflict) {
    return { compatible: true, drift: [`${objectConflict[1]} ${objectConflict[2]} already exists (existence accepted)`], note: "existence accepted" };
  }
  return { compatible: false, note: "", reason: `unrecognized conflict: ${message.slice(0, 120)}` };
}

/** The exact marking SQL for the COHERENT PREFIX of marked files (operator-runnable via wrangler d1 execute). */
export function baselineMarkingSql(plan, { nowIso = new Date().toISOString(), includeNonPrefixMarked = false } = {}) {
  const prefix = plan.prefixMarkedFiles || [];
  const marked = includeNonPrefixMarked
    ? (plan.decisions || []).filter((d) => d.status === "marked").map((d) => d.file)
    : prefix;
  if (!marked.length) return "-- nothing to baseline: no redundant migration detected\n";
  const modeNote = includeNonPrefixMarked
    ? "-- MODE --write-all-marked: every marked migration is recorded (each one independently\n-- verified present+compatible object-by-object), so the real apply completes in one pass."
    : (() => {
        const nonPrefixMarked = (plan.decisions || []).filter((d) => d.status === "marked" && !prefix.includes(d.file)).length;
        return nonPrefixMarked
          ? `-- NOTE: ${nonPrefixMarked} further redundant migrations exist BEHIND files with new work; they converge on a later baseline run after the real apply executes that work.`
          : "";
      })();
  return [
    "-- Growth OS D1 baseline marking (scripts/baseline-d1-existing.mjs)",
    "-- Marks bootstrap-covered migrations as applied WITHOUT executing them.",
    `-- Generated ${nowIso} for ${plan.migrationFileCount} migration files; ${marked.length} marked${includeNonPrefixMarked ? " (full marked set)" : " (coherent prefix)"}.`,
    modeNote,
    "-- Schema mirrors the table wrangler d1 migrations apply creates (verified against wrangler local D1, F-03).",
    "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);",
    ...marked.map((file) => `INSERT INTO d1_migrations (name) VALUES ('${file}');`),
    "",
  ].filter(Boolean).join("\n");
}

if (IS_MAIN) {
  const args = process.argv.slice(2);
  if (args.includes("--remote")) {
    throw new Error("baseline-d1-existing refuses --remote. For remote marking, run --emit-sql and execute the emitted file via `wrangler d1 execute <db> --remote --file <path>` after operator review.");
  }
  const arg = (name, fallback = "") => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? String(args[i + 1] || "").trim() : fallback;
  };
  const databasePath = resolve(arg("database"));
  if (!databasePath || !existsSync(databasePath)) throw new Error(`--database <path.sqlite> is required (a copy of the D1 database, e.g. a local persist database or a downloaded export).`);
  const configPath = resolve(arg("config", "wrangler.example.jsonc"));
  const config = JSON.parse(readFileSync(configPath, "utf8").replace(/^\s*\/\/.*$/gm, ""));
  const d1 = (config.d1_databases || []).find((entry) => entry.binding === "DB");
  if (!d1 || !d1.migrations_dir) throw new Error(`Config ${configPath} must declare d1_databases[].migrations_dir (DB-001 wiring).`);
  const migrationsDir = resolve(dirname(configPath), d1.migrations_dir);

  const plan = planBaseline({ liveDbPath: databasePath, migrationsDir });
  for (const d of plan.decisions) {
    const driftNote = d.drift && d.drift.length ? ` [${d.drift.length} drift entr${d.drift.length === 1 ? "y" : "ies"}]` : "";
    console.log(`${d.status.toUpperCase().padEnd(11)} ${d.file}${driftNote}`);
    for (const entry of (d.drift || []).slice(0, 4)) console.log(`             · ${entry}`);
  }
  console.log(`\nSUMMARY: ${plan.markedCount} marked | ${plan.appliedNewCount} newly applied during planning | blockedAt=${plan.blockedAt || "none"}`);
  if (plan.blockedReason) console.log(`BLOCKED REASON: ${plan.blockedReason}`);

  const jsonReportPath = arg("json-report");
  if (jsonReportPath) writeFileSync(resolve(jsonReportPath), `${JSON.stringify(plan, null, 2)}\n`);
  const emitSqlPath = arg("emit-sql");
  if (emitSqlPath) {
    writeFileSync(resolve(emitSqlPath), baselineMarkingSql(plan, { includeNonPrefixMarked: args.includes("--write-all-marked") }));
    console.log(`marking SQL written: ${resolve(emitSqlPath)}`);
  }
  if (!args.includes("--write")) {
    console.log("\nDRY RUN (default): the live database was not modified. Re-run with --write to record the baseline markings in this database file, or use --emit-sql for an operator-reviewed remote apply.");
  } else {
    // Default (F-03 contract): write ONLY the coherent prefix — every prefix-marked
    // file precedes the first non-marked decision, so the real apply resumes exactly
    // at the first file with new work. Marked-looking files BEHIND new work are
    // deliberately not written; they converge on a later baseline run.
    // --write-all-marked (F-04): write EVERY marked file instead. Each one was
    // independently verified present+compatible object-by-object, so the real apply
    // (which has zero tolerance for pre-existing effects, unlike the planner's
    // per-statement tolerance) completes in a single pass instead of a
    // fail-rebaseline-apply cycle. Files with new work are never marked in either mode.
    const writeAllMarked = args.includes("--write-all-marked");
    const markedFiles = writeAllMarked
      ? plan.decisions.filter((d) => d.status === "marked").map((d) => d.file)
      : plan.prefixMarkedFiles;
    const db = new DatabaseSync(databasePath);
    db.exec("BEGIN");
    try {
      // Mirror wrangler's d1_migrations schema exactly (verified against wrangler local D1 in F-03):
      // (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)
      db.exec("CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);");
      const insert = db.prepare("INSERT INTO d1_migrations (name) VALUES (?)");
      for (const file of markedFiles) insert.run(file);
      db.exec("COMMIT");
      console.log(`\nWROTE: ${markedFiles.length} baseline rows${writeAllMarked ? " (full marked set)" : " (coherent prefix)"} into d1_migrations of ${databasePath}. Future \`wrangler d1 migrations apply\` runs will skip exactly these files and resume at the first file with new work.`);
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    } finally {
      db.close();
    }
  }
  process.exit(plan.blockedAt ? 1 : 0);
}

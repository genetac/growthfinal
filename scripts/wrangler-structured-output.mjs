import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { runWrangler } from "./cloudflare-command.mjs";

export function runWranglerStructured(args, { label = "wrangler", inherit = true } = {}) {
  const dir = resolve(".growth-os-certification/wrangler-output");
  mkdirSync(dir, { recursive: true });
  const safe = label.replace(/[^a-z0-9_-]+/gi,"-").toLowerCase();
  const file = resolve(dir, `${Date.now()}-${safe}.ndjson`);
  rmSync(file, { force: true });
  runWrangler(args, { inherit, env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: file } });
  const records = [];
  if (existsSync(file)) {
    for (const line of readFileSync(file,"utf8").split(/\r?\n/).map(v=>v.trim()).filter(Boolean)) {
      try { records.push(JSON.parse(line)); } catch { /* keep command result authoritative */ }
    }
  }
  return { file, records };
}

export function versionIdFromStructured(records, expectedType = "version-upload") {
  const matches = records.filter((r)=>r?.type === expectedType && (r.version_id || r.versionId));
  return String(matches.at(-1)?.version_id || matches.at(-1)?.versionId || "").trim();
}

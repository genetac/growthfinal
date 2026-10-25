import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

export function wranglerBinary() {
  const local = resolve("node_modules/.bin/wrangler");
  if (!existsSync(local)) throw new Error("Local Wrangler is unavailable. Run `npm run install:ci` on a networked machine first; v1.0 RC will not download a floating CLI during production operations.");
  return local;
}

export function runWrangler(args, options = {}) {
  const command = process.platform === "win32" ? process.execPath : wranglerBinary();
  const commandArgs = process.platform === "win32" ? [resolve("node_modules/wrangler/bin/wrangler.js"), ...args] : args;
  const result = spawnSync(command, commandArgs, { encoding: "utf8", stdio: options.inherit ? "inherit" : "pipe", maxBuffer: 32 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0) {
    const detail = String(result.stderr || result.stdout || result.error?.message || "").trim();
    throw new Error(`wrangler ${args.join(" ")} failed${detail ? `: ${detail}` : ""}`);
  }
  return String(result.stdout || "");
}

import { existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { runWrangler } from "./cloudflare-command.mjs";

const outdir = resolve(".growth-os-certification/worker-dry-run");
rmSync(outdir, { recursive: true, force: true });
runWrangler(["deploy", "--dry-run", `--outdir=${outdir}`], { inherit: true });
if (!existsSync(outdir)) throw new Error("Wrangler dry-run did not create the expected bundle inspection directory.");
console.log(`PASS: Wrangler dry-run bundle created at ${outdir}`);

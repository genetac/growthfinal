/**
 * In-process module-resolution hooks so behavioral tests can import the app's
 * TS modules (which use the "@/..." alias and "cloudflare:workers") under
 * plain `node --experimental-strip-types`.
 *
 *  - "@/db"             -> tests/helpers/stub-db.mjs  (drizzle over the D1 shim)
 *  - "cloudflare:workers" -> tests/helpers/stub-workers-env.mjs
 *  - "@/x/y"            -> <repo>/x/y(.ts|.tsx|.mjs)  (real modules)
 *  - relative, no extension -> probe ".ts"/".tsx"/".mjs"/"/index.ts"
 *
 * Usage:  import "./helpers/alias-loader.mjs";  (must run before app imports)
 */
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
// Behavioral route fixtures explicitly exercise the local installation mode.
// Hosted denial cases override this per scenario; production has no test bypass.
process.env.GROWTH_OS_LOCAL ??= 'true';
const STUB_DB = pathToFileURL(path.join(REPO_ROOT, "tests/helpers/stub-db.mjs")).href;
const STUB_WORKERS = pathToFileURL(
  path.join(REPO_ROOT, "tests/helpers/stub-workers-env.mjs"),
).href;

const EXTENSIONS = [".ts", ".tsx", ".mts", ".mjs"];

function resolveWithExtensions(base) {
  if (path.extname(base)) return existsSync(base) ? base : null;
  for (const ext of EXTENSIONS) {
    if (existsSync(base + ext)) return base + ext;
  }
  if (existsSync(path.join(base, "index.ts"))) return path.join(base, "index.ts");
  return existsSync(base) ? base : null;
}

registerHooks({
  load(url, context, nextLoad) {
    // Vite supports repository JSON imports without Node's import attributes.
    // Keep the authentic JSON values while running complete service modules.
    if (url.startsWith('file:') && url.endsWith('.json') && !context.importAttributes?.type) {
      const file = fileURLToPath(url);
      if (file.startsWith(REPO_ROOT + path.sep)) return { format: 'module', source: `export default ${readFileSync(file, 'utf8')};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier === "cloudflare:workers") {
      return { url: STUB_WORKERS, shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      const rel = specifier.slice(2);
      if (rel === "db") return { url: STUB_DB, shortCircuit: true };
      const base = path.join(REPO_ROOT, rel);
      const resolved = resolveWithExtensions(base);
      if (resolved) return { url: pathToFileURL(resolved).href, shortCircuit: true };
      throw new Error(`alias-loader: cannot resolve ${specifier}`);
    }
    // Extensionless relative/absolute specifiers: probe TS extensions.
    if (
      !path.isAbsolute(specifier) &&
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !path.extname(specifier)
    ) {
      const base = context.parentURL
        ? path.join(path.dirname(fileURLToPath(context.parentURL)), specifier)
        : path.resolve(specifier);
      const resolved = resolveWithExtensions(base);
      if (resolved) return { url: pathToFileURL(resolved).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

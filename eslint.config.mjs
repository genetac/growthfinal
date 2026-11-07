import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Scout standalone product folder: scout/extension/ is a generated,
    // byte-pinned copy of the canonical extension runtime (kept current by
    // `npm run scout:sync`) and scout/dist/ is
    // build output — neither is editable source.
    "scout/extension/**",
    "scout/dist/**",
    // Client overlays are typechecked inside their generated runtime kits.
    "client-runtime-adapters/overlays/**",
    // Customer value engine: plain TypeScript run with node type stripping, tested in its own suites.
    "engagement/**",
    // Imported expansion reference and historical review package tooling.
    // The operator engine's runtime and tests have separate checks.
    "universal-engine/expansion-reference/**",
    "universal-engine/review/**",
  ]),
  {
    files: [
      "tests/**/*.{js,cjs}",
      "**/companion/**/*.js",
      "scripts/**/*.cjs",
      // Root-level CommonJS modules (e.g. platform-runtime.cjs) are loaded via
      // require() by their consumers (package.json scripts and .cjs tests), so
      // require is their module system, matching the scripts/**/*.cjs decision above.
      "*.cjs",
    ],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
]);

export default eslintConfig;

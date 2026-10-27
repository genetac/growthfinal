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
    // byte-pinned copy of the canonical extension runtime (drift-guarded by
    // tests/scout-standalone-extension-sync.test.mjs) and scout/dist/ is
    // build output — neither is editable source.
    "scout/extension/**",
    "scout/dist/**",
    // Client overlays are typechecked inside their generated runtime kits.
    "client-runtime-adapters/overlays/**",
    // The engagement preview compiles against an installed Node kit.
    "presentation-demos/engagement-preview/**",
    "presentation-demos/module-map-preview/**",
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

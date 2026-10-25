import { existsSync } from "node:fs";
import vinext from "vinext";
import { defineConfig } from "vite";
import hostingConfig from "./.openai/hosting.json" with { type: 'json' };
import { sites } from "./build/sites-vite-plugin.ts";
import { localWorkerVars } from './build/local-worker-vars.ts';

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID =
  "00000000-0000-4000-8000-000000000000";

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";

const localBindingConfig = {
  main: "./worker/index.ts",
  ...(process.env.GROWTH_OS_LOCAL === 'true' ? { vars: localWorkerVars(process.env) } : {}),
  compatibility_date: "2026-08-17",
  // vinext's SSR shims import node:async_hooks — the local workerd runtime
  // needs nodejs_compat or dev fails to start (live-probe readiness fix).
  compatibility_flags: ["nodejs_compat"],
  version_metadata: { binding: "CF_VERSION_METADATA" },
  observability: {
    enabled: true,
    logs: { enabled: true, invocation_logs: true },
    traces: { enabled: true, head_sampling_rate: 1 },
  },
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: "site-creator-d1",
          database_id: SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: "site-creator-r2",
        },
      ]
    : [],
  durable_objects: {
    bindings: [
      {
        name: "BUSINESS_COORDINATOR",
        class_name: "BusinessCoordinator",
      },
    ],
  },
  migrations: [
    {
      tag: "v9.36-business-coordinator",
      new_sqlite_classes: ["BusinessCoordinator"],
    },
  ],
  workflows: [
    {
      binding: "GROWTH_ACTION_WORKFLOW",
      name: "growth-os-action-v936",
      class_name: "GrowthActionWorkflow",
    },
  ],
  queues: {
    producers: [
      {
        binding: "EXECUTION_QUEUE",
        queue: "growth-os-execution-v936",
      },
    ],
    consumers: [
      {
        queue: "growth-os-execution-v936",
        max_batch_size: 10,
        max_batch_timeout: 5,
        max_retries: 5,
        dead_letter_queue: "growth-os-execution-v936-dlq",
        retry_delay: 15,
      },
    ],
  },
  triggers: {
    crons: ["* * * * *"],
  },
};

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";
  // Local development does not need Cloudflare's remote Request.cf metadata.
  // Disabling that fetch avoids an unnecessary network dependency on startup.
  process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= "false";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    server: {
      host: "0.0.0.0",
      allowedHosts: ["terminal.local"],
      // Chromium locks profile databases on Windows. Test profiles and evidence
      // are runtime output, never application modules to watch for HMR.
      watch: {
        ignored: ["**/.growth-os-browser-profile/**", "**/.growth-os-collector-profile/**", "**/artifacts/browser/**", "**/artifacts/verification/**"],
        ...(isCodexSeatbeltSandbox ? { useFsEvents: false, usePolling: true } : {}),
      },
      // The owner's preview panel proxies this dev server through a different
      // public origin. Cross-origin dev resources are only unlocked when the
      // runtime explicitly opts in (the sandbox preview sets this flag);
      // default local launches keep Vite's strict origin checking.
      ...(process.env.GROWTH_OS_PREVIEW_PROXY === "1"
        ? { cors: { origin: true } }
        : {}),
    },
    plugins: [
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        inspectorPort: false,
        ...(existsSync("./wrangler.jsonc")
          ? {
              configPath: "./wrangler.jsonc",
              ...(process.env.GROWTH_OS_LOCAL === 'true' ? {
                config: (config: import('@cloudflare/vite-plugin').WorkerConfig) => ({ vars: { ...config.vars, ...localBindingConfig.vars } }),
              } : {}),
            }
          : { config: localBindingConfig }),
      }),
    ],
  };
});

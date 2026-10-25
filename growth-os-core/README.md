# Growth OS Shared Core v0.7.0

This directory contains shared Growth OS engine packages, contracts, event and AI orchestration code.

## Canonical product layout

The repository root is now the **single canonical Scout + Growth OS surface**. It contains `manifest.json`, `background.js`, `sidepanel.*`, `dossier.*` and the full Growth OS SaaS application. There is intentionally **no second copy** under `growth-os-core/apps/extension`.

Shared packages remain here so Scout and Growth OS can use the same contracts and engine logic without duplicating the browser runtime.

- `packages/core-engine` — scan orchestration and metric truth logic
- `packages/contracts` — canonical contracts
- `packages/ai-orchestrator` — provider boundaries
- `packages/storage-adapters` / `packages/event-system` — platform adapters
- root `/mobile` route — canonical installable mobile web/PWA surface
- `apps/local-cloud` — local development bridge
- `infra` — reference infrastructure

Provider credentials remain runtime values and must never be committed.

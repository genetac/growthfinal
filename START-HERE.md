# Growth OS Unified — Commercial Converged Start Here

This folder is the **single canonical master** for the complete Scout + Growth OS platform.

## Open this folder, not a subproject

The correct folder contains, at the same level:

- `manifest.json`
- `package.json`
- `background.js`
- `app/`
- `worker/`
- `lib/`
- `growth-os-core/`
- `drizzle/`
- `scout-source-reach.js`
- `scout-research-orchestrator.js`
- `scout-evidence-graph.js`
- `scout-growth-os.js`
- `scout-legacy-rc34-bridge.js`
- `START_GROWTH_OS.bat`

Do not open historical release folders as separate projects. RC34–RC40 are now capabilities/history inside this one source tree.

## Windows launch

1. Extract the ZIP, preferably to `C:\dev\Growth-OS-Unified`.
2. Install Node.js 22.13+.
3. Double-click `START_GROWTH_OS.bat`.
4. Let the launcher install locked dependencies on first run if needed.
5. Use the URL written by the launcher / `GROWTH_OS_URL.txt`.

If you previously hit Windows `write EOF` / workerd / Miniflare issues, keep the project outside OneDrive, use Node 22 LTS, and use the bundled launcher. WSL2 remains a fallback when virtualization is available.

## VS Code

Open the root folder or run `OPEN_IN_VSCODE.bat`.

Useful terminal commands:

```bat
npm.cmd ci
npm.cmd run test:platform
npm.cmd run dev -- --host 127.0.0.1 --port 4173
```

## Scout extension

Load the **same root folder** as an unpacked extension. The canonical extension service worker is `background.js`.

The service worker loads the mature Scout/competitive-intelligence runtime and then the RC35–RC40 platform layer via `scout-platform-loader.js`.

## Unified intelligence bridge

The bridge `scout-legacy-rc34-bridge.js` synchronizes canonical Scout research into the new platform without throwing away the mature RC34 research pipeline:

```text
canonical Scout job
→ normalized SourceObservation
→ Evidence / Claim
→ Digital Twin
→ opportunities / Market Memory
→ Research Orchestrator when requested
```

Bridge failures are isolated so they do not block the canonical Scout research save path.

## Commercial UI and AI

- `/app` opens the lead-first CSI-13 commercial workspace.
- `/app/advanced` preserves the full Growth OS console.
- `/ai-router` configures server-side AI routes. DeepSeek defaults to `deepseek-v4-flash`; use `deepseek-v4-pro` when you explicitly want the stronger reasoning route.
- From a researched business in `/app`, use **Run AI certification** before relying on live generated client copy. The certification uses canonical dossier evidence and performs no external send/publish action.

## What to read first

1. `docs/current/CANONICAL-STATE.md` — current precedence when older RC/CSI docs disagree.
2. `docs/current/HANDOFF-RECONCILIATION-2026-09-14.md` — what the older completion handoff got right, what is already complete, and what remains.
3. `README.md`
4. `docs/current/GROWTH-OS-FINAL-IMPLEMENTATION-BLUEPRINT.md`
5. `docs/current/RC34-CONTRACT-MANIFEST.md`
6. `docs/provenance/proprietary-core-engineering-scan.json`
7. `docs/provenance/source-provenance-full.json`

## Platform certification

Run:

```bash
npm run test:platform
```

This covers the RC35–RC40 kernel plus actual RC34 observation/audit integration and the full-product compatibility bridge.

Then, after `npm ci`, run the complete application gate:

```bash
npm test
```

Do not declare the whole web/worker product certified solely from the platform suites; the full gate also includes typecheck, lint, build, and the mature test runner.

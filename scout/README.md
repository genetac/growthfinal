# Growth OS Scout — Standalone Product Home

Growth OS Scout is the Chrome MV3 extension that researches businesses, captures
public evidence, diagnoses competitive gaps, compiles implementation packages,
and verifies changes — from Google Maps and business websites, without ranking
promises.

This folder is Scout's **product home** for standalone distribution.

## Export-and-it-works

Take this whole `scout/` folder out of the unified tree (copy it, zip it, send
it — whatever the distribution needs) and it works on its own:

- **`scout/extension/`** — a ready, Chrome-loadable Scout runtime copy. Load it
  via `chrome://extensions` → Developer mode → **Load unpacked**. No build
  step, no dependencies, nothing else needed.
- **`scout/dist/Growth-OS-Scout-v<version>.zip`** — the shareable archive
  (rebuilt any time with one command, see below).

`extension/` is a derived, provenance-stamped copy of the canonical extension
source (which stays at the unified root — the single editable source). It is
regenerated with `npm run scout:sync`. Run it after every extension change,
so the Scout you export is exactly the Scout the platform runs. (The drift test
that used to enforce this was finished and deleted in test stage 1; see
`tests/archive/stage-1.json`.)

## One-command build

From the repo root (or from this folder):

```bash
npm run scout:build          # or: cd scout && npm run build
```

Outputs (gitignored, rebuilt fresh every run):

| Output | Purpose |
| --- | --- |
| `scout/dist/Growth-OS-Scout-v<version>.zip` | Shareable archive — direct send, hosted download, or store upload |
| `scout/dist/Growth-OS-Scout-v<version>/` | Unpacked folder — load directly via `chrome://extensions` |

Every build prints the zip size, SHA-256, file count, and the embedded Scout
source fingerprint for release notes and verification.

## Install (customer, 60 seconds)

1. Unzip `Growth-OS-Scout-v<version>.zip` — or just use `scout/extension/`.
2. Open `chrome://extensions` in Chrome 116+.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the extension folder.
5. Pin Scout from the puzzle-piece menu and click the icon to open the launcher.

The extension runs entirely locally in that mode. Connecting it to a hosted
Growth OS platform is optional (see "Hosted origin wiring").

## Distribution channels

| Channel | Path | Notes |
| --- | --- | --- |
| Export from unified | copy/zip this `scout/` folder | `scout/extension/` loads immediately; `scout/dist` zip optional. |
| Hosted SaaS download | `/extension` page → `/downloads/Growth-OS-Scout-v<version>.zip` | License-gated by the platform (`/api/extension/license`, Stripe checkout via `/api/billing/extension-checkout`). Refresh the served zip with `npm run package:scout`. |
| Direct zip | `scout/dist/Growth-OS-Scout-v<version>.zip` | `npm run scout:build` output. Byte-parity with the hosted artifact (same canonical packager + validation gate). |
| Chrome Web Store | `npm run validate:web-store`, then upload the zip | Zip already passes `--kind scout` archive validation. |

## Hosted origin wiring (SaaS)

When Scout should talk to your hosted Growth OS deployment, build with an
origin so the packaged manifest's `externally_connectable` matches it:

```bash
node scout/build.mjs --hosted-origin https://app.your-domain.com
# or persist it: set hostedOrigin in product.config.json, then rebuild
```

The origin must be an HTTPS origin without a path. The same origin is embedded
into the packaged `product.config.json`, so the extension auto-targets the
right platform.

## Versioning rules

- `product.config.json` → `scoutVersion` is the canonical Scout version.
- `scout/package.json` → `version` must match it; `build.mjs` hard-fails on drift.
- `extensionRuntimeVersion` (manifest runtime, e.g. `9.67.1.0`) is bumped only
  when the extension runtime itself changes.

## Maintenance rules for this folder

- Never edit files inside `scout/extension/` by hand — it is generated.
  Change the canonical source at the unified root, then run `npm run scout:sync`.
- The sync test in the regression suite compares every file (set + SHA-256)
  against the canonical root, so a stale copy cannot ship silently.
- `scout/dist/` is gitignored build output; `scout/extension/` is committed on
  purpose (it is what makes the exported folder work with zero commands).

## Validation gates (already wired)

- `node scripts/validate-release-archive.mjs --kind scout <zip>` — archive
  integrity, extension-only contents, provenance fingerprint match, runtime
  checksums, stable MV3 manifest key.
- `npm run validate:web-store` — store-readiness pass.
- Every `scout/build.mjs` run executes the `--kind scout` gate automatically
  because it delegates to the canonical packager.

## SaaS packaging checklist (sell Scout standalone)

1. Bump `scoutVersion` (and `scout/package.json`) if needed.
2. `npm run scout:build -- --hosted-origin https://app.your-domain.com`
3. `npm run scout:sync` (refresh the committed `scout/extension/` copy).
4. Quote the printed SHA-256 + fingerprint in the release note.
5. Upload the zip to your download endpoint / store listing.
6. Keep the hosted zip fresh: `npm run package:scout` copies the same artifact
   into `public/downloads/` for the `/extension` page.

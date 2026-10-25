# Client runtimes: rc.15 source and current adapters

Current downloads/generated projects select adapter 3 (`growth3`) in `public/client-kits/registry.json`. The [backend/visual review](BACKEND-VISUAL-ALIGNMENT.md) records its later outbox, dependency and admin repairs. The rc.15 source observations below retain their original scope.

The three supplied rc.15 archives now back the current delivery packages in
Growth OS. The package cards, compiler source release, implementation exports,
generated health route and read-only reference path all use rc.15. Saved package
IDs, module selections and preview addresses keep the same schema; no database
migration or client credential change is needed for this package update.

## What changed from rc.14

- The visual editor's left/centre/right controls position the selected block's
  small toolbar, rather than docking the separate style panel. The alignment is
  remembered in the browser. `SelectionOverlay.tsx`, `StyleBar.tsx` and
  `device-store.ts` are retained byte-for-byte from the supplied Node archive.
- Getspace and Render carry rebuilt frontend assets containing that editor fix.
  Their 198 exported public files match each other and are preserved unchanged
  in their respective kits.
- The PHP application copies remain identical across the three supplied packages.
  Their only PHP code change from rc.14 is the rc.15 version in `bootstrap.php`.
- The packaging filter now preserves exported `.txt` runtime assets, including
  `robots.txt` and Next's navigation payloads. The earlier rc.14 kit filter could
  omit these files. This is a packaging correction, separate from the upstream
  editor fix.

Original uploads are unchanged. `public/client-kits/registry.json` pins their
SHA-256 values and records the three derived kit hashes. Each new kit includes
`SOURCE-CHECKSUMS.json`, listing retained source-file hashes and intentional
adapter overrides. The Node kit retains the previously verified repaired lockfile
because dependency inputs are unchanged; frozen installation was checked again.

## Delivery choices

| Choice | Runtime | Intended use |
| --- | --- | --- |
| Node.js application | Next.js / Node / Prisma / SQLite | A separate dynamic client website on a Node-capable host |
| Getspace / PHP | Exported frontend and PHP API/admin | Compatible shared hosting with private application/data outside public_html |
| Render / Docker preview | The same PHP application inside Apache / PHP 8.3 | A separate container deployment for demonstrations, or durable hosting after storage and operational setup |

These are Alma Chaab reference kits. Selecting a package or modules records an
implementation proposal; it does not rebrand the website, deploy it or certify
providers. Client runtimes run separately from Growth OS's Worker application.
Keep each installed client's database, uploads and original key/configuration.
Do not overwrite live data with a clean reference seed when adopting rc.15.

The private-data sanitization, unique-owner setup, stable-key guard, portable PHP
paths, Node start/build scripts and Docker persistence adapters are retained.
No source database, customer records, provider credentials or sessions are shipped.

## Run and inspect

For **Growth OS**, extract the complete source into a new folder. Open PowerShell
in the folder containing both package.json and package-lock.json:

```powershell
Get-ChildItem package*.json
npm.cmd ci
npm.cmd run local:start
```

Keep the terminal running and open the URL it prints. If the launcher reports a
missing Chromium installation, run `npx.cmd playwright install chromium` in that
same project folder and restart the launcher.

Open a confirmed business → **90-day plan & priorities**. Package choices also
appear in **Present to client → Delivery & preview**. Save choices to retain the
same selection across dossier, presentation and export. The in-app design is a
read-only reference. A separately running client website/admin opens in a new tab.

For an **individual client website**, extract its kit and follow its included
**README-GROWTH-OS.md**. The current Node kit ships a committed npm lockfile; follow its setup guide,
`npm ci`, `npm run build` and `npm start` in the extracted client folder. Getspace uses the one-time setup wizard followed
by a PHP upload. Render uses the included Docker/Blueprint files. Those are
different launch procedures from Growth OS itself.

## Verification for this update

- Growth OS TypeScript and focused standalone checks: **116 passed, 0 failed**.
- Node: frozen dependency check, Prisma generation, production build and built
  health handler/database query pass; the handler reports `1.12.0-rc.15`.
- PHP: **44 files** pass syntax checks; required runtime extensions, SQLite,
  Node-compatible passwords, encrypted session readback and anonymous admin
  denial pass on the isolated PHP 8.3 runtime.
- All three kits pass archive hash, retained-source hash, clean seed, first
  installation, repeat-install preservation and conflicting-key rejection checks.
- Both PHP kits preserve all **275 application/public/media source files**
  compared with their uploads. The three changed Node editor files match their
  supplied originals; the kit checksum index covers 405 retained Node source files.
- The actual container initializer passes fresh-seed, repeat-start owner
  preservation, changed-key rejection and media-copy checks under PHP CLI.

The Growth OS production build result is recorded in
`CLIENT-RUNTIME-RC15-VERIFICATION-2026-10-23.json` after successful packaging.
The rc.14 reports remain historical; they are not rc.15 certification.

Docker image/Apache execution, remote Render/Getspace deployment, live provider
calls and browser certification were not repeated or completed here. The prior
browser ZIP download-capture limitation remains unresolved. Controlled stock/quantity, transactional numbering and recipient outbox repairs
are documented in the later backend review. Live provider delivery, actual host
scheduling, payment acceptance and backup restore remain client-launch gates. PHP adapter limitations and
disabled marketing email are unchanged from the previous baseline.

## Reusable backbone and client presentation

`lib/client-backbone.ts` declares runtime/module choices and dependencies.
`lib/client-runtime-packages.ts` selects checksum-pinned current kits.
`lib/client-project-builder.ts` compiles supported staging source; a generated
project still needs independent build, branding, provider and launch acceptance.
`app/dossier/client-integration-presentation.tsx` presents the selected scope.
The actual client test commands are in [client-runtime acceptance](../../tests/client-runtime/README.md).

Keep one saved choice across dossier, presentation and exports. Selection is a
proposal, not installation, connected-account verification or publishing authority.
The read-only Alma Chaab demonstration is a reference, not a generic newly branded
client website. Unsupported combinations stay explicit. PHP shared hosting and
Node streaming/background capabilities are checked independently.

A client delivery must preserve its database, uploads and original key, map the
actual modules/accounts, configure its host scheduler, test the published health
and customer/admin paths, and verify rollback before launch approval. Follow
the included kit instructions rather than applying the Growth OS launcher to a
client package. Current delivery and research sequencing is in the
[unified plan](integration-plan-v2/Growth-OS-Unified-Integration-Master-Plan.md).

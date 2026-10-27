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

## Broader kit connectors and bringing in original-project changes

The growth3 Node and Getspace kits are the working copy. The original Alma Chaab project stays as it is; Alma fixes and new modules are made in the copy, and improvements made in the original are brought across connector by connector.

`lib/kit-connectors.ts` partitions both kits into 25 connectors: the 21 backbone module IDs plus four structural ones (`core`, `site`, `admin-shell`, `outbox`). `npm run kit:connectors -- --node-source <original Node zip> --php-source <original Getspace zip>` regenerates `lib/kit-connectors.generated.json` from the kits' real imports, Prisma model use and PHP class references. It checks every archive against the hashes in `public/client-kits/registry.json`. The optional original archives record upstream hashes for adapter overrides; without them, override files cannot be told apart from upstream edits. PHP API classes are hashed per static method because one class serves several connectors. Databases, `data/`, uploads and seed media are never read into the manifest.

**/admin?view=connectors** has four views:

- **Map:** each connector's files, Node/PHP routes, models, runtime support (from `client-backbone.ts`), measured versus declared dependencies with file-level evidence, Alma-specific files and adapter overrides.
- **Package for a client:** what a selection ships because of today's coupling. It installs, removes and deploys nothing.
- **Bring in changes:** choose an original Node project root or Getspace folder. The browser hashes its source files locally (nothing is uploaded) and lists changed, added and removed files per connector. Line-ending-only differences are shown separately. A change to a file the kit overrides is flagged for a manual merge, and new PHP methods or files are marked as not yet in a connector.
- **Decoupling backlog:** wrong-way dependencies, dependencies the backbone catalogue does not declare, and static host imports, each with a proposed fix.

The 27 October measurement: ordering site + menu + pickup ships 21 of 25 connectors. Core reaches into business, content and email through `settings.ts`/`schema.ts`; reservations and rating refresh have no files of their own (the checkout and core settings hold them). The backlog lists 62 items: 22 wrong-way, 18 undeclared and 22 host static imports. These are static source observations. They do not certify that a connector builds, installs or runs on its own.

## Node adapter 4: loyalty and CRM for any business type — 27 October 2026

Work now targets the **Node 24** client first. `scripts/upgrade-client-kits.py` builds `Alma-Chaab-Node-v1.12.0-rc.15-growth4.zip` (adapter 4). The Getspace and Render kits stay on adapter 3 and are kept byte-for-byte; the script rebuilds only kits at the newest adapter version. The download catalogue points Node at growth4.

What changed, all as overlays in `client-runtime-adapters/overlays/node`:

- `src/lib/engagement.ts` — pure model: 12 business types (restaurant, beauty, fitness, retail, services, trades, health, accommodation, education, events, non-profit, general) and six activity types (purchase, booking, visit, completed job, membership renewal, referral). Each business type has editable earning rules (points per €, fixed points, stamps), segment thresholds (regular / at risk / lapsed) and LT/EN wording. Healthcare starts with incentives off and explains why. Saved settings in the original format are read as the restaurant preset with the same purchase rate.
- `src/lib/loyalty.ts` — `awardForActivity` for any activity; `awardForOrder` is now a purchase and keeps the order id as its ledger key, so existing balances and duplicate protection are unchanged. Voucher prefix, welcome note and messages come from settings, not "Alma".
- `src/lib/customer-activity.ts` — the `CustomerActivity` table (created on first use; no migration, seed unchanged) for staff- or integration-recorded activity. A reference makes a record idempotent, and the loyalty award for it is idempotent too.
- `src/lib/customers.ts` and `src/lib/crm.ts` — profiles merge orders and activities. Segments follow the business type. Win-back counts every activity type and defaults to the type's "at risk" days. The marketing-email block is unchanged.
- Admin: the loyalty tab adds business type, language, names, a per-activity rule table and segment thresholds. The customers tab adds "Registruoti kliento veiklą" (`POST /api/admin/customers`, customers permission) with per-type counts and a full history. The win-back tab adds a title and the preset defaults. `/mano` shows the owner's program, points and stamp names.

PHP parity is open: Getspace still earns only from restaurant orders. `client-backbone.ts` therefore marks loyalty and CRM restaurant-only on PHP only (`restaurantOnly:'php'`), and loyalty no longer declares a dependency on pickup.

`presentation-demos/build-engagement-preview.mjs --kit <installed kit> --out <file>` bundles the real admin components into one static page. The server is replaced by an in-memory stand-in built from the same pure modules, for previews.

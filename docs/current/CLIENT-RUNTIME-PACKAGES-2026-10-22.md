# Latest client runtimes and Growth OS delivery UI

The supplied v1.12.0-rc.14 packages are now three downloadable reference kits in
Growth OS. Open a business dossier → **90-day plan & priorities** → select a kit,
or choose **Present to client → Delivery & preview**. Save choices to retain the
package, runtime, modules and optional running-site address for that business.
The implementation brief and client profile use the same saved selection.

| Package | Application | Deployment | Included delivery files |
| --- | --- | --- | --- |
| Node | Next.js / React / Prisma, SQLite | Separate Node-capable host | Full latest source, repaired Bun lockfile, cross-platform setup/build/start scripts, seed SQL and menu media |
| Getspace | Prebuilt public pages and PHP API/admin | Compatible PHP shared hosting | public_html, private almachaab-app, portable configuration wizard, seed SQL and media |
| Render demo | Same PHP application inside Apache / PHP 8.3 | Docker container host | Dockerfile, startup initializer, health check, free preview and paid persistent Render blueprints, Docker Compose |

Growth OS itself remains a standalone Worker application. Selecting PHP or Docker
does not run that runtime in the Worker. The new ZIPs are runnable Alma Chaab
reference packages; they contain that business's content and design. A module
selection records implementation scope and does not remove unselected source,
rebrand a kit, deploy it, or verify its private integrations.

## Latest backend and editor contracts

The source upgrades the previous rc.6 inventory to rc.14. The Node release has 56
API route files before the added health route. The PHP application is identical
between the Node package's PHP source, Getspace and the Render demo; Getspace and
Render also have identical exported public pages in the supplied archives.

The compiler now includes two additional optional modules: **Visual website
editor** and **AI editing assistant**. They participate in the same dependency
graph, design bindings, admin sections, saved choices and presentation narratives.

The latest UI includes Puck layout documents, TipTap rich documents, element
selection, drag/resize, responsive style overrides and phone widths 360, 390, 412
and 430. The imported document contract includes `rich`, bounded builder content
and responsive styles. Customer admin access now uses the explicit `customers`
permission, alongside separate content, menu and publish permissions.

Client-site AI configuration remains private to that site's runtime. It uses
`/api/admin/ai`; the owner configures credentials and eligible editors request
proposals. A proposal is reviewed and applied to a draft, with publishing still
subject to permission checks. Growth OS AI configuration is separate. Provider
models, credentials and live responses have not been certified in this work.

## Presentation and preview

The walkthrough has five chapters: big picture, modules, dependency map, delivery
and preview, next steps. The package cards explain requirements and limitations
and link to the real ZIPs. The duplicated runtime selector was removed from the
main delivery page; requirements and ZIP metadata inspection are collapsible.

The read-only design preview uses actual exported Alma Chaab HTML, CSS and media,
with no JavaScript, form submission or external navigation. The iframe allows
same-origin static assets while leaving scripts and forms disabled. Device
controls change its actual viewport width. This is a reference design, not a site
generated from the selected dossier. Running website/admin/kitchen links open in
new tabs and preserve the external application's own login and anti-framing rules.
Saving an address does not assert that the destination exists or is connected.

## Package preparation and first install

Original ZIPs are unchanged and pinned by SHA-256 in `public/client-kits/registry.json`.
The generated kits replace the supplied database with a schema and allowlisted
website-content seed. Users, orders, account tokens, staff records, subscriptions,
loyalty history, owner credentials, AI configuration and SMTP/provider credentials
are excluded. Menu, media, pages, approved business facts and website configuration
remain. The legitimate application class `src/Config.php` is retained; the private
runtime `config.php` is generated only during setup.

First setup asks for a unique 12+ character owner password and creates a private,
stable application key. Passwords and keys are not printed. Repeat setup preserves
existing owner credentials, data and key. A conflicting key is rejected. PHP's
standard private-data paths use `__DIR__` so they survive upload from Windows to
the hosting server. Custom paths require an explicit host-specific configuration.

Each ZIP contains **README-GROWTH-OS.md** with its own installation steps.

### Growth OS on Windows

Extract the updated Growth OS source into a new folder and open a regular PowerShell
terminal there. `package.json` and `package-lock.json` must be visible together.
Preserve your existing local data/configuration before switching folders.

```powershell
Get-ChildItem package*.json
npm.cmd ci
npm.cmd run local:start
```

Use the exact local URL printed by the launcher. Keep that terminal running. If
Chromium is missing, run `npx.cmd playwright install chromium` from the same
project folder, then restart the launcher. Growth OS and the client reference
website are separate applications with separate installation instructions.

### Node website kit

Node 24 LTS is required by its setup wizard. From the extracted **Node kit**:

```powershell
node .\scripts\runtime-setup.mjs --origin http://localhost:3000
node .\scripts\runtime-install.mjs
npm.cmd run build
npm.cmd start
```

Open `http://localhost:3000`, `/admin` and `/virtuve`. The pinned Bun installer
uses the repaired lockfile; the application starts with Node. This kit does not
have an npm lockfile, so use its installer instead of `npm ci`.

### Getspace website kit

On your computer, run the one-time setup with Node 24:

```powershell
node .\scripts\runtime-setup.mjs --origin https://your-domain.example
```

Upload `public_html` contents to the web root and `almachaab-app` next to it,
outside the web root. PHP hosting needs no Node server. Enable PHP 8.2+, PDO
SQLite, sodium, OpenSSL, GD/WebP, cURL, mbstring and Apache rewrites. Run
`php almachaab-app/cron.php check` on the host. Published CMS data has live PHP
routes; indexable static exports still need the host's rebuild/publish workflow.
That optional workflow is not configured in a fresh kit.

### Docker / Render kit and portability

`render.yaml` creates a temporary free preview; `render-persistent.yaml` is an
alternative paid-service blueprint with a mounted disk. Choose one, review the
hosting plan and configure the requested private owner password. Retain the same
APP_SECRET_KEY for the lifetime of the data. The initializer seeds once, preserves
the owner on restart, and rejects a changed key for existing container data.

For local Docker, copy `.env.example` to `.env`, fill in the private key and owner
password, then run `docker compose up --build -d`. The named volume stores SQLite
and uploads; a reverse proxy and HTTPS are required before public use.

The Dockerfile can also be adapted to Railway or a Docker VPS: configure the
platform's PORT, canonical HTTPS SITE_URL, private environment variables, a runtime
volume at CLIENT_DATA_DIR, health checks and backups. This is portability guidance,
not a claim that those hosts were deployed or certified. A persistent volume and
an application image are different parts of the deployment.

Official hosting references checked for this release:

- https://render.com/docs/free — free service sleep and ephemeral storage limits.
- https://render.com/docs/docker — Docker build/deployment behavior.
- https://render.com/docs/disks — persistent disks and eligible services.
- https://docs.railway.com/volumes — runtime volume mount behavior.
- https://docs.docker.com/engine/storage/volumes/ — persistent Docker volumes.

## Verification and remaining limits

- Growth OS focused standalone suite: **116 passed, 0 failed**; TypeScript passes.
- Imported Node: repaired frozen install, Prisma generation, full production
  build and built health handler/database query pass. The original supplied lock
  failed frozen installation; the repaired lock is included only in the new kit.
- PHP: 45 application/adapter files pass syntax checking. An isolated PHP 8.3
  runtime passes required extensions, GD WebP, SQLite, encryption and password
  compatibility. Anonymous content/customer admin access is denied.
- Actual container initializer runs under PHP CLI: fresh seed, repeat-start owner
  preservation, changed-key rejection and 37 seed media files pass. A Docker daemon
  is unavailable here: the image and Apache process were not executed.
- Managed browser: package chapter, saved choice v2, reload persistence, preview
  address links, actual styled reference and width selection observed. An automated
  ZIP download event timed out; no completed browser download is claimed. Release
  files themselves pass hash/seed/setup verification and are provided directly.

No Render/Getspace/other-host deployment or live provider call was performed.
The prior broad regression failures were not certified away by this focused run.
PHP payments/social sign-in/automatic Google rating fetch still require adapters;
SSE is replaced by polling. Marketing email follow-up remains disabled. Before
real client operations, verify simultaneous order numbering, quantity/stock rules,
concurrent payment callbacks where applicable, provider delivery and backup restore.
Automatic business rebranding, per-module code generation, design binding and
remote deployment orchestration remain implementation work beyond these reference kits.

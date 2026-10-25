# Start Growth OS on Windows

The 22 October workspace update opens confirmed single-business research directly in a compact dossier. All eleven research sections start collapsed; click a section bar to open its tables/cards. Section search, intent filters, source records, optional AI actions and export use the same saved dossier. Search/Maps tools minimize after results arrive. Settings shares the workspace navigation and distinguishes included integrations from configured/verified connections. See `docs/current/GROWTH-OS-PRODUCT-PLAN-2026-10-22.md` for the implementation roadmap.

This source download has `package.json`, `package-lock.json`, and `START_GROWTH_OS.bat` directly inside the extracted folder.

1. Install **Node.js 24 LTS** from the official Node.js website if it is not already installed. Close and reopen PowerShell after installation. The app minimum remains Node 22.13; the full verification command should use Node 24.
2. Stop your previous Growth OS launcher with **Ctrl+C**. Close its collector browser window.
3. Extract the ZIP to **C:\GrowthOS**, so **C:\GrowthOS\package.json** exists directly at that path. Using a short path avoids Windows path-length issues.
4. Open regular PowerShell and run the one-time setup below.

Scout is not required for this local workflow. The collector uses a separate browser profile, shown in the live Maps panel inside Growth OS. It needs installed Chrome or Playwright Chromium. Install the project dependencies first, then use the project's pinned Playwright CLI below.

```powershell
Set-Location -LiteralPath 'C:\GrowthOS'
Test-Path .\package.json
Test-Path .\package-lock.json
npm.cmd ci
node .\node_modules\@playwright\test\cli.js install chromium
npm.cmd run doctor
npm.cmd run local:start
```

Both `Test-Path` commands should print `True`. `doctor` should print `READY_FOR_LOCAL_RUN`; it checks prerequisites without opening Google or certifying live research. If a command fails, fix that reported prerequisite before continuing. No Google Places, DataForSEO, Semrush, or AI key is needed for this public browser/crawl/planning path.

The launcher starts the application and its authenticated browser collector together. Use the local URL it prints and opens, keep the terminal running, and stop both processes with **Ctrl+C**. It chooses an available port from 4173–4199.

For every later launch, double-click **START_GROWTH_OS.bat**, or run:

```powershell
npm.cmd run local:start
```

To update an existing installation while retaining data, first back up that installation. Stop its launcher, then replace its source files with this ZIP's contents in the same project root. Preserve `.env.local`, `.wrangler`, and the collector profile; they are not included in this source ZIP. Extracting to a different folder starts with that folder's separate local database.

The hosted private workspace has a separate database and needs a hosted collector or explicitly enabled Places provider for Maps research. Its server cannot reach the collector running on your PC's loopback address.

Choose **One business**, **Businesses in an area**, or **Website audit**. Search and press **Confirm & start research** on the correct result. Public crawling, evidence persistence, deterministic strategy, keyword ideas, content/page plans, authority research paths and integration setup planning then feed the unified dossier. A single-business Maps scan also attempts a bounded browser-only area comparison when an observed category and location query are available. Other businesses are never automatically confirmed.

Google Maps now appears in a **live collector view inside the research workspace**. It shows the same dedicated browser that reads the listings, rather than a second unrelated Maps session. Click inside the image, scroll inside it or use the scroll buttons, and expand the view for easier reading. Select a field inside Maps before using the text-entry control.

If Google requests consent, choose your preferred option **in that Maps panel**. Growth OS does not choose cookies for you. The active search waits up to 45 seconds for your choice and then continues automatically. If it has already paused, finish the choice and press **Continue saved search · read this view**. This reuses the open Maps page; **Retry saved search** starts the saved query again. Neither consent nor an unreadable page is reported as zero matching listings.

The collector runs without a second visible browser window by default. If a source check requires its native window, stop the launcher, set `GROWTH_OS_COLLECTOR_HEADLESS=false` in `.env.local`, then restart. The panel and native collector window use the same dedicated profile. A separately opened normal Maps tab still has separate cookies and does not import observations.

The new panel is restricted to the local workspace owner. Hosted Growth OS cannot display your PC's loopback browser; it still needs a hosted, appropriately isolated collector. No hosted live-browser setup has been added in this release.

Optional AI: open **Settings → AI Router**, save and verify a primary provider, then use the buttons under **Saved plans and optional AI analysis** in the dossier. They save evidence-bound drafts; they do not change measured facts. AI usage follows your provider's pricing. The local launcher initializes the credential vault automatically.

Use **Re-scan public evidence** after an approved change. It queues a new scan for the unchanged confirmed identity and refreshes the plans. Existing Maps observations retain their original dates; re-scan is not proof that a rating, ranking or business outcome changed. A planning interruption has a separate **Retry planning** action that reuses the saved scan.

Measured keyword volume/rankings, backlink indexes, licensed registry records and first-party analytics remain optional data layers. No missing measurements are guessed. Implementation, publishing, outreach and account connections retain their separate approvals and verification.

Optional developer checks, using Node 24:

```powershell
npm.cmd run verify:standalone
```

This command checks the server chain with controlled sources and local workerd. It does not certify live Google Maps or run client research.

See `docs/current/GROWTH-OS-MAPS-WORKSPACE-2026-10-21.md` for this update, and `docs/current/GROWTH-OS-CONNECTED-PIPELINE-AUDIT-2026-10-21.md` for the underlying research chain and remaining verification.

# Growth OS on Windows

Use Node 24 LTS, or the minimum supported by `package.json`. Extract or clone into a new folder, for example `C:\dev\growthfinal`. Keep the previous installation until the new one and your backup are verified.

## Install and start

Open regular PowerShell in the inner folder containing both package files. Run each line separately:

```powershell
Set-Location -LiteralPath 'C:\dev\growthfinal'
Get-ChildItem package.json, package-lock.json
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run doctor
npm.cmd run local:start
```

Use your actual folder path. Keep the launch terminal open and use the URL it prints; the port may change when another process occupies 4173. Starting Vite alone does not start the standalone collector.

## Check the connected workspace

The launcher now opens **Admin `/admin`**, with **Module map** selected. **Open User view** opens `/app`. Both use the same catalog and map; My plan & delivery contains the existing client scope and intake flow. Old `/welcome` links redirect there.

1. On the module map, search for a capability, open **Purpose / Connections / Example / Verify**, and check the selected node and dependency labels. Use **List** on a small screen or to read full names; the graph scrolls through all nine families.
2. Select a module that needs another foundation. Check that the requirement appears in the build, review both Node and PHP targets, return to the map and back, then export the draft. The selected runtime must remain selected and appear in the JSON draft. **Review client scope** should retain the requested IDs and apply the existing client selection limits.
3. Under **Assess your website**, scan a public page you own or are authorized to review. Check page counts, provisional check results and source links. Switch between visibility and rebuild proposals using both the form choices and result buttons without another collection. The visible proposal version must also be the one shown/exported from the module map. Confirm actual Google Maps ownership and the Website button separately.
4. Test a source ZIP containing static HTML and a source-only application ZIP. Static pages should yield individual checks; source-only code should show declarations/routes and **Not measured**, not an invented score. Existing module declarations should be labelled for review and retention. The archive is not uploaded by this assessment.
5. Open a saved business dossier, then **Use this research to plan modules**. Choose **Saved SEO / GEO research** to reuse current analyzer observations without another crawl; inspect keyword, page and article recommendations, and use a project to save its proposed module map. Reload the project to check persistence. Keep recorded client scope distinct from suggested additions.
6. Disconnect the collector temporarily or use an unavailable public site. The UI should show a useful error. A preliminary proposal is opt-in and must retain **Not measured**. Restore the collector before continuing. Unknown dossier scores should display as unavailable, while an actual measured zero remains zero.

7. In **Existing tools and connection support**, report a current CRM and choose a support level. The generated growth plan must label this as your report, keep baseline/targets unmeasured, and show booking/marketing workflows only as proposals. Click a module step to inspect it. In **Connections**, distinguish required, recommended, internal read-model and new adapter work; in **Verify**, read the runtime limitations.
8. For a hosted client, activate the reviewed offer in **Admin → Configuration & tools → Offer settings** and use that invitation's link. Navigate between Module map and My plan & delivery without losing the invitation. A live URL review is limited to 6 attempts per portal/hour and 30 per workspace/hour; a shared portal shares its allowance. Expired/reissued links must refuse scans. The existing workspace-authorized local scan remains available to the operator. Never expose Admin access just to enable client scanning.
9. Apply the normal migration chain, including `0079_public_website_review_budget.sql`, as part of upgrade/setup. It indexes scan quota records in the existing activity ledger. Keep the standard backup and migration procedure; do not alter old migration files or mark them applied by hand.
10. Download the full website proposal for handoff. The priced intake receives chosen module IDs; agree any connection-guide/configuration/care work separately and attach the assessment. Selecting a support preference does not create a new price, accepted contract or running integration.

These are manual acceptance checks, not a declaration that this PC, a provider account or a client installation has passed. Run them against test data before launch.

## Three stages for a client proposal

1. **Find businesses:** choose **Businesses in an area**, enter the category, city and country, then inspect the observed source/name/address. This is a bounded surface search, not a claim to cover every business. Select up to ten exact businesses and press **Confirm selected & start research**. Each receives its own saved identity/job; unselected results remain unconfirmed. A partial failure preserves earlier confirmations and stops the batch.
2. **Analyze evidence:** open the confirmed business's dossier. Review its public-page, SEO/GEO, keyword and content findings. From **Use this research to plan modules**, reuse the saved research or explicitly choose a fresh URL/ZIP review. Old, restricted-source or mismatched-site observations are not silently reused as current evidence.
3. **Plan the connected business:** add services, customers, priorities, constraints and goals. Compare visibility and rebuild options; enable **Add the selected features to the existing website** when preserving the site while enriching its functions. Inspect page/topic suggestions and related modules. Try the customer/staff example: submit, retry the same request (one queue item), accept or decline, switch to viewer (no decisions), and edit the sample heading as owner when Visual editor is selected. These examples never send, charge, publish or create live client records. Export the proposal and agree the priced implementation through the existing client/project workflow.

The selected author label is planning attribution, not a grant of admin rights. Existing workspace/project permissions still control access. Module drafts for linked businesses are separate in the browser; **Review client scope** explicitly transfers the chosen IDs into the existing client selection flow. The full brief, scan and research remain in the exported proposal; they do not silently become a signed scope.

## PHP test prerequisites

Growthfinal's Node workspace can run without PHP, but the full test suite and PHP client validation require **PHP 8.1+ CLI** and `pdo_sqlite`, `sqlite3`, `curl`, `mbstring`, `openssl`, `sodium`, `intl`, `zip`. Add the PHP executable's folder to PATH and enable those extensions in the CLI configuration, then open a new PowerShell window:

```powershell
php -v
php --ini
npm.cmd run verify:php
npm.cmd run test:release
```

A PHP-dependent test selection now stops once with the exact missing prerequisite before running tests. It does not turn failures into skips. If using an isolated/custom PHP configuration, set `PHPRC` to its `php.ini` so child PHP processes (including the backup restore drill) inherit it; passing `php -c` to only the parent is insufficient. Verify on your actual Windows machine; the 9 and 12 November validation environments used Linux PHP 8.3.6.

Two historical bootstrap comparisons still need the original pre-refactor captures under the repository's sibling `evidence/F-03/fixtures/`. They are explicitly skipped when missing. Do not create replacements from current source to claim historical compatibility; current retry, migration and upgrade tests run separately.

## Resolve setup problems

- **No package files:** you are in the outer extraction folder. Enter the folder containing `package.json` and `package-lock.json` before running npm.
- **`npm ci` reports no lockfile:** check the folder and complete source download. Do not generate a different dependency set to hide an incomplete extraction.
- **Chromium missing:** run the Playwright install command above from this same project folder, then restart the launcher.
- **Discovery needs consent:** use the collector panel's permitted consent interaction, then explicitly retry. A consent page or HTTP 200 is not a discovered business.
- **Source access denied:** keep the failure evidence and check the permitted network/source setup. Do not repeatedly retry a human-verification block or treat denial as no listings.
- **Hosted app cannot reach your collector:** a remote server cannot use your PC's loopback service. Follow the [collector setup](collector/README.md).
- **Upgrade/data problem:** preserve the old database, uploads, configuration, profile and encryption key. Follow the [migration reference](docs/current/ENGINE-INTEGRITY-RELEASE.md); never delete a database or mark migrations applied merely to clear an error.

Scout and Google Places are optional for the standalone local product. The extension-specific browser tests have separate prerequisites in [browser validation](tests/browser/README.md).

## Client websites

Node, Getspace/PHP and Render/Docker packages are separate applications. Extract the selected current kit and follow its included `README-GROWTH-OS.md`; do not use the Growth OS launch command for a client website. See [current client runtimes](docs/current/CLIENT-RUNTIME-RC15-2026-10-23.md).

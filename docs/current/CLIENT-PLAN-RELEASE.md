# Growth OS rc40.6 — client plans and service requests

25 October 2026. Based on rc40.5 client delivery. Growth OS remains the main platform; Scout and the imported Node/PHP/Docker client kits retain their existing versions.

## Current module update — 26 October 2026

Newly generated delivery presentations use a proposed 30-day sequence (days 1–5, 6–15, 16–23 and 24–30), consistent with /welcome. They explain 50/50 payments, support for 30 days after final payment and a separate two-month technical warranty from acceptance. Existing immutable shared presentations keep their captured phases/terms; accepted client contracts are unchanged. Saved managed/custom voice, LT/EN and measurement preferences remain visible scope requests, not active integrations. The current measurements are in [validation](VALIDATION.md). The release results below retain their historical date.

## What changed

- The dossier opens as a client presentation: observed online presence, service choices, a price estimate, four collapsed delivery phases, optional free reading, and the Alma Chaab demonstration. The detailed research workspace remains available through an explicit button.
- Local keyword ideas use the business name, category, city and country. Lithuanian restaurant, café, pizzeria and kebab categories get appropriate intent variants. Labels are Unicode-normalized and lowercase. These are ideas, not measured search volumes or guaranteed rankings; lowercase is a presentation convention, not an SEO requirement.
- Captured Facebook/Instagram links flow from Maps and website evidence into the dossier and client plan. Ordering platforms remain separate from the official website candidate. Missing profiles say **not observed**, and search suggestions remain candidates to confirm.
- The four-phase implementation plan follows selected backend modules and their dependencies. Changing an integration no longer discards the selected service cart. The available demonstration remains Alma Chaab; this release does not introduce a multi-template site builder.
- The estimate uses the workspace's active, publicly orderable service catalog. One-time/monthly charges and currencies remain separate. Starting prices and custom quotes are visible. No invented price catalog is installed.
- Saved choices export as client-safe JSON and a self-contained interactive HTML presentation. The HTML can update its cart and download choices without replacing the current page. Offline files send no order. HTML downloaded from an issued client link can return to the live plan for current-price review and confirmation.
- An authorized operator can issue a revocable, seven-day client-plan link from an exact saved revision. It contains an immutable presentation snapshot, with current catalog prices reviewed at confirmation. Hosting access rules still apply: the private hosted workspace is not automatically made public by issuing a link.
- Client confirmation records a request against the correct business, including selected services, technical preferences and the server-calculated estimate. The request and agency inbox event are written atomically. Retries and concurrent identical submissions return one receipt. This is a request for scope review, not a payment or launch approval.
- The agency order center displays the saved plan context and estimate. External email/SMS alerts are not claimed or enabled by this feature. The one-hour wording is a response target; meeting it requires an attended inbox and an operational escalation process.
- Vite imports now include JSON attributes and local TypeScript extensions. This addresses the reported native-config-loader warnings. It does not establish the cause of the previously unexplained Windows process exit.

The hosted installer button uses an authenticated redirect to the configured release destination, so the 55 MB installer is not stored inside the app bundle or Git source. Self-hosted operators may set `GROWTH_OS_RELEASE_DOWNLOAD_URL` to their own HTTPS release location.

## Use the new flow

1. In the agency catalog, configure your real services, prices, currency, cadence, deliverables and eligibility. Mark the intended services active and publicly orderable. A missing catalog is shown as setup work, not a zero-price package.
2. Discover a business, confirm its identity, and let public research finish. Recheck or correct its category/location before using keyword ideas. Existing research is retained; new keyword planning is generated when the dossier is loaded. Capturing additional social links requires a fresh scan.
3. Open the dossier. Choose services and, if needed, open **Tailor the integration scope**. Save the choices. Downloads and client-link creation require a saved revision.
4. Download JSON/HTML, or create the client order link. A shared link keeps its saved technical plan; make a new link after changing that plan. Revoke old links in the agency order center when appropriate.
5. On an accessible client link, review the current estimate, select services and submit contact details with consent. The agency inbox receives a receipt. If prices changed, reload and review before confirming.
6. Review the request, agree the final design and scope, and use the existing proposal/delivery process. Integration preferences outside the priced deliverables require a reviewed quote. Service-to-module pricing bindings are a next-stage improvement, not an implicit promise that every selected technical feature is included in any chosen package.

## Windows installation

Extract the complete ZIP to a new folder. Use the inner folder containing `package.json`, `package-lock.json` and `START_GROWTH_OS.bat`. Do not run npm from the outer download folder. Preserve the old folder and its local data until you have verified the upgrade and taken a backup.

Run each line separately in regular PowerShell:

```powershell
Set-Location -LiteralPath 'C:\dev\growthfinal'
Get-ChildItem package.json, package-lock.json
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run local:start
```

Use your actual extracted path if it differs. The project requires Node 22.13 or newer. The launcher prepares the local database, starts the standalone collector and app, and prints the actual URL; it can choose another port if 4173 is occupied. Keep that terminal open. Use the launcher rather than starting Vite alone when testing standalone Maps collection.

No Scout installation or Google Places key is required for the local collector. Google may still require a consent choice in the embedded collector panel. Do not repeatedly retry a human-verification block. Hosted discovery needs a separately configured reachable collector or supported provider; the browser on your PC is not automatically available to the hosted server.

Local data is not bundled in the ZIP. Preserve the old local database, encrypted credential key, configuration and collector profile with your existing backup procedure. A fresh extracted folder starts a separate local workspace unless you deliberately restore those items. Do not paste credentials into chat or copy someone else's keys.

## Verification and limits

Focused regression: **90 passed**. The new client-plan suite has **13 passing checks**, including server repricing, cross-workspace denial, revocation, cross-origin denial, immutable plan snapshots, escaped exports, idempotency, concurrent retries, and rollback when the inbox insert fails. TypeScript passes.

Controlled browser checks exercised the actual React client-plan component at desktop and 390px width, collapsed disclosures, service/cart updates, and the generated offline HTML. A JSON download completed while the presentation page stayed open. Synthetic businesses and illustrative test prices were used; the QA pages are removed from the release.

The production build passes with 28 emitted RSC browser assets. The full root regression reports **624 passed, zero failed, two skipped**. Exact commands and scope are recorded in `CLIENT-PLAN-VERIFICATION.json`. These checks do not certify a Windows install, a live Maps journey, paid research providers, a real client purchase, email delivery, or production recovery. Two historical fixture-dependent tests remain explicitly skipped. Previous audit findings and live-provider release gates remain applicable.

The hosted version is owner-private. Current source is also tracked in `genetac/growthfinal`; source synchronization does not transfer private runtime data or deploy a website.

For the current intelligence and integration sequence, see the [unified plan v2](integration-plan-v2/Growth-OS-Unified-Integration-Master-Plan.md).

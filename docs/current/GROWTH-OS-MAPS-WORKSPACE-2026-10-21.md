# Growth OS live Maps workspace — 21 October 2026

## Reported problem and repair

Discovery reached Google's consent page and immediately returned action-required. Growth OS neither displayed nor controlled that separate browser. Opening another Maps tab had different cookies and could not unblock the collector. This was a missing interaction layer, not proof of zero matching businesses.

The research desk now contains a live JPEG view of the actual dedicated collector page, with bounded click, scroll, keyboard and text input. Consent can be completed there in the same app window. The panel can expand or minimize. The collector runs headless by default, so a second visible window is unnecessary. Set `GROWTH_OS_COLLECTOR_HEADLESS=false` locally if a source check also needs its native window.

This is an interactive view of Growth OS's own browser, not an unrelated Maps iframe. It requires neither Scout nor Google Places. It is not a full general-purpose remote desktop: navigation is initiated by bounded Maps searches, and controls remain limited to approved public source pages.

## Canonical flow

1. Enter a business or area query and start discovery. The existing durable request/revision/lease records remain authoritative.
2. If Google requests consent, the job enters `waiting-consent`. The live view lets the user make their own choice. No consent option is selected automatically.
3. Discovery waits up to 45 seconds within its bounded run. When consent completes in time, collection continues automatically in that same session.
4. If that wait expires or Google requires another source action, the request remains action-required with no fabricated empty result. Complete the source action and press **Continue saved search · read this view**. That operation reads the existing Maps page without replacing it. **Retry saved search** navigates to the original saved query instead.
5. Bounded anchored observations return through the existing normalization/persistence path. No research job or client scan is created before explicit **Confirm & start research**.
6. Confirmation continues through the previously connected public crawl, canonical claims, bounded peer comparison, native strategy/free plans and unified dossier. These layers have not been replaced with a second workflow.

Website audits remain independent of the Maps panel. Discovery and public planning still do not require a paid SEO provider or AI key. Missing measured keyword, backlink or geographic data remains unknown.

## Transport and access

- Collector frame/input endpoints require the existing server-side bearer token and reject browser-origin requests. The browser receives no collector credential.
- The application proxy is restricted to local mode and the workspace owner. Viewers, members, admins, scoped users and hosted mode cannot view/control the global collector browser. Hosted multi-tenant browser isolation is not implemented by this update.
- App controls require same-origin JSON and a custom header. Cross-origin input, arbitrary navigation/evaluation, unapproved keys, excessive text, and out-of-bounds coordinates are rejected.
- Input is tied to the current page identity; navigation invalidates old clicks. During collection, ordinary Maps editing is locked while consent/verification remains interactive.
- Only the dedicated profile's public Maps, consent and Google verification pages are exposed. Google login and foreign sites are not displayed or controlled. Frames are transient, uncached and not persisted to D1 or reports.

## Verification

`npm.cmd run verify:standalone`: **79 passed, 0 failed** with controlled sources. Nine added checks cover page restrictions, bounded/navigation-bound input, consent wait/timeout/abort, the real collector control flow with an injected browser context, authenticated HTTP frame/input transport through the actual app routes, owner/local-only access, continuation into the durable identity gate, and redirect credential protection. The existing 70 focused checks still cover confirmation, public research/planning/dossier, retries, migrations, upgrades and local workerd behavior.

These are controlled tests. No real Google listing, consent choice, CAPTCHA or Windows installation was certified. The managed preview supervisor started, but the cloud browser tab creation timed out; visual/interactive browser QA could not complete. No alternate browser-control path was used. No production client research was created by these tests.

The broad rerun reports **560 passed, 51 failed** (611 checks). All 51 failing names match the earlier baseline; no new failing names appeared. They relate to missing historical fixtures/docs, old UI assertions and Scout/release packaging. TypeScript passes. A separate actual workerd-to-Node HTTP probe also received the authenticated consent frame successfully; it used a synthetic frame and does not certify a browser render. Exact results are in `GROWTH-OS-MAPS-WORKSPACE-TESTS-2026-10-21.json`. This does not imply whole-product certification.

## Installing this update

Back up the existing project, stop its launcher with Ctrl+C, then replace its source with the new ZIP in the same project root. Keep `.env.local`, `.wrangler` and `.growth-os-collector-profile` to preserve the local vault, database and consent session. The ZIP contains no runtime data or secrets.

Run `npm.cmd ci` if dependencies have not been installed, then `npm.cmd run local:start`. Use the local app URL printed by that launcher. Search, make Google's consent choice in the panel when requested, and confirm the observed business. See `WINDOWS_START_HERE.md` for the complete clean-install commands and pinned Chromium installation.

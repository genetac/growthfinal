Scout browser regression
========================

Growth OS remains the full platform; Scout is its commercial browser extension
interface. These tests exercise the canonical root extension. Smoke tests seed
only disposable extension storage for the selected-dossier case. Controlled scan
journeys use real app/Scout code and service functions with synthetic Maps/HTML
sources and a fresh, in-memory D1 stand-in. All backend provider HTTP requests
are blocked or answered with controlled HTML; the user's database is not used.
These results do not certify live sources.

Playwright setup on a machine with npm network access:

```powershell
npm.cmd install --save-dev --save-exact @playwright/test@1.64.1
npx.cmd playwright install chromium
npm.cmd run test:browser
```

The harness launches bundled Chromium with `channel: 'chromium'` and a new
dedicated persistent context for each test. Disposable profiles are created
under `.growth-os-browser-profile` and removed after the test browser closes.
Tests run serially. Default is headless; `GROWTH_OS_BROWSER_HEADLESS=0` selects
headed mode. No default/personal Chrome profile is used or shared.

`npm.cmd run test:browser:readiness` separates missing Node package, missing
matching browser binary, deterministic browser control without Scout, extension
loading, worker startup, extension-page control, origin permission and the real
app-to-Scout ping. It reuses the existing development server and does not own or
stop it. `test:browser` requires readiness to pass before running the specs.
Current official guidance: https://playwright.dev/docs/chrome-extensions

Failures retain a Playwright trace, page screenshots, and console/page/network
events under `artifacts/browser`; HTML report: `artifacts/browser/report`.
Missing dependencies or a missing extension worker fail the browser gate.

The historical installed-Chrome CDP diagnostic is retained for its evidence:

```powershell
npm.cmd run test:browser:cdp
```

Do not use repeated branded-Chrome attempts to replace the bundled-Chromium
gate. Earlier CDP failures do not establish that the Scout source fails to start
under supported Playwright Chromium. `GROWTH_OS_TEST_URL` overrides the default
app origin `http://127.0.0.1:4173` for readiness and scan tests. Readiness verifies
that the local Vite server serves this checkout's current app source, so a
preview from another checkout cannot silently pass the gate. This repository's
verified server is currently on 4174; the separate preview on 4173 was preserved.

```powershell
$env:GROWTH_OS_TEST_URL = 'http://127.0.0.1:4174'
npm.cmd run test:browser
```

Bounded live discovery is a separate, explicitly invoked run:

```powershell
node node_modules/@playwright/test/cli.js test --config=tests/browser/playwright.live.config.js
```

It uses the actual app form and Scout Maps collector against public Google Maps,
with no Maps interception or candidate seed. Only the workspace backend is
isolated, using the real lookup preparation service. Research/approval API
mutations are blocked. It stops at the identity picker and writes observed
results, DOM and screenshots to the active dated evidence directory's
`alma-live/` folder. A source/network failure is retained as a failure, not a
successful empty scan. Do not include this run in controlled-fixture counts.

Evidence categories
-------------------

- Node SQLite/D1 shim and controlled-HTML tests: fixture/local integration.
- Wrangler `--local` rehearsal: actual local D1 engine, isolated throwaway state.
- Extension smoke: real browser runtime with no live-source research claim.
- Live-source verification: separate manual/automated certification of Maps,
  exact-business lookup, and website research, including permission denial,
  source outage, identity confirmation, pause/resume, and reopen persistence.
  None of the previous categories certifies this final category.

`npm.cmd run test:discovery` runs the isolated service/VM regressions for market
discovery, business lookup, identity confirmation, location separation, retry,
provenance and website intake. These are controlled fixtures, not browser or live
certification. The website test replaces every outgoing HTTP request; mutation
tests use a transactional, in-memory SQLite D1 stand-in.

Keep the app running separately using `npm.cmd run local:start`. The browser
suite does not own or stop that server. Never bypass the business-identity
confirmation gate to make a test pass.

Network diagnosis
-----------------

Before retrying blocked live discovery, compare the same bundled Chromium with
and without Scout, without interception or proxy overrides:

```powershell
node scripts/diagnose-browser-network.mjs --execution-label regular-powershell --discover-if-ready
```

Run from ordinary Windows PowerShell outside agent execution. The script records
all three target navigations in both profiles, actual executable/command lines,
proxy settings, restricted-token/environment metadata and failure screenshots in
a new dated verification directory. Credentials are redacted. It changes no
Windows settings. Discovery is a separate conditional step and starts only if
Maps loads with Scout; identity approval remains required.

See `docs/current/NETWORK-DIAGNOSTICS-2026-10-19.md` for executed evidence.

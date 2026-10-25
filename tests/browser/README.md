# Browser validation

This harness includes Scout extension surfaces and controlled app/collector journeys. Its extension prerequisites do not make Scout mandatory for the standalone Growth OS product. The root [validation guide](../../docs/current/VALIDATION.md) lists the other gates.

## Setup

From this source checkout, install the committed dependencies and matching browser:

```powershell
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run local:start
```

Keep the app terminal running. In a second terminal, use its printed origin rather than assuming a fixed port:

```powershell
$env:GROWTH_OS_TEST_URL = 'http://127.0.0.1:4173'
npm.cmd run test:browser:readiness
npm.cmd run test:browser
```

Replace the example origin with the actual launcher URL. Readiness checks package/binary availability, browser control, extension loading/worker/pages, origin permissions and handshake. The harness uses disposable profiles and never a personal Chrome profile. Results, traces and failure captures go under ignored `artifacts/browser` paths.

## Evidence levels

- Controlled journeys use synthetic pages and isolated backend state. Their provider requests are blocked or answered by fixtures; they do not certify live sources.
- Real extension smoke verifies the browser runtime, not successful research of a real business.
- Actual local D1, client runtime and live-provider acceptance have separate commands and evidence.

Bounded live discovery is separately invoked:

```powershell
node node_modules/@playwright/test/cli.js test --config=tests/browser/playwright.live.config.js
```

It stops before identity confirmation/deeper research. Network failure, a consent page and a genuinely observed empty result remain distinct. Only run an applicable live check with the intended permitted source setup; do not count it as controlled-fixture coverage or bypass a block to make it pass.

For the existing network comparison diagnostic:

```powershell
node scripts/diagnose-browser-network.mjs --execution-label regular-powershell --discover-if-ready
```

The historical optional CDP diagnostic remains `npm.cmd run test:browser:cdp`. Repeated unsupported branded-Chrome attempts are not a replacement for the matching Playwright browser.

The test server is not owned/stopped by these commands. Keep business identity and workspace isolation intact, and do not point fixtures at a customer database or delivery account.

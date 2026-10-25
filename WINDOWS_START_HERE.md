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

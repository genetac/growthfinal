# Growth OS

Current application: **1.0.0-rc.40.7-solutions**. Growth OS is the business research, dossier and client-delivery workspace. Scout is its optional extension interface. The local standalone collector does not require Scout or a Google Places key.

## Start here

- [Project context and next work](docs/current/PROJECT-CONTEXT.md)
- [Current documentation index](docs/README.md)
- [Windows installation and troubleshooting](WINDOWS_START_HERE.md)

Open the repository root containing `package.json` and `package-lock.json`. In regular PowerShell, run each line separately:

```powershell
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run doctor
npm.cmd run local:start
```

On Linux/macOS use `npm` and `npx` instead of `npm.cmd` and `npx.cmd`. Keep the launch terminal open and use the printed URL. The launcher starts the app and local collector. A hosted installation needs its own reachable configured collector or supported provider.

Preserve an existing installation's database, uploads, configuration, browser profile and encryption key before upgrading. Source downloads do not contain that private runtime state.

The customer entry at `/welcome` opens a compact module explorer with actual isolated client UI examples. `/admin` holds the internal research/settings/agency workspace. New delivery proposals use a 30-day plan and 50/50 payments; services require administrator-reviewed prices and scope before intake.

## Work on the product

1. Discover candidates and confirm the exact business/location before deeper research.
2. Keep source observations, unknowns, inferences and owner-confirmed facts distinct.
3. Build one dossier and select a reviewed client scope. Catalog choices do not authorize provider actions or deployment.
4. Use the [current integration/intelligence plan](docs/current/integration-plan-v2/Growth-OS-Unified-Integration-Master-Plan.md) for future implementation. Its proposed workflows remain disabled.

Current implementations and open launch gates are indexed in [the documentation index](docs/README.md). Node/PHP client websites run separately from the Growth OS Worker application; their included setup guides are authoritative for those packages.

## Validate a source checkout

```text
npm run verify:docs
npm run typecheck
node tests/run-all-tests.cjs
npm run verify:schema
npm run verify:client-kits
```

The recursive runner still covers the full regression suite, including completed tests and nested content-intelligence tests. For everyday new work, use registered behavior/boundary pairs and `npm run test:active`; record passing pairs with `npm run test:complete -- <pair-id>`. The [test workflow](tests/README.md) preserves the completed baseline and explains how to run one pair or the full suite. [Validation](docs/current/VALIDATION.md) explains browser/client acceptance, release checksums and the difference between controlled tests and live certification.

The source tree was cleaned after the verified GitHub import. Superseded reports are recoverable from Git history at `89b4e320f6074c55f8762f4aa99d2897df34c29b`; they are not part of the current reading list. [Third-party notices](THIRD_PARTY_NOTICES.md) and [commercial release policy](COMMERCIAL-RELEASE-POLICY.md) remain applicable.

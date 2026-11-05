# Growthfinal expansion: review candidate

**Version 0.4.0-candidate · independent ZIP · Node 24.22.1 / Linux / local SQLite**

This package implements bounded manual workflows for **all 22 expansion capabilities**, with shared authentication, encrypted record storage, versioned migrations, evidence verification, CSV imports, reviewed source corrections, scheduled internal checks, durable erasure recovery and encrypted backup/restore. Explicit exception flows cover partial invoices, credits, order returns, rework, false positives and recovery retests. Each module remains separately selectable and bindable. The original master plan, 38 engine cards, 61-area crosswalk and provider/framework review material are included.

**It is a production candidate for review, not a certification that the entire master plan is implemented.** Connected provider execution, specialist country rules, complete business exceptions and actual Growthfinal client/host acceptance remain open. Nothing here has been deployed or merged into Growthfinal. Read [implementation status](docs/IMPLEMENTATION-STATUS.md), [module scope matrix](docs/MODULE-MATRIX.md) and [production review](docs/PRODUCTION-REVIEW.md) before using real information.

## Inspect and run

Install Node **24.22.1, major 24**. No npm dependencies, account, browser extension or internet connection is needed for the local checks.

```sh
npm test
npm run verify
npm run verify:docs
npm run demo:workflows
npm run demo:modules
npm run demo
node scripts/verify-manifest.mjs
```

All demos are synthetic and use in-memory databases. The workflow demo exercises all 22 lifecycles. [Validation](docs/VALIDATION.md) records the actual run and its boundaries.

| Path | Use |
|---|---|
| `capabilities/<id>/` | Separate entry point, source schema, workflow actions and review scope |
| `src/workflow-specs.mjs` | Domain actions, states, arithmetic and evidence requirements for all 22 modules |
| `src/secure-runtime.mjs` | Authenticated tenant/installation/module/record and per-action authorization |
| `src/amendment-store.mjs` | Independent corrections before business actions, preserved source/workflow history |
| `src/erasure-ledger.mjs` | Encrypted erasure intent log, crash reconciliation and recovered command receipts |
| `src/privacy-service.mjs` | Registered-record export, holds, reviewed erasure and signed erasure journal |
| `src/monitor-service.mjs` | Durable internal monitoring and independent finding verification |
| `src/backup.mjs` | Encrypted snapshots and restore with current erasures and credential revocation |
| `bin/operator.mjs` | Private installation, keys, selection, credentials, inspection, backup and restore commands |
| `integration/growthfinal/` | Pinned host interface evidence and a server-only integration example |
| `integration/operator-grants.template.json` | Explicit broad operator grants; reduce these before issuing staff credentials |
| `deploy/` | Container/service templates; actual image/host acceptance remains required |
| `frameworks/`, `adapters/` | Seven shared foundations and 36 optional integration/framework descriptors; CSV has bounded offline code |
| `test/pairs/`, `fixtures/` | Behavior, failure, concurrency, crash, privacy, HTTP and recovery checks |
| `source-plan.md`, `docs/engines/` | Original master plan and all 38 engine cards |

## Begin a private installation

Follow [operations](docs/OPERATIONS.md) for exact commands. Keep database, credentials and keys outside this source folder. Secrets are generated locally and are never bundled. `npm start` requires private database, keyfile and separate erasure-ledger paths and refuses unencrypted storage. Its default address is `127.0.0.1:4178`.

Use the [integration guide](docs/INTEGRATION.md) to reconcile with the current Growthfinal branch. The package has a `ModuleApi` compatible adapter and generic operator forms, but it is not already registered in Growthfinal’s catalog, generated client or role system. Existing contacts, orders, payments, stock and consent remain authoritative in their current systems.

## What production review must establish

The supplied checks cover controlled fixtures on one local Node/Linux runtime. Reviewers must accept the exact finite scope, real host build, actual sign-in/roles/UI, capacity, key management, offsite backups, current erasure-journal replication, monitoring delivery and specialist jurisdiction/provider requirements. `npm run release:check` stays blocked without matching operator-reported acceptance references. It never activates anything. Controlled test success cannot satisfy a live acceptance gate.

The separate legacy `CareStore` demo remains available for comparison. It is not the encrypted production-candidate monitor store and must not receive real personal data through its permissive demonstration bridge.

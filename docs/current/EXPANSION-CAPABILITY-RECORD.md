# Expansion capabilities: native integration record

Living record of the 22 expansion capabilities from the Universal Engine review package (`universal-engine/`, imported 5 November 2026 from `Growthfinal-Universal-Engine-Implementation-v0.1-review.zip`, SHA-256 in `universal-engine/IMPORT-RECORD.json`). Each capability is rebuilt as a native Growthfinal module pack on the shared kernel, for Node and PHP. The package's code, workflow contracts, calculations and tests are the reusable source.

**Everything here is provisional.** A capability is complete only after independent review and re-verification, and after live provider, deployment and client acceptance where those apply. Catalog coverage and passing local tests are not production delivery.

## How the integration is built

- **The kernel owns** identity, business scope, permissions, the module database, secrets (server environment), scheduled jobs (`growth-schedule`), audit history, backups (operations pack), export and erasure. The package's separate encrypted database, erasure ledger and staff credentials are **not** carried into client sites.
- **Evidence workflows** are added to the kernel once (Node `kernel/node/workflow.ts`, PHP `kernel/php/Workflow.php`). They execute each capability's language-independent `workflow.contract.json`: states, actions, input fields, required evidence kinds and the independent-actor rule. They also keep append-only history, evidence with independent verification, validity windows and revocation, and care findings closed only by a fresh passing check.
- **Each capability pack** supplies its record model, its calculations (ported to both languages, checked against the package's calculation vectors) and its action rules.
- **The Universal Engine** (PostgreSQL/R2 operator infrastructure) stays an isolated component for Growthfinal's hosted service. Client kits never contain it; a packaging check proves this.

## Classification against current Growthfinal modules (5 November 2026)

Legend: **new**: no current module covers it; it becomes its own pack. **consolidate**: an existing module is the authority, and the capability extends it instead of duplicating records. All 22 are **reusable with changes**: the contracts and calculations port; the storage, identity and erasure parts are replaced by the kernel's.

| Capability | Classification | Growthfinal home / authority | Related existing modules | Native status |
|---|---|---|---|---|
| cash-flow | new | own pack | invoicing, accounting, payment-requests | **in progress (representative module)** |
| tax-workspace | new | own pack | accounting, invoicing | not started |
| fx-exposure | new | own pack | cash-flow, accounting | not started |
| spend-control | new, linked | own pack (budgets) | expenses (claims), accounting | not started |
| order-operations | consolidate | online-store / local-till orders | inventory, payment-requests | not started |
| delivery-quality | consolidate | field-service jobs | change-requests | not started |
| process-insights | new | own pack | automations | not started |
| supplier-management | new, linked | own pack | inventory (receipts via a shared ledger), expenses | not started |
| logistics | new, linked | own pack | online-store fulfilment, inventory | not started |
| demand-planning | new | own pack | inventory, supplier-management | not started |
| recruiting | new | own pack (personal data) | staff-onboarding, appointments | not started |
| staff-feedback | new | own pack (aggregate only) | staff-planning | not started |
| goals-feedback | new | own pack | staff-feedback | not started |
| security-events | new, linked | own pack | access-review, change-requests (security requests) | not started |
| compliance-workspace | new | own pack | privacy-requests, policy-register | not started |
| contract-lifecycle | new, linked | own pack | esign (signatory receipts), quotes | not started |
| dispute-casework | new, linked | own pack | payment-requests, online-store | not started |
| policy-register | new, linked | own pack | staff-onboarding, training-plan | not started |
| sustainability-records | new | own pack | expenses, accounting | not started |
| risk-register | new | own pack | compliance-workspace, continuity | not started |
| continuity | new, linked | own pack | operations (backups, restore drills) | not started |
| trade-watch | new | own pack | supplier-management, risk-register | not started |

None is **blocked** in the manual, evidence-workflow mode. Connected modes (bank feeds, tax filing, FX feeds, carriers, sanctions screening, signature verification) are blocked on named providers and specialist decisions. They stay visibly unavailable.

## Package audit reproduced on this machine (5 November 2026, Windows 10, Node 24.22.0)

| Check | Package claim (Linux, Node 24.22.1) | Reproduced here |
|---|---|---|
| Expansion kit suite | 184 passed | **178 passed, 6 failed**. All 6 are Windows defects: `fsync` on a directory (`EPERM`), POSIX file-mode checks, `URL.pathname` used as a file path, `SIGTERM` handling. |
| Engine suite | 57 passed | **54 passed, 3 failed**. Same causes: directory `fsync` surfaces as an HTTP 500 for private assets, and POSIX key-file permission checks. |
| Engine contract typecheck | passed | passed |
| `verify` (file integrity, catalog consistency) | passed | passed: 411 manifest rows, 83 scope references, 16 frameworks |
| `demo` (synthetic end to end) | passed | passed (`liveProvidersUsed: false`) |

Node 24.22.0 is below the package's declared engine range (`>=24.22.1`); npm warned and installed. The package itself lists Windows as unverified.

Repairs (5 November 2026): directory sync skipped on Windows only (`src/assets.mjs`, `expansion-reference/src/backup.mjs`), staged-file flush through a read-write handle, test script paths through `fileURLToPath`, POSIX-only permission and `SIGTERM` assertions guarded by platform. After the repairs: **engine 57/57, kit 184/184** on this machine. POSIX durability behaviour is unchanged.

## Completion log

| Date | Capability / component | Change | Evidence | Remaining |
|---|---|---|---|---|
| 2026-11-05 | universal-engine component | Imported as an isolated top-level component; Windows defects repaired; excluded from the root typecheck. | `IMPORT-RECORD.json`; pair `universal-engine-component` (receipt `tests/completed/universal-engine-component-20261105034735373.json`) | PostgreSQL/R2, Linux and hosted runs; authenticated tenant-scoped interface to client sites |

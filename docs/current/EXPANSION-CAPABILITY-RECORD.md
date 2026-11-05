# Expansion capabilities: native integration record

Living record of the 22 expansion capabilities from the Universal Engine review package (`universal-engine/`, imported 5 November 2026 from `Growthfinal-Universal-Engine-Implementation-v0.1-review.zip`, SHA-256 in `universal-engine/IMPORT-RECORD.json`). Each capability is rebuilt as a native Growthfinal module pack on the shared kernel, for Node and PHP. The package's code, workflow contracts, calculations and tests are the reusable source.

**Everything here is provisional.** A capability is complete only after independent review and re-verification, and after live provider, deployment and client acceptance where those apply. Catalog coverage and passing local tests are not production delivery.

## How the integration is built

- **The kernel owns** identity, business scope, permissions, the module database, secrets (server environment), scheduled jobs (`growth-schedule`), audit history, backups (operations pack), export and erasure. The package's separate encrypted database, erasure ledger and staff credentials are **not** carried into client sites.
- **Evidence workflows** are added to the kernel once (Node `kernel/node/workflow.ts`, PHP `kernel/php/Workflow.php`). They execute each capability's language-independent `workflow.contract.json`: states, actions, input fields, required evidence kinds and the independent-actor rule. They also keep append-only history, evidence with independent verification, validity windows and revocation, and care findings closed only by a fresh passing check.
- **Each capability pack** supplies its record model, its calculations (ported to both languages, checked against the package's calculation vectors) and its action rules.
- **The Universal Engine** (PostgreSQL/R2 operator infrastructure) stays an isolated component for Growthfinal's hosted service. Client kits never contain it; a packaging check proves this.

## Who owns what across the two sides

| Concern | Client installation (Growthfinal kernel) | Universal Engine (operator side) |
|---|---|---|
| Business records of a capability | Authoritative: the pack's tables in the client's module database | None. It does not keep a second copy. |
| Identity and sign-in | The kit's own staff accounts and sessions; actors are recorded by name | Its own operator staff accounts only; never client staff or customers |
| Permissions | The pack's permission, owner gating and the workflow's independent-actor rule | Operator roles for the hosted service |
| Secrets | The client server environment; never stored in the database | Its own key files and environment; never copied into kits |
| Scheduled jobs | `growth-schedule` (Node) and `growth-schedule.php` (PHP) run the pack's declared commands | Its own job runner for hosted features |
| Audit history | Append-only workflow and finding history in the client database | Its own event log for operator actions |
| Backups and restore | The operations pack (`VACUUM INTO`, hash manifest, restore drill) | Its own encrypted backups of operator data |
| Export and erasure | The pack's owner export and erasure; erasure keeps amounts, states and hashes and clears text | Applies only to operator data it holds |

Since 5 November 2026 the [bridge](UE-BRIDGE.md) connects client installations to the engine in CONNECTED mode for care alerts (v0.1, local verification). When one is, it must use an authenticated, business-scoped interface. It must have explicit unavailable and failure behaviour, and the client pack stays the record of truth.

## Record-workflow layer (5 November 2026)

Most capabilities keep one typed record per case: an obligation, an exposure, a risk or a policy revision. For these, the kernel's **record-workflow layer** does the shared work: `RecordWorkflowStore` and `recordWorkflowModule` in `workflow.ts`, `RecordWorkflowStore::handlers` in `Workflow.php`.

- **Pack declares:** its fields and workflow settings (`RecordSchema`, carried to PHP as `records` in `contract.json`), its record checks, action inputs, action rules and care rules.
- **Kernel provides:** validation with the same messages on both runtimes, record edits only before the workflow starts, list, detail, owner export, erasure, and the standard API and console.
- **Kernel workflow additions:** an action may end in a computed, declared state (policy acknowledgements). An action may also check when its evidence was observed and submitted (risk control tests).
- **Ordering:** rows with equal times are ordered by insertion, so both runtimes list them identically.

## Links to existing modules (batch 4)

The partner module stays the authority for its records. A linked pack reads only the partner's versioned view and never writes to it.

**New views.** Expenses `growth_expense_claims_v1`, field service `growth_field_jobs_v1`, online store `growth_store_orders_v1` and `growth_store_order_lines_v1`. These are added to both runtimes; inventory's `growth_inventory_available_v1` already existed.

**Behaviour by partner state:**
- **Partner disabled:** the pack works in a labelled manual mode, with a manual order, a manual job, or free-text SKUs and expense references.
- **Partner enabled but its tables not created yet:** the kernel sets it up on first need, or refuses with `unavailable`. It never falls back silently.

**Open gaps:**
- Supplier receipts are not posted to inventory. That needs a shared ledger like the stock holds, and an owner decision on which module records receiving.
- Local-till sales are not linked to order fulfilment.

## Verified pattern (from cash-flow), to repeat for each capability

1. **Pack.** `module.json`, store and API on Node, a PHP twin, the kit's workflow contract and its record model. Ported calculations are checked against the kit's own functions.
2. **Selection.** Module ID selectable in kits. The solution mapping is a partial slice unless the pack covers the whole service.
3. **Permissions.** The pack's permission. Owner-only for export and erasure. Evidence is verified by another person, and approval steps need another person.
4. **Workflow.** Real work through the kernel service, with every refusal identical on both runtimes (`tests/helpers/php-parity.mjs`).
5. **Jobs.** A scheduled `care-check`, run by the kit's cron script in a generated client.
6. **Care.** Findings open on a failing result and close only on a later passing result. Unknown results change nothing.
7. **Export, erasure, recovery.** Owner export; erasure; an operations backup, drill and restore of the module database.

## Classification against current Growthfinal modules (5 November 2026)

Legend: **new**: no current module covers it; it becomes its own pack. **consolidate**: an existing module is the authority, and the capability extends it instead of duplicating records. All 22 are **reusable with changes**: the contracts and calculations port; the storage, identity and erasure parts are replaced by the kernel's.

| Capability | Classification | Growthfinal home / authority | Related existing modules | Native status |
|---|---|---|---|---|
| cash-flow | new | own pack (partial slice of the accounting solution) | invoicing, accounting, payment-requests | **native pack on Node and PHP, local verification passed; provisional** (pair `cash-flow`) |
| tax-workspace | new | own pack (partial slice of accounting) | accounting, invoicing | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-1`) |
| fx-exposure | new | own pack (partial slice of accounting) | cash-flow, accounting | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-1`) |
| spend-control | new, linked | own pack (budgets; partial slice of expenses). Expense claims stay in expenses and are read through `growth_expense_claims_v1` | expenses (claims), accounting | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-4`) |
| order-operations | consolidate | fulfilment workflow on online-store orders (lines read through `growth_store_orders_v1` / `growth_store_order_lines_v1`; the order is never changed); manual orders otherwise. Local-till sales are not linked | inventory, payment-requests | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-4`) |
| delivery-quality | consolidate | quality checks on field-service jobs (read through `growth_field_jobs_v1`; the job is never changed); manual jobs otherwise | change-requests | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-4`) |
| process-insights | new | own pack (partial slice of workflow-automation) | automations | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-4`) |
| supplier-management | new, linked | own pack (partial slice of inventory). SKUs checked through `growth_inventory_available_v1`; receipts are **not** posted to inventory yet | inventory (receipts via a shared ledger), expenses | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-4`) |
| logistics | new, linked | own pack (partial slice of ecommerce; pickup-delivery is already delivered by the restaurant kit). Order numbers checked through `growth_store_orders_v1` | online-store fulfilment, inventory | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-4`) |
| demand-planning | new | own pack (partial slice of inventory). SKUs checked through inventory | inventory, supplier-management | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-4`) |
| recruiting | new | own pack (personal data; partial slice of staff-onboarding) | staff-onboarding, appointments | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-3`) |
| staff-feedback | new | own pack (aggregate only; partial slice of staff-onboarding) | staff-planning | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-3`) |
| goals-feedback | new | own pack (partial slice of staff-onboarding) | staff-feedback | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-3`) |
| security-events | new, linked | own pack (partial slice of access-security) | access-review, change-requests (security requests) | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-2`) |
| compliance-workspace | new | own pack (partial slice of access-security) | privacy-requests, policy-register | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-2`) |
| contract-lifecycle | new, linked | own pack (partial slice of esign) | esign (signatory receipts), quotes | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-2`) |
| dispute-casework | new, linked | own pack (partial slice of payment-security) | payment-requests, online-store | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-2`) |
| policy-register | new, linked | own pack (partial slice of staff-onboarding) | staff-onboarding, training-plan | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-1`) |
| sustainability-records | new | own pack (partial slice of analytics) | expenses, accounting | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-3`) |
| risk-register | new | own pack (partial slice of access-security) | compliance-workspace, continuity | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-1`) |
| continuity | new, linked | own pack (partial slice of backups) | operations (backups, restore drills) | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-2`) |
| trade-watch | new | own pack (partial slice of public-research) | supplier-management, risk-register | **native pack on Node and PHP, local verification passed; provisional** (pair `expansion-batch-3`) |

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
| 2026-11-05 | spend-control, order-operations, delivery-quality, process-insights, supplier-management, logistics, demand-planning | Linked native packs with each kit workflow contract and its exception actions: part invoices, increased reservations, credits, reopen, returns that restore earlier evidence, rework. C06, C09 and C12 ports. Kernel additions: settings derived from a linked source, evidence restoration, declared extra end states. The kit's process workflow ends in an undeclared `complete` state, now declared by the pack. New read views on expenses, field service and online store. | pair `expansion-batch-4` (Node/PHP parity of each full workflow and of refusals; real partner stores in one database; manual and fail-safe modes; generated PHP client with partner views and cron) | Inventory posting of supplier receipts; local-till link; browser walk-through; independent review; client acceptance |
| 2026-11-05 | recruiting, staff-feedback, goals-feedback, sustainability-records, trade-watch | Native packs with each kit workflow contract, including revise-target. Record layer gains starting facts and table-like fields. PHP gains shared exact decimal-string arithmetic in the kernel, now also used by FX. Goal targets change in facts with full history; the settings keep the original. Survey averages are stored as integer hundredths. | pair `expansion-batch-3` (Node/PHP parity of each full workflow and of refusals, exact conversion beyond 64 bits, generated PHP client cron for all five) | Browser walk-through; independent review; client acceptance; a privacy review of recruiting retention. Applicant portals, survey collection and source fetching stay unavailable. |
| 2026-11-05 | security-events, compliance-workspace, contract-lifecycle, dispute-casework, continuity | Native packs with each kit workflow contract, including the kit's extra actions: security dismissal after an independent false-positive review, and a continuity retest that starts a new evidence cycle. C15 recovery port. Record layer gains choice fields, optional lists and time-aware record checks. Care checks: triage deadlines by severity, evidence expiry, contract renewal notice windows, dispute deadlines within 48 hours, overdue drills and review dates. Fixed: a PHP list-length message lost its range (UTF-8 dash read as part of the variable name). | pair `expansion-batch-2` (Node/PHP parity of each full workflow and of refusals, C15 against the kit, generated PHP client cron for all five) | Browser walk-through; independent review; client acceptance. Signing, provider dispute submission and system scanning stay unavailable. |
| 2026-11-05 | tax-workspace, fx-exposure, risk-register, policy-register | Native packs on the record-workflow layer with each kit workflow contract; C05 FX estimate ported exactly (PHP uses decimal-string arithmetic, no bcmath or GMP); pack rules for the assigned tax reviewer, rate freshness, control tests after the plan, appetite and review dates, per-person policy acknowledgements; care checks for filing due, stale rates, review dates, expired acceptance and overdue acknowledgements. | pair `expansion-batch-1` (Node/PHP parity of each full workflow and of refusals, C05 vectors against the kit, generated PHP client cron for all four) | Browser walk-through; independent review; client and accountant acceptance. Rate feeds and tax filing stay unavailable. |
| 2026-11-05 | kernel record-workflow layer | Generic typed records with edit-before-start, export, erasure and console; dynamic action states; evidence timing in action rules; insertion-order tie-breaks. | pairs `expansion-batch-1`, `cash-flow` | Review of the layer by an independent reviewer |
| 2026-11-05 | kernel evidence-workflow service | `kernel/node/workflow.ts`, `kernel/php/Workflow.php`; workflow contract carried in `contract.json`; generator and harnesses load it. | pair `cash-flow` | Second capability on the service; review of the service by an independent reviewer |
| 2026-11-05 | cash-flow | Native pack: scenarios, flows, C04 projection, review, approve and close with evidence, care checks (reserve floor, review date, overdue close, evidence validity), export, erasure. | pair `cash-flow` (Node/PHP parity, C04 vectors against the kit, backup/drill/restore, generated PHP client with cron) | Browser check done for create, flow, projection and care finding (PHP client); independent steps in a browser with two staff accounts; Node kit served end to end; independent review; client acceptance. Bank or accounting connections stay unavailable. |
| 2026-11-05 | universal-engine component | Imported as an isolated top-level component; Windows defects repaired; excluded from the root typecheck. | `IMPORT-RECORD.json`; pair `universal-engine-component` (receipt `tests/completed/universal-engine-component-20261105034735373.json`) | PostgreSQL/R2, Linux and hosted runs; authenticated tenant-scoped interface to client sites |

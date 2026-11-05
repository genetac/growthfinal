# Review handoff

The user requested a separate code ZIP so ongoing Growthfinal fixes can continue independently. This package is version **0.4.0-candidate**, based on the original Business Modules and Care Master Plan. The plan, all 38 engine cards and 61-area crosswalk are preserved. The new code implements finite manual workflow units for all 22 expansion candidates, not every production feature in the master plan.

## Review in this order

1. Read [status](IMPLEMENTATION-STATUS.md), [finite module scopes](MODULE-MATRIX.md) and [production review](PRODUCTION-REVIEW.md). Keep open production gates visible.
2. Run the documented local checks and all three synthetic demos. Inspect paired behavior/failure tests and the explicit controlled classification of fixtures. The crash test exits an isolated worker during a transaction; it is not a power-loss/storage-failure qualification.
3. Inspect `secure-runtime.mjs`, `operations.mjs`, migrations, codec and maintenance. Confirm no client actor/tenant override, record/collection leakage, credential role escalation or transaction gap. Review key rotation, version-2 to version-3 migration, early-source correction history, command-result redaction and separate durable erasure intents/replay.
4. Review each module’s workflow contract, strict field validator, current proof validity, source immutability and evidence replacement limits. Check realistic quantity, money, clock, privacy and approval cases against the finite scope. Tax, HR, contracts, compliance, sustainability, security and trade require qualified specialists.
5. Inspect privacy export component pagination, reviewed erasure set, holds, owned child removal, command/batch redaction and tombstones. Confirm subject registration completeness and lawful handling of shared records, external files/providers and retained audit metadata.
6. Inspect internal monitoring: unknown/stale/paused must not close findings; independent verification needs a subsequent pass event, including within one clock millisecond. Review external collector, notification and oncall ownership before care promises.
7. Run an actual offsite snapshot/key-loss/current-journal restore drill. Confirm a later erasure is not resurrected, old credentials remain invalid, unaffected records reconcile and the complete client’s other data/files/configuration are restored together.
8. Reconcile the pinned host adapter against current Growthfinal, its selected-module resolution, generator restrictions, package dependency delivery, role system and actual UI/build. Use the target repository’s current test-stage workflow and retained regressions.

## Concrete integration queue

| Order | Deliverable | Evidence needed |
|---|---|---|
| 1 | One selected module in an isolated generated Growthfinal client | Actual compiled build, two real actor roles, disabled-module test and browser journey |
| 2 | Private runtime operational qualification | Filesystem/key custody, capacity, worker restart, rate limits, health and real alert delivery |
| 3 | Full privacy/recovery qualification | Subject mapping, external-copy coordination, durable current journal and independent restore drill |
| 4 | Specialist finite-scope acceptance | Actual client/jurisdiction, rules/factors/deadlines, source evidence and signed scope |
| 5 | Remaining business exceptions | Late source amendments, commerce/payment/stock compensation, supplier returns and other operational paths outside the supplied finite actions |
| 6 | One explicitly selected provider connector | Real protocol/SDK, signatures, replay/uncertain reconciliation, credentials, limits/cost and named-account result |
| 7 | Further modules/runtimes | Repeat actual build, role/UI, scope, provider-if-needed and recovery qualification independently |

## Files and claim discipline

`capability.contract.json` is a review contract; `workflow.contract.json` describes executable actions. Neither is a live Growthfinal pack registration. Existing integrations are optional references, not implicit dependencies or automatic synchronization. The BFF example is server-only and has not been compiled inside the target app. Candidate TypeScript declarations need the actual host compiler and Node types.

The former plaintext `CareStore` and permissive bridges remain clearly marked comparison prototypes. They must not be used as the new encrypted/authenticated monitoring path. No live campaign, message, call, payment, filing, booking, provider installation, repository merge or website deployment occurred.

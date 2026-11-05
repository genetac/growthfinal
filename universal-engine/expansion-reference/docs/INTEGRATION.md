# Growthfinal integration

Integrate into an isolated checkout after the other agent’s fixes are reconciled. This ZIP has not changed the repository or any active installation.

## Observed host interface

The reference was read for the v0.3 reference from GitHub `main` at `51de89019245b27addf8a016a237dc6b162d8978` on 4 November 2026. The snapshot exposes **36 module-pack descriptors**; that is a source inventory, not a production-ready count. [Host reference metadata](../integration/growthfinal/host-reference.json) pins the relevant files. Another branch or uncommitted work may differ.

The generator reads each `client-runtime-adapters/modules/<id>/module.json`, `store.ts` and `api.ts`, then generates route/source/metadata files. Its `adminHandlers` accepts a `ModuleApi` object, applies selected-module, sign-in, origin and permission checks, then passes a trusted actor to each operation. The existing console understands declarative form/view metadata. A valid metadata row alone does not register a finished operational system.

## Supplied adapter

`createGrowthfinalModuleApi` implements that object shape for one fixed capability, tenant and installation. It checks that the server’s credential belongs to the actual host actor before calling the transactional runtime. Each credential needs explicit module, operation, record and workflow-action rights. Shared owner credentials must not stand in for distinct staff or reviewers.

The host’s outer POST field `action` identifies the API command. An inner workflow transition therefore uses **`workflowAction`** in this adapter. The standalone JSON service continues to use `input.action`. This mapping has a regression test.

The adapter includes generic operator record/workflow/evidence/correction forms and record/workflow/care views. These help an engineer review the finite scope through the existing console. They are not a completed customer UI or accessibility qualification. By default every operation is owner-only. Set `ownerOnly:false` only after the host permission and per-actor narrow grants have been reviewed; backend independent-actor and action checks still apply.

[The server integration example](../integration/growthfinal/api.example.ts) shows the imports and handler wiring. `createHostRuntime` loads an existing encrypted database, its registered erasure ledger and private actor credential files. It never creates an installation, selects modules or mints credentials during a request. Keys and actor files must remain outside browser bundles and exported public client assets.

## Installation sequence

1. Inspect the actual target `AGENTS.md`, current docs, generator, permissions, private database policy and unmerged work. `node scripts/inspect-growthfinal.mjs /absolute/checkout` is read-only source comparison, not a build or compatibility certificate.
2. Choose one finite capability and its manual/import mode. Read its source schema, workflow contract, master-plan engine card and the [scope matrix](MODULE-MATRIX.md). Decide the current source owner and missing amendment/compensation behavior.
3. Review the library code. Install or vendor it as a **server-only** package. If the client builder emits a bare package import, extend its package/dependency/source manifest deliberately so the dependency is actually delivered. The current pack generator does not automatically copy this entire library or accept arbitrary relative imports.
4. Register the actual pack, solution/catalog mapping, module selection guard, role permission and source hash using the host’s real registries. Do not rename `capability.contract.json` to `module.json`; they are different contracts. Resolve existing module/solution names rather than overwriting them.
5. Initialize private encrypted storage, register the separate durable erasure ledger and explicitly enable only selected modules using [operations](OPERATIONS.md). Map actual host identities to distinct scoped credentials. Reconcile business/tenant/installation identity with the host; its `local` store default is not enterprise tenant isolation.
6. Bind the adapter or port the reviewed domain logic into the host kernel. The separate database approach needs coordinated full-client backups and privacy rights. If consolidating into the host store, retain transaction, encryption, source-authority, idempotency and evidence behavior with equivalent tests.
7. Run monitors in an actual persistent worker or supported scheduler. A timer inside a serverless request is insufficient. The supplied internal worker does not contact staff; implement and test approved notification/oncall delivery separately.
8. Generate and build an actual selected client; compile the declarations against its TypeScript/Node types. Test sign-in, at least two real actor roles, disabled selections, record limits, generic forms, one complete domain journey and failure recovery in its real browser and host.
9. Run the repository’s retained regressions and register new behavior/failure pairs under its current test-stage rules. Update current context/validation and acceptance evidence. Do not substitute this ZIP’s test count for repository validation.
10. Complete the [production review](PRODUCTION-REVIEW.md) and exact client scope. Add provider transports only with source authority, signatures/webhooks, idempotency, uncertain-result reconciliation, billing/limits, privacy and named-account acceptance.

## Module connections

Fourteen internal optional pairs can be explicitly connected and linked through record references. Neither module is selected by connecting another. Disabling a module disables its connections; re-enabling it requires an explicit reconnection. This preserves separate authority and does not implement automatic order, accounting, stock or shipment synchronization.

`prepareCareObservation` and the legacy care database are an explicitly non-atomic comparison path. New production-candidate monitoring is within `ModuleWorkspace`; do not treat the old cross-database helper as a completed outbox/reconciliation system. `prepareReplenishment` proposes a quantity from a linked demand/supplier record and reviewed item/unit mapping; it never buys anything.

## Version-3 storage and source correction

The source package upgrades its version-2 schema without changing record/receipt bytes or the original two migration checksums. The new tables preserve source revisions and correction proposals. A correction can only replace an initial workflow with no business actions. A stale source/flow/workflow fingerprint, a proposer approving their own change, or an old approval proof rejects the change. Applying it preserves the previous source and configuration, advances revisions and clears active workflow approvals. Existing commercial order source IDs/systems cannot be replaced; source revisions must advance.

Private erasure uses a separate local SQLite ledger. The approved intent commits there before deleting application data. Recovery replays outstanding intents and reconstructs their original command receipts before the authenticated service resumes. The databases are not an atomic multi-file transaction; the deliberate write order and replay protocol handle interrupted application commits. Registered ledgers cannot be silently omitted or recreated. Replicate the current ledger independently and keep restored installations offline until the authoritative ledger/key/minimum sequence are confirmed.

Care thresholds bind to explicit source dimensions. Currency, unit, reporting-period or other bound dimension changes produce unknown and require reviewed replacement controls. Old version-2 monitor definitions require explicit review/configuration before they can pass under this binding. Ordinary balance/expense updates retain their dimensions and are monitored through the same exact calculation as the workflow. Internal candidate reference links do not require a remote-provider mode; links to unimplemented external/host integrations remain separately gated.

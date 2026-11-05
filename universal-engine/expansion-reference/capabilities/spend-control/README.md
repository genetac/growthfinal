# spend-control

Bounded Node manual-workflow and create-only CSV import candidate. Production acceptance is still required for the selected client, runtime and jurisdiction.

Plan: [E07](../../docs/engines/E07.md). Source fields: [domain blueprint](domain.blueprint.json). Executable lifecycle: [workflow contract](workflow.contract.json).

Initial state: **open**. Actions: `reserve`, `release`, `record-expense`, `submit-close`, `approve-close`, `invoice-part`, `increase-reservation`, `record-credit`, `reopen`. Each action declares state, fields, evidence kinds and independent-review requirements. Config and field values are strictly validated by [workflow-specs.mjs](../../src/workflow-specs.mjs).

Use [workflow examples](../../fixtures/workflow-stories.mjs), [production review](../../docs/PRODUCTION-REVIEW.md) and [integration guide](../../docs/INTEGRATION.md). Source records lock when a workflow starts. A reviewed amendment can replace an untouched initial workflow while preserving its previous source and configuration. Executed business facts require the specific return, credit, rework or other action supplied for that module; unsupported exceptions still need a reviewed extension.

External execution is disabled. Optional connections in [capability.contract.json](capability.contract.json) never select other modules automatically.

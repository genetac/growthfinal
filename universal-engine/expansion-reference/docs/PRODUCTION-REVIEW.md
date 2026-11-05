# Production review and finite-scope release

Version 0.4.0 is a candidate. All **22 finite manual workflows** are implemented and exercised by controlled tests; the complete master-plan engines, connected modes, country rules and every possible business exception are not. This revision adds independently approved initial-source corrections, explicit business exception paths and local durable erasure recovery. A reviewer must approve the actual bounded unit, not infer readiness from the number of modules, files or passing tests.

## Required evidence

For each selected capability and mode, [release-gates.json](../data/release-gates.json) requires:

- Independent code review of the exact source fingerprint.
- An actual generated host build and module registration.
- Real sign-in, actor/role/record authorization and selected-module behavior.
- Actual admin/client UI, browser and accessibility acceptance.
- A finite client scope, supported capacity and source-authority agreement.
- Key custody, expiry/revocation/rotation and recovery drills.
- Restore using the latest signed erasure journal and revoked old credentials.
- Durable offsite ledger/journal/backup replication and a real loss/recovery exercise.
- Actual monitoring notification/oncall delivery, stale-source and worker-failure detection.
- Audit/retention/export policy, rollback and incident handling.
- The module-specific specialist review shown in the gate file and the [scope matrix](MODULE-MATRIX.md).

CSV import additionally needs actual file encoding, unit/identity mapping and duplicate/partial-import acceptance. Connected provider mode and other runtimes remain blocked because their implementations are absent; a receipt cannot turn a descriptor into working code.

## Review protocol

```sh
npm test
npm run verify
npm run verify:docs
npm run demo:workflows
node scripts/verify-manifest.mjs
npm run verify:source
```

Record the source digest, target host build hash, configuration hash, runtime profile and jurisdiction reference. Use runtime profile `node24-linux-local-sqlite` only for that reviewed deployment. The source digest covers runtime, contracts, data, integration, deployment and build scripts. The distribution manifest separately covers documentation, tests and fixtures. The original plan’s hash is unchanged.

Prepare a private JSON input containing `moduleId`, `mode`, `context` and `receipts`. Each acceptance receipt references `gateId`, the same module/mode/context, `reviewerRef`, `evidenceRef`, UTC `recordedAt`/`validUntil`, `result` and `evidenceClass`. Only `live-operator-reported` evidence can satisfy a gate. Controlled examples, old configurations, future/expired records, failed results and ambiguous same-time results do not qualify.

```sh
npm run release:check -- /absolute/private/review-context.json
```

With no review file the command exits 2 and reports blocked. No actual pass receipts are bundled. The evaluator checks consistency/freshness of references; it cannot authenticate a human claim or independently inspect a provider receipt. An independent reviewer still checks the underlying evidence. Evaluation never selects a module, enables a provider or deploys the system.

## Current release decision

**Live production acceptance remains blocked.** Local tests demonstrate bounded behavior on the recorded environment. TypeScript host compilation, real generated-client build/browser/SSO, container/Windows/PHP/Workers acceptance, offsite journal replication, actual alert delivery, target capacity and specialist/provider acceptance have not been completed in this task. The release gate preserves those distinctions.

This is an implementation handoff with concrete runnable code, not a declaration that the broader platform is finished. Continue within the finite modules, use existing source owners, and extend missing amendment/compensation paths with their own reviewed behavior and failure tests before promising them to a client.

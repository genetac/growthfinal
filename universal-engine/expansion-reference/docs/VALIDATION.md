# Validation

**0.4.0-candidate · 4 November 2026 · controlled local evidence**

The full suite passed **184 tests, zero failures, zero skips** across 62 test files in 30 pair groups. All 52 v0.3 test files were retained. Four files were revised for the new schema/ledger configuration and additional care/catalog failure coverage. The earlier 137 cases remain represented, with 47 additional cases. The [actual TAP result](validation/controlled-run.tap), [structured result](validation/controlled-run.json) and [test-file hashes](validation/test-files.json) are included.

| Check | Result and scope |
|---|---|
| Full Node suite | 184/184 passed on Node v24.22.1, SQLite 3.53.4, ICU 78.3, Linux x64 |
| Source corrections | All 22 initial workflows support independently approved corrections, preserved source/configuration history, revision checks and fresh post-proposal evidence |
| Business exceptions | Partial invoices/credits, reviewed returns, rework, false-positive review and continuity retests preserve historical facts and reject excess/duplicate actions |
| 22 domain lifecycles | Every finite manual workflow reached its expected reviewed state with synthetic evidence |
| Domain failure paths | Missing/wrong/stale/revoked proof, self-approval, excess/duplicate quantities, expired rates, insufficient milestones, missing signers, wrong outcome amounts, cohort suppression, appetite and recovery-target failures rejected |
| Authentication and scope | Expiry/revocation, token tampering, supplied tenant/actor/site, module/record/collection/action grants and disabled selections checked |
| Encryption/migration | Protected records, evidence, receipts and history survive conversion/rotation/reopen; context/wrong-key/tag and checksum failures rejected; quoted legacy installation names preserved |
| Durable erasure ledger | Separate encrypted intent commits before application deletion; forced failure/process termination recovers deletion and its original command receipt before service resumes. Registered identity, missing file, chain, restore watermark and rotation checks exercised |
| Version-2 migration | Actual v0.3 DDL/checksums upgrade to version 3 without changing record/receipt bytes; altered migration checksum rejected; version identity is also guarded by the loader |
| Privacy/recovery | Component pagination, holds, reviewed set, owned child/receipt removal, tombstones, signed journal, later erasure on restore and restored credential revocation checked |
| Monitoring | Shared spend projection, source-dimension binding, per-record care lists, one due evaluation, stale/unknown/paused distinctions, no automatic finding closure, independent subsequent-pass verification and recurrence reopening checked |
| Real HTTP service | Authenticated request, origin/media/stream limits, safe logs, rate limit and credential revocation exercised on a private listener |
| Operator and process | Real key/install/select/token/inspect/backup/restore commands; private host binding; service startup, authenticated call and SIGTERM drain passed |
| Concurrency/crash | Competing workers advance a workflow once; deliberate worker exit before commit restores committed state without a partial receipt |
| Host adapter contract | Fixed scope, distinct actor credential and inner `workflowAction` mapping exercised; actual host build/registration not run |
| CSV | Quoting/semicolon/exact money, type/size/header rejection, duplicate prevention and atomic rollback/replay checked |
| Package verification | 22 candidate contracts/workflows, 38 engine cards, 61 reference IDs, 14 optional reference pairs, seven foundations, 36 descriptors and original-plan hash consistent |
| Documentation | Local Markdown links checked; command/example/runbook references resolved |
| Demos | Legacy care, manual connections and all 22 evidence workflows ran with synthetic in-memory records |
| Type declarations | Root/per-capability declarations and host-example syntax inspected/parsed. Actual TypeScript type compilation not run; compiler is unavailable here |
| Distribution | Manifest and fresh-extraction verification are completed as the final packaging checks |

The original source-plan SHA-256 is `504c3b4499c5412d7931694e5bc9b52d285992b35b5763c0a12962bc441a805b`. The exact executable source digest is in the structured result and can be recomputed with `npm run verify:source`. The archive manifest covers the complete delivered tree.

## Not established by these checks

No actual Growthfinal generated client was registered, compiled, browser-tested or deployed. No provider account/SDK was used, no country rule/factor/deadline was certified, and no external action was performed. Hosted CI, container image/build, Windows/PHP/Workers, scale/availability, power-loss storage behavior, SSO/MFA, offsite current-journal replication, full-client recovery and actual alert/oncall delivery remain open. These controlled checks cannot satisfy the live [production gates](PRODUCTION-REVIEW.md).

Mutation receipts represent their original execution time. Current workflow proof validity and monitor freshness must be read again. The legacy separate plaintext care demo is not the encrypted/authenticated candidate monitor service.

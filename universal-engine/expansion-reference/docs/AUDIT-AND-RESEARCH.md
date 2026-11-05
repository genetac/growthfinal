# Audit, research and remaining boundaries

This is a self-review of the independent 0.4.0 candidate. It does not replace independent security/domain review or audit the other agent’s current work.

## Findings addressed in this candidate

| Finding | Change and evidence |
|---|---|
| Source records were generic CRUD only | All 22 capabilities now have distinct executable workflows, required fields, states, proof kinds, independent review and tested outcomes |
| Application scope was caller-supplied | Encrypted authenticated runtime derives actor/tenant/site from a scoped token and checks operation, action, module, record and collection rights inside the mutation transaction |
| Partial approval could bypass missing facts | Quality checkpoints, order/supplier quantities, source authority, signed parties, risk appetite, quote/source age and RTO/RPO are enforced; unsupported amendments stay outside the finite scope |
| Inline proof could self-verify or change after execution | Independent evidence verifier, hash/context checks, expiry/revocation, restricted independently reviewed replacement and immutable executed-contract proof |
| Private data and receipts were plaintext | Context-bound AES-GCM storage, private token grants, stable keyed command fingerprint, explicit conversion/rotation and key checks |
| Schema guard could not upgrade | Atomic checked version-1 to version-2 migration with unchanged source records, checksum ledger and unknown-schema rejection |
| Care freshness depended only on a manual call | Durable internal schedule/worker, stale/unknown/paused states, post-request pass sequence, independent closure and recurrence reopening |
| Soft archive could be mistaken for erasure | Registered subject export, holds, exact reviewed erasure set, owned child deletion, command/batch result redaction and identity tombstones |
| Snapshot restore could resurrect erased records or credentials | Authenticated encrypted snapshots, required signed current erasure journal, minimum sequence, restore integrity checks and revocation of all restored credentials |
| Imports could partly apply or duplicate records | Bounded quoted CSV, exact field/type checks, create-only transaction, duplicate identity rejection and whole-batch rollback/replay tests |
| Host workflow `action` could collide with kernel command `action` | Adapter uses `workflowAction` for the inner transition and has a real operation regression case |
| Local success could be relabeled as production certification | Machine-readable finite-scope gates reject controlled, stale, mismatched and unimplemented-mode claims and never activate anything |

A two-worker race checks optimistic workflow revisions. A separate worker is deliberately terminated before commit and the reopened database retains only committed state. HTTP tests use a real private listener and exercise authorization, stream limits, media/origin rejection, safe logs and rate limiting. These are controlled local checks, not independent penetration tests or availability claims.

## Further findings addressed

- Early source/configuration corrections now preserve source/workflow history and require a different approver. Business actions, stale inputs or old same-millisecond approval proof block replacement.
- Partial invoices and credit notes use one shared financial projection for workflow decisions, previews and care. A prior mismatch between workflow spend and the static-source preview is fixed.
- Explicit order return authorization/partial receipts, delivery rework, continuity retests and independently reviewed false-positive disposition preserve prior history. New control cycles retain earlier proofs separately.
- Recovery/control proof uses source event sequence as well as observation time, so pre-existing same-millisecond evidence cannot satisfy a later recovery request.
- Durable erasure intents survive an interrupted application transaction. Recovery removes the data and reconstructs the original receipt before service resumes. Registered ledger identity, chain, watermark, missing-file, symlink/alias and stale-prefix checks fail closed.
- Source dimension changes cannot reinterpret a persisted care threshold. Affected checks become unknown and require new reviewed definitions. Record-scoped care views enforce collection boundaries.
- The host adapter snapshots actor and nested payload before awaiting its private credential resolver.

These are controlled local results. The ledger and application database still require an independently qualified offsite recovery process and honest local storage durability.

## Primary sources consulted

Reviewed on **4 November 2026**. These inform implementation choices; they do not certify this code.

- [Node 24.22.1 crypto](https://nodejs.org/download/release/v24.22.1/docs/api/crypto.html): authenticated AES-GCM primitives, random secret generation and timing-safe comparison. This candidate uses random 256-bit bearer secrets rather than a password-authentication service.
- [OWASP access control](https://devguide.owasp.org/en/04-design/02-web-app-checklist/07-access-controls/): server-side default-deny enforcement and checking each operation.
- [OWASP authorization patterns](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Patterns_Cheat_Sheet.html): explicit resource, tenant and service authorization boundaries.
- [OWASP logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html): keep credentials and sensitive payloads out of logs and define retention/access policy.
- [SQLite VACUUM](https://www.sqlite.org/lang_vacuum.html): consistent database snapshots, completion/durability considerations and limitations of an interrupted output. The candidate encrypts and validates the completed snapshot before publishing it.
- [SQLite atomic commit](https://sqlite.org/atomiccommit.html) and [WAL](https://sqlite.org/wal.html): individual-file commits and local-host locking. WAL transactions do not create atomic commits across independent databases; the erasure protocol therefore records durable intent first and replays it after interruption. Filesystem/storage flush behavior and real power-loss recovery still require qualification.
- [SQLite backup API](https://www.sqlite.org/backup.html) and [transactions](https://www.sqlite.org/lang_transaction.html): isolation, single-file consistency and write coordination. This does not establish cross-database/client consistency.
- [Growthfinal reference](https://github.com/genetac/growthfinal/tree/51de89019245b27addf8a016a237dc6b162d8978): actual ModuleApi/handler shape and generator import constraints, read without repository writes.

Provider descriptors remain choices for later review. This task did not access provider accounts, install their services, validate their prices/terms or infer that selecting all 36 would be useful. CSV is an offline parser/importer rather than a provider connection.

## Open material findings

The full list is in [status](IMPLEMENTATION-STATUS.md), [scope matrix](MODULE-MATRIX.md) and [production review](PRODUCTION-REVIEW.md). Key gaps are actual host integration/build/UI/SSO; specialist rules and complete business exceptions; upstream proof authenticity; offsite current-erasure-journal replication; complete client recovery; real notification/oncall delivery; operational load and platform qualification; and remote provider implementations.

The database administrator and filesystem/key custodian remain privileged. The local event ledger is not an externally anchored, tamper-proof audit system. Metadata remains visible and requires a retention/privacy policy. A valid human attestation or signature receipt is not proof that a remote action occurred or is legally sufficient. Those facts require the actual authority/provider and qualified reviewer.

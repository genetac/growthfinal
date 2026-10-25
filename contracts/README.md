# Canonical contract freeze — v1.0.0

This directory freezes the record vocabulary shared by the extension today and the web platform later. It is a compatibility boundary, not a claim that browser storage is authoritative.

## Contract rules

- Additive fields are allowed only when they remain backwards compatible.
- Renaming/removing a field requires a new contract version, migration fixture, and an explicit importer mapping.
- IDs are UUID v4 except deterministic `EvidenceBundle` identities, which contain the lead, source revision, and SHA-256 fingerprint.
- Every Final AI Review must reference one locked evidence bundle. The bundle’s payload is copied into the job record and cannot be replaced by a later scan.
- Secrets, API keys, tokens, and raw connector credentials are never valid contract payloads.

## Canonical records

There are 24 canonical record types, grouped by category. The runtime source
of truth is `CANONICAL_RECORD_TYPES` in `canonical-contracts.js`; the
exchange schema is `canonical-schema.json`; the TypeScript surface is
`canonical-types.d.ts`. The `tests/contracts-doc-sync.test.js` test asserts
all three stay in sync with this list.

### Core (13)

`Lead`, `EvidenceItem`, `EvidenceBundle`, `ApprovedFact`, `Artifact`,
`AIGenerationRequest`, `AIGenerationResult`, `IntakeEvent`, `OutboxMessage`,
`DeliveryAttempt`, `ProviderQuery`, `RecoveryCheckpoint`, `AuditEvent`.

### Research Dataset (10)

`ResearchRun`, `SERPSnapshot`, `KeywordMetric`, `SearchConsoleMetric`,
`CompetitorCandidate`, `ApprovedCompetitor`, `CompetitorProfile`,
`BacklinkSnapshot`, `KeywordCluster`, `PageTarget`.

### Provider Connection (1)

`ProviderConnection`.

Total: 13 + 10 + 1 = **24 canonical record types**.

`canonical-schema.json` is the exchange schema. `canonical-contracts.js`
provides runtime creation, deterministic serialization, SHA-256 evidence
locking, and lightweight validation for the unpacked extension.
`canonical-types.d.ts` is the future TypeScript sharing surface.

## Change procedure

1. Update schema, runtime contract, and TypeScript declaration together.
2. Add a fixture proving the new shape imports and validates.
3. Preserve old import mapping or provide a deterministic migration.
4. Record a migration/rollback note before deployment.

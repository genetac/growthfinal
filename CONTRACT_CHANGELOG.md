# Current contract changes

Application baseline: **rc40.7**. Current runtime invariants remain in [SCOUT_SYSTEM_CONTRACT.md](SCOUT_SYSTEM_CONTRACT.md), [canonical state](docs/current/CANONICAL-STATE.md) and the [event contracts](contracts/README.md).

## 25 October 2026 — source-tree cleanup

Superseded build reports and planning notes were removed from the active checkout. Duplicate test entry aliases were retired while their canonical implementations remain in the recursive test battery. No application runtime, persistent schema, migration, client package or provider authority is changed by this cleanup.

Earlier amendments are recoverable from Git history before this cleanup, including commit `89b4e320f6074c55f8762f4aa99d2897df34c29b`. The new integration blueprint is a proposal; its fields are not implemented schema changes.

For future persistent-field or lifecycle changes, record the affected invariant, schema/migration, compatibility behavior, authorization and verification here. Detailed operational verification belongs in [VALIDATION.md](docs/current/VALIDATION.md), rather than another historical build-report file.

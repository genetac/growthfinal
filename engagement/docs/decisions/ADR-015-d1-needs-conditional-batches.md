# ADR 015: D1 needs conditional batches

Status: proposed · Date: 2026-10-28

## Context
D1 offers atomic batches but no interactive transactions.

## Decision
A D1 adapter sends one batch in which the account update is a compare-and-set and every insert is `INSERT ... SELECT ... WHERE` the account now has the new revision; on zero changes it reloads and retries.

## Consequences
Implement only when Growth OS itself needs a ledger. Must pass the same adapter tests.

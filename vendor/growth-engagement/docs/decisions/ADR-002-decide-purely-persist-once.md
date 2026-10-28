# ADR 002: Decide purely, persist once

Status: accepted · Date: 2026-10-28

## Context
Ledger changes must be atomic and replay-safe on very different databases.

## Decision
`decideCommand()` takes a loaded view and a command and returns rows to write. Adapters: load account, open lots, open holds and any prior entry for the key; decide; update the account only if its revision is unchanged; append entries; upsert lots and holds; write outbox events; commit.

## Consequences
A stale view can never write. Tests can run the whole engine in memory.

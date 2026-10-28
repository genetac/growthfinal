# ADR 011: Events

Status: accepted · Date: 2026-10-28

## Context
Other modules need to react to value changes without reading engine tables.

## Decision
Events named `engagement.<thing>.<change>.v1`, written to an outbox in the same transaction. The event id is the account id plus the ledger key, so the same change always has the same id. Payloads carry ids and numbers only.

## Consequences
Consumers dedupe by id. Breaking changes need a new major version.

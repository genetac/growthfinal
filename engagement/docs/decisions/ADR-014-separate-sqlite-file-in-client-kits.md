# ADR 014: Separate SQLite file in client kits

Status: accepted · Date: 2026-10-28

## Context
The kit's Prisma tooling manages `db/custom.db` and can flag or drop tables it does not know.

## Decision
Engine tables live in `db/engagement.db`. An order is written first; its award follows under a key derived from the order id. A reconcile job replays recent paid orders so a crash between the two writes is repaired.

## Consequences
Backups must include both files. Cross-file joins happen in application code.

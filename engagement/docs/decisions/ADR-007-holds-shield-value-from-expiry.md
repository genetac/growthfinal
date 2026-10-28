# ADR 007: Holds shield value from expiry

Status: accepted · Date: 2026-10-28

## Context
Expiry running while a redemption is pending could remove value the member was promised.

## Decision
During expiry, value covered by holds that have not passed their own deadline is allocated to lots in draw order and is not expired. Lapsed holds protect nothing.

## Consequences
No lot locking needed. A hold that lapses lets the shielded value expire on the next run.

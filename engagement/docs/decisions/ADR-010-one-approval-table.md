# ADR 010: One approval table for every two-person rule

Status: accepted · Date: 2026-10-28

## Context
Manual adjustments, tier overrides, balance transfers, expensive redemptions and bulk imports all need a second person.

## Decision
`eng_approvals` with a database check that an approved request was decided by someone other than the requester; the engine applies an adjustment only under the key `adjust:<approval id>`.

## Consequences
One queue in admin; one rule to audit.

# ADR 006: Shortfall policy

Status: accepted (default: block) · Date: 2026-10-28

## Context
A refund can arrive after the member has spent the value it earned.

## Decision
`block`: take back what remains in that award's lot and return the rest as `unrecovered` for a person to decide. `carry_debt`: record the gap as debt that later earning repays first.

## Consequences
Balances never go negative silently. Admin needs a 'needs a decision' list for unrecovered amounts.

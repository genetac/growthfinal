# ADR 008: Lots and the second balance identity

Status: accepted · Date: 2026-10-28

## Context
Expiry and refunds need to know which value is which.

## Decision
Every earn, opening, positive adjustment and spend-reversal creates a lot. Spending and expiry draw earliest-expiry first. Balance must equal the sum of lot remainders minus debt.

## Consequences
Every unit of value is traceable; `checkAccount()` verifies both identities.

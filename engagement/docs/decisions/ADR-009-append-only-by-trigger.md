# ADR 009: Append-only by trigger

Status: accepted · Date: 2026-10-28

## Context
Grants alone are easy to forget in a new deployment.

## Decision
Both schemas install triggers that reject UPDATE and DELETE on `eng_entries`; the PostgreSQL runtime role is also granted only SELECT and INSERT there.

## Consequences
Corrections are always new entries. Proven in tests, including against the table owner.

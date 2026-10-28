# ADR 013: Golden vectors for ports

Status: accepted · Date: 2026-10-28

## Context
The PHP kit needs the same behaviour without hand-porting every test.

## Decision
`vectors/ledger-v1.json` lists commands and exact outcomes. `npm test` checks the engine still matches; a port must replay the file and match.

## Consequences
Behaviour changes are deliberate: regenerate the file and review the diff.

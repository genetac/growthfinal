# ADR 012: Blueprints are validated data

Status: accepted · Date: 2026-10-28

## Context
Each business type needs sensible defaults, and owners must be able to change them safely.

## Decision
`ProgramConfig` is validated by `validateProgram()` (bounded rule count, conditions, amounts, keys). `blueprintFor(type)` produces configs for 12 business types from Growth OS's own preset values. Regulated sectors start as drafts.

## Consequences
No code in configuration. Business-type detection in the Module map picks the blueprint; a person confirms it.

# ADR 005: Award keys ignore the rule version

Status: accepted · Date: 2026-10-28

## Context
If the key includes the rule version, editing a rule and then replaying an old activity awards it again.

## Decision
Earn keys are `earn:<source>:<activity id>:<rule id>`.

## Consequences
Editing a rule changes future awards only. To award an activity again on purpose, use an approved adjustment.

# ADR 003: Programs and accounts, not layers

Status: accepted · Date: 2026-10-28

## Context
A three-level chain (layer, layer membership, program membership) was considered for grouping relationships.

## Decision
A program owns its rules and unit; each subject (contact or organization) has at most one account per program. Relationship kinds such as B2B account or partner belong to the CRM side.

## Consequences
Fewer tables and joins; migration from the kit's single loyalty profile is direct. If one membership ever spans programs, a grouping column can be added without moving data.

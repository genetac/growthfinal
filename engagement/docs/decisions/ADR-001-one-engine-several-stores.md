# ADR 001: One engine, several stores

Status: accepted · Date: 2026-10-28

## Context
Growth OS runs on Cloudflare Workers with D1. Client kits run Next.js with SQLite (Node 24) or PHP. A hosted multi-business product may later need PostgreSQL.

## Decision
The engine is plain TypeScript with no storage code. Adapters for node:sqlite (kits) and PostgreSQL (hosted) live beside it; a D1 adapter follows when Growth OS needs one.

## Consequences
No second application stack. Logic is tested once and behaves the same everywhere. Each adapter must implement the same three steps (ADR 002).

# Growth engagement engine

Customer value programs for Growth OS: points, stamp cards, rewards, refunds, expiry, approvals, customer contacts, consent and retention. Each business switches behaviour on through validated configuration, not code. Tier ladders and referral policies can be configured and validated, but no client kit uses them yet. This folder is part of growthfinal; the Node and PHP client kits get their copy from here when `scripts/upgrade-client-kits.py` builds them.

## How it is built

- `packages/engagement-core`: the decision engine. Plain TypeScript, no dependencies, no storage code. Every change to a member's value is a pure decision: given the account as it is now and a command, it returns the rows to write.
- `adapters/sqlite`: storage for client kits (one deployment per business), using Node 24's built-in `node:sqlite`. It also contains the migration from the kit's current loyalty tables.
- `adapters/postgres`: storage for a possible hosted product with many businesses in one database. Row-level security is enabled and forced, and the runtime role can't bypass it. Tested with PGlite only; not deployed.
- `packages/contracts`: JSON Schemas for the events the engine emits and the activities it accepts.
- `vectors/ledger-v1.json`, `vectors/policy-v1.json`: golden vectors. The PHP port in `client-runtime-adapters/overlays/php/almachaab-app/src/Engagement` reproduces them exactly.

![System map](diagrams/system-map.svg)

## Guarantees, each covered by tests

- The same activity never awards twice. Reusing a key for a different amount is refused.
- Two redemptions can't together spend more than the member has.
- A refund takes back only what the award left. Any gap is reported (`block`) or carried as debt (`carry_debt`); it never becomes a silent negative balance.
- Expiry never removes value promised to a pending redemption, and running it twice changes nothing.
- History is append-only, enforced by database triggers as well as by code.
- Nobody approves their own adjustment in team mode; in solo mode (one owner) a large adjustment waits 24 hours and is listed in a weekly digest.
- Points have no cash value and cannot be transferred; alcohol and tobacco never earn and are never rewards.
- One business can't read or write another's data (PostgreSQL adapter).
- Every account can be recomputed from its history (`checkAccount`).

![Value lifecycle](diagrams/value-lifecycle.svg)

## Commands

```bash
npm install            # dev dependency only: PGlite for the PostgreSQL tests
npm test               # engine, adapters, contracts, golden vectors
```

Requires Node 24 or later.

## Status

Used by the adapter 4 Node and PHP client kits. Not deployed to a client. Current state, decisions and limits: `docs/current/ENGAGEMENT-ENGINE.md` in growthfinal.

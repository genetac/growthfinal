# Growth engagement engine

> Draft wording — to be rewritten by a person before publication (see HUMAN-REWRITE.md).

Customer value programs for Growth OS: points, stamp cards, credits, rewards, refunds, expiry, two-person approvals, tiers and referrals. It works for any business type, because each business switches behaviour on through validated configuration, not code.

## How it is built

- `packages/engagement-core`: the decision engine. Plain TypeScript, no dependencies, no storage code. Every change to a member's value is a pure decision: given the account as it is now and a command, it returns the rows to write.
- `adapters/sqlite`: storage for client kits (one deployment per business), using Node 24's built-in `node:sqlite`. It also contains the migration from the kit's current loyalty tables.
- `adapters/postgres`: storage for a hosted product with many businesses in one database. Row-level security is enabled and forced, and the runtime role can't bypass it.
- `packages/contracts`: JSON Schemas for the events the engine emits and the activities it accepts.
- `vectors/ledger-v1.json`: golden vectors. Any port, such as the PHP kit, must reproduce these outcomes exactly.

![System map](diagrams/system-map.svg)

## Guarantees, each covered by tests

- The same activity never awards twice. Reusing a key for a different amount is refused.
- Two redemptions can't together spend more than the member has.
- A refund takes back only what the award left. Any gap is reported (`block`) or carried as debt (`carry_debt`); it never becomes a silent negative balance.
- Expiry never removes value promised to a pending redemption, and running it twice changes nothing.
- History is append-only, enforced by database triggers as well as by code.
- Nobody approves their own adjustment.
- One business can't read or write another's data (PostgreSQL adapter).
- Every account can be recomputed from its history (`checkAccount`).

![Value lifecycle](diagrams/value-lifecycle.svg)

## Commands

```bash
npm install            # dev dependency only: PGlite for the PostgreSQL tests
npm test               # engine, adapters, contracts, golden vectors
npm run check:provenance   # word-for-word overlap check against the internal research folder
```

Requires Node 24 or later.

## Status

This is a first slice. The engine and both adapters are tested, but nothing is wired into a live client kit yet. See `docs/integration-growth-os.md` for the steps.

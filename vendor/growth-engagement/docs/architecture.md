# Architecture

> Draft wording — to be rewritten by a person before publication.

## The one idea

Value is never stored as an editable number. It's a history of entries, and the balance is what that history adds up to. The account row only caches the totals, so they can be read quickly.

## Moving parts

| Part | File | Job |
|---|---|---|
| Units | `src/units.ts` | Whole-number checks; exact rate maths with BigInt (no floating point for value) |
| Ledger | `src/ledger.ts` | earn, opening, hold, capture, release, lapse, undo, expire, adjust, status |
| Commands | `src/commands.ts` | One entry point. It tells the adapter what to look up, then decides |
| Invariants | `src/invariants.ts` | Recomputes an account from its history and lists every broken rule |
| Rules | `src/rules.ts` | Closed condition language: equal, not equal, one of, at least, at most, has tag. Two award types: fixed or rate |
| Rewards | `src/rewards.ts` | Server-side price, stock, per-member limit, availability window, redemption states, voucher codes |
| Approvals | `src/approvals.ts` | Two-person rule with lapse |
| Tiers | `src/tiers.ts` | Ladder validation; deterministic evaluation; downgrade now or at period end |
| Referrals | `src/referrals.ts` | Codes, fraud signals, qualifying activity, one payout key per side |
| Merge | `src/merge.ts` | What happens to programs when two customer records are one person |
| Program | `src/program.ts` | Configuration schema and validation; blueprints for 12 business types |
| Events | `src/events.ts` | Outbox events with deterministic ids |
| Memory store | `src/memory.ts` | Reference store for tests and the preview |

## How a change is made

1. The adapter starts a transaction: `BEGIN IMMEDIATE` on SQLite, or `BEGIN` plus `FOR UPDATE` on the account row in PostgreSQL.
2. It loads the account, its open lots and open holds, and whatever `lookupsFor(command)` asks for: the entry already stored under this key, the entry being undone and its lots.
3. `decideCommand()` returns `applied`, `replayed` or `refused`, along with the rows.
4. On `applied`, the adapter updates the account only if its revision is unchanged. It then appends the entries, upserts lots and holds, writes outbox events and commits.

## Value accounting

- **Lots.** Every addition creates a lot. Spending and expiry draw from lots with the soonest expiry first.
- **Holds.** A hold sets value aside for a redemption. Spendable value = balance − held. Capturing a hold writes the spend.
- **Debt.** Only under `carry_debt`. Later earning repays it first.
- **Identities.** Balance = Σ entry deltas, and balance = Σ lot remaining − debt.

## Configuration

A program is a `ProgramConfig`: unit, expiry, shortfall, hold minutes, enrolment consent, earning rules, optional tier ladder, rewards and referral policy. `validateProgram()` bounds everything: at most 20 rules, 8 conditions per rule, 50 rewards, expiry of 1–1825 days and hold time of 5 minutes to 7 days. `blueprintFor(type)` fills in defaults for a business type, and a person confirms them before they are applied.

# How Growth OS and the client kits use the engine

## Node client kit

1. **Copied at build time.** `scripts/upgrade-client-kits.py` copies `packages/engagement-core/src` and the SQLite adapter into `src/lib/engagement/` of the Node kit. The kit manifest records the engine version and a digest of the copied files. Edit `engagement/`, never the copy.
2. **Own database file.** The engine opens `db/engagement.db` (WAL, 5-second busy timeout). Prisma keeps `db/custom.db`. Back up both; never package either.
3. **Same functions as before.** `awardForOrder`, `redeemReward`, `markRedemptionUsed` and the member view keep their signatures; inside they build an `Activity` (with `eligibleAmountMinor`) and call the store.
4. **Reconcile** every 15 minutes: links new users and orders to contacts, re-awards paid orders of the last 30 days (no-ops if already done), reverses cancelled orders, lapses unused vouchers, applies tier downgrades whose period ended, lapses referrals nobody completed and re-checks every account.
5. **First boot** builds contacts from users and orders, then `migrateLegacyLoyalty()` carries the old tables over once; mismatches are listed for the owner.
6. **Approvals** for adjustments and merges go through the review page (`/engagement-review.html`).

## PHP client kit

The PHP 8.1 port lives in the PHP overlay (`almachaab-app/src/Engagement`). It uses the same `schema.sql`, keeps its tables in the kit's own SQLite file and replays both golden-vector files in CI.

## Growth OS

- The Module map shows the engine's units inside the loyalty and customer modules (`lib/engagement-units.ts`).
- The business type (entered by hand or detected by the scan and confirmed by a person) selects `blueprintFor(type)`. The owner edits the draft, approves it, and exports a signed file for the kit (`lib/engagement-blueprints.ts`, migration `0077`).
- If Growth OS itself needs a ledger, a D1 adapter must use one conditional batch per command (ADR 015).

## Hosted product

Not built. Before a multi-business deployment of the PostgreSQL adapter: a concurrency test on a real server, the A/B tenant matrix on every endpoint, and a backup and restore drill.

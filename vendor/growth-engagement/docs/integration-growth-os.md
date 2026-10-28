# Bringing the engine into Growth OS

> Draft wording — to be rewritten by a person before publication.

## Node client kit (next kit adapter)

1. **Copy, don't fork.** The kit builder copies `packages/engagement-core/src` and `adapters/sqlite` into the Node overlay at `src/lib/engagement/`. It pins them to a commit of this repository and lists the files in the kit's checksum manifest.
2. **Own database file.** The engine opens `db/engagement.db` with WAL mode and a 5-second busy timeout. Prisma keeps `db/custom.db`. Back up and restore both files, and never package either in a kit zip.
3. **Keep the existing functions.** `awardForActivity`, `awardForOrder` and `awardForRecordedActivity` keep their signatures, so routes and screens don't change. Inside, they build an `Activity` from the server-side record and call `record()`.
4. **Reconcile.** A scheduled route replays paid orders and recorded activities from the last 30 days. Ones that were already awarded are no-ops, which repairs any crash between the order write and the award write.
5. **Refunds.** When an order is cancelled or refunded, the kit undoes that order's earn entries. Anything `unrecovered` appears in admin under "needs a decision".
6. **Redemption.** The member asks for a reward. The kit checks it (`checkRedeem`), places a hold, issues a voucher code and captures the hold. An abandoned request lapses on its own.
7. **First boot.** `migrateLegacyLoyalty()` runs once and is safe to repeat. Show its report to the owner. Keep the old tables read-only for one release.
8. **Approvals.** A manual adjustment becomes an approval request, and a second staff member approves it.

## PHP kit

Port `engagement-core` to PHP 8.2. CI replays `vectors/ledger-v1.json`, and the outcomes, balances and keys must match exactly. Only then can loyalty on PHP stop being restaurant-only.

## Growth OS (agency workspace)

- The Module map shows the engine's units inside the loyalty and customer modules. Prices per business type stay where they are.
- The business type detected at intake, once a person confirms it, selects `blueprintFor(type)`. The owner can edit the result before it is applied, and applying is audited.
- If Growth OS itself ever needs a ledger, a D1 adapter uses one conditional batch per command (ADR 015).

## Hosted product

The PostgreSQL adapter is ready for a multi-business deployment. Before going live:
- run a concurrency test with several connections on a real server;
- run the A/B tenant matrix on every endpoint;
- run a backup and restore drill.

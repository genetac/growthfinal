# Customer value engine (loyalty, CRM, retention)

Status date: 28 October 2026. Plan: [H1–H9 decisions and phases](integration-plan-v2/Growth-OS-Unified-Integration-Master-Plan.md) and the attached CRM + loyalty rework plan. Engine version **0.2.0**, vendored at `vendor/growth-engagement/` (see [its README](../../vendor/growth-engagement/README.md), [architecture](../../vendor/growth-engagement/docs/architecture.md), [Growth OS integration](../../vendor/growth-engagement/docs/integration-growth-os.md)). Engine decisions: [ADR-001](../../vendor/growth-engagement/docs/decisions/ADR-001-one-engine-several-stores.md), [002](../../vendor/growth-engagement/docs/decisions/ADR-002-decide-purely-persist-once.md), [003](../../vendor/growth-engagement/docs/decisions/ADR-003-programs-and-accounts-not-layers.md), [004](../../vendor/growth-engagement/docs/decisions/ADR-004-one-unit-per-program.md), [005](../../vendor/growth-engagement/docs/decisions/ADR-005-award-keys-ignore-the-rule-version.md), [006](../../vendor/growth-engagement/docs/decisions/ADR-006-shortfall-policy.md), [007](../../vendor/growth-engagement/docs/decisions/ADR-007-holds-shield-value-from-expiry.md), [008](../../vendor/growth-engagement/docs/decisions/ADR-008-lots-and-the-second-balance-identity.md), [009](../../vendor/growth-engagement/docs/decisions/ADR-009-append-only-by-trigger.md), [010](../../vendor/growth-engagement/docs/decisions/ADR-010-one-approval-table.md), [011](../../vendor/growth-engagement/docs/decisions/ADR-011-events.md), [012](../../vendor/growth-engagement/docs/decisions/ADR-012-blueprints-are-validated-data.md), [013](../../vendor/growth-engagement/docs/decisions/ADR-013-golden-vectors-for-ports.md), [014](../../vendor/growth-engagement/docs/decisions/ADR-014-separate-sqlite-file-in-client-kits.md), [015](../../vendor/growth-engagement/docs/decisions/ADR-015-d1-needs-conditional-batches.md).

The separate private repository `genetac/growth-engagement` (decision H1) **does not exist yet**: it cannot be created from the automation environment. Until it does, the engine lives in this repository, `scripts/verify-vendored.mjs` fails on any edit to the copy, and `vendor/growth-engagement.lock.json` records `sourceCommit: null`. Do not change files under `vendor/`.

## What is implemented (and tested)

| Area | Where | Verified by |
|---|---|---|
| Engine: ledger of entries/lots/holds, rules with `eligibleAmountMinor` and `lacks`, approvals (team/solo, spend-equivalent thresholds), no-cash-value program terms, liability report, retention (18/24 months), canonical contacts, merge plan, consent, segments, signed configuration | `vendor/growth-engagement/packages/engagement-core` | engine suites (`tests/helpers/vendor-engine.mjs`), pair `engagement-ledger` |
| SQLite store, contacts store, legacy-loyalty migration | `vendor/growth-engagement/adapters/sqlite` | engine suites, pairs `kit-contacts`, `kit-consent-retention` |
| Node kit: runtime, loyalty, CRM, retention, signed-config import, member and admin routes, crons, review page | `client-runtime-adapters/overlays/node`, `shared/engagement-review.html` | `tests/client-runtime/node-engagement.mts` (Prisma replaced by a stand-in), pairs above |
| Growth OS: unit registry, Module map panel, blueprint drafts, owner approval, signed export (migration `0077_engagement_blueprints`) | `lib/engagement-units.ts`, `lib/engagement-blueprints.ts`, `app/api/engagement-blueprint`, `app/admin/engagement-panel.tsx` | pair `engagement-blueprints` |
| PHP 8.1 port: engine classes, store on the kit's own SQLite file, contacts, legacy migration, runtime, loyalty, member/admin/cron endpoints | `client-runtime-adapters/overlays/php/almachaab-app/src/Engagement`, `Loyalty.php`, `Api/{EngagementApi,LoyaltyApi,CustomerApi}.php` | pair `engagement-php`: 143 golden-vector comparisons, a full flow on native PHP/PDO SQLite, a five-process race |
| Kits | `scripts/upgrade-client-kits.py` builds adapter **4** (`…-growth4.zip`) for Node and PHP; Node ships the pinned engine copy, PHP ships the schema and vectors | `npm run verify:client-kits` (needs Node 24) |

## Rules the code enforces

- Points and stamps have no cash value, cannot be transferred and are redeemed only at the issuing business (decision H3). A `liabilityReport` exists for the client's accountant.
- Alcohol and tobacco never earn and are never rewards (H6). The kit sends `eligibleAmountMinor`; items are judged by menu item, category, an allow-list and a keyword list (Lithuanian and English). An order whose items cannot be read earns nothing. Rewards whose name or description match the list are refused.
- A member opens an account only with recorded consent and an 18+ confirmation (the parent is the member in child-facing businesses). No luck-based rewards. Health programs need a recorded adviser confirmation before they can be active; sectors without a blueprint (`financial`, `gambling`, `weapons`) stay off.
- Adjustments and redemptions above the thresholds need a second person (team) or a 24-hour cool-off (solo). Merging two funded balances needs an approval bound to that exact pair; nobody approves their own request. Bulk imports always need the operator.
- Retention (H4): amounts stay, the link to the person is removed after 24 months without activity (reminder at 18 months to people who consented to push) or immediately on an erasure request. Orders and invoices follow their own accounting retention in the order module.
- The kit has no Growth OS credentials: it holds only a public key and verifies a signed program file offline.

## Decisions made while implementing

- **Signed configuration uses Ed25519, not HMAC.** The plan said HMAC. A kit that verifies an HMAC needs the signing secret, so a compromised kit could forge configurations for every client. With Ed25519 the kit holds only a public key. Growth OS derives a per-workspace signing seed with HKDF from `GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY`; the public key is shown to the operator for the kit setting (`ENGAGEMENT_CONFIG_PUBLIC_KEY` in Node, `engagement_config_public_key` in the PHP `config.php`). Node verifies with WebCrypto, PHP with libsodium; both are compared in the golden vectors.
- **Migration number is `0077`**, not `0078`: `0076_delivery_operations` was the latest on `main`.
- **One adapter version (4) for both runtimes**, replacing `growth3` as the file name of the current kits; `growth1` bases are unchanged and `growth2`/`growth3` archives remain as history. `docs/current/MODULE-AUDIT.json` was regenerated against the new archive; `MODULE-EXPLORER-VERIFICATION.json` and the install-check records are dated and still name their `growth3` run.
- **The PHP kit keeps its engine tables in the main kit database** (the Node kit uses `db/engagement.db`, [ADR-014](../../vendor/growth-engagement/docs/decisions/ADR-014-separate-sqlite-file-in-client-kits.md)) because PHP has no Prisma that could drop them. Writes use `BEGIN IMMEDIATE`; concurrent redemptions are decided one after the other.
- **Contacts, not logins, own accounts.** The canonical contact list was built together with the kit work so phone-only customers earn and nothing needs re-keying later. Unclear matches go to a review list; they are never guessed.
- **`restaurantOnly` was not lifted** for `loyalty` and `crm` in `lib/client-backbone.ts`. Both runtimes now pass their tests, but only the restaurant reference kit has an order flow that feeds the engine. A bookings or visits intake for other verticals does not exist in any kit, so lifting the flag would claim support that cannot be shown. Revisit when such an intake is built and has its own pair.

## Operating the kits

Node: `POST /api/cron/engagement-reconcile` every 15 minutes and `POST /api/cron/retention` monthly, with `x-cron-secret` (`CRON_SECRET`, at least 24 characters). PHP: `php almachaab-app/cron.php engagement-reconcile` and `php almachaab-app/cron.php retention`, or the same two HTTP routes with the `cron_token` secret. The reconcile job links new users and orders to contacts, re-awards paid orders of the last 30 days (already-awarded orders are no-ops), takes back what cancelled orders earned, returns the value of vouchers nobody used and re-checks every account's books. Anything needing a person (unrecovered refunds, ambiguous contacts, ledger violations, rejected configuration files, migration mismatches) appears in `/engagement-review.html`.

A per-client kit can carry its signed program file: `python3 scripts/upgrade-client-kits.py --embed-config FILE DIR`. The kit checks it with its own public key on first start; an older, edited or other-business file is refused and raised for the owner.

## Marketing e-mail (KIT-CRM-2) — specification, still blocked

`Loyalty::winBack` / `runWinBackCampaign` refuse e-mail in both runtimes and a boundary test keeps it that way. It may be enabled only when all of this exists and has its own passing pair:

1. A `marketing_email` consent record per contact (granted or withdrawn, with version and source), checked at send time, never from a list built earlier.
2. A one-click unsubscribe link in every message (signed, no login), and `List-Unsubscribe` headers; an unsubscribe appends a withdrawal record and takes effect on the next send.
3. A suppression list that survives erasure and merging (hashed address), and a rule that transactional order e-mails stay separate from marketing.
4. A sender identity and postal contact in every message, and a send log per recipient (the delivery outbox already records recipient-specific receipts).
5. Rate and volume limits, a dry-run that lists recipients without sending, and operator approval for the first send.
6. Tests: consent withdrawn between list-building and send is not mailed; an unsubscribe is honoured on the next run; a merged contact's withdrawal wins; an erased contact is never mailed.

## Not done, or not verified

- No real Prisma run: the Node kit contract test uses a SQLite-backed stand-in because Prisma engine downloads were blocked here.
- No browser check of the admin panel, the review page or the member page; no PHP run on real shared hosting, no Docker run, no live push or e-mail provider.
- CI was not run. The workflow has a PHP step (`.github/workflows/growth-os-validation.yml`) that has never executed.
- Nothing was deployed. D1 migration `0077` has been applied only to local test databases.
- Not started: tiers and referrals (phase F), the hosted product (H5 triggers are in `lib/engagement-units.ts`), the lawyer review (H7) and the product name (H8). The seeded demo reward "Nemokamas gėrimas" (free drink) is a food-and-drink reward: if the client sells alcohol as a drink, it needs a different wording before the loyalty page is shown to members.
- The four public documents (H9) are not written (tracking file: [HUMAN-REWRITE.md](../../vendor/growth-engagement/HUMAN-REWRITE.md)). [Fact sheets](ENGAGEMENT-FACT-SHEETS.md) exist for the owner to write them. The vendored README and architecture text are AI drafts, marked as such, and are not to be published.

# CRM and loyalty — implementation plan status

Living record of the unified CRM and loyalty implementation plan (supplied by the owner on 28 October 2026): decisions, the baseline it started from, and each phase's exit gate. The behaviour itself is described in [ENGAGEMENT-ENGINE.md](ENGAGEMENT-ENGINE.md); test results are in [VALIDATION.md](VALIDATION.md). Nothing here is a deployment or a live-provider result.

## Decision log

| # | Decision | Decided by | Date |
|---|---|---|---|
| D1 | Engine stays in `engagement/` inside growthfinal; no separate repository or lock file; no human rewrite requirement; no NestJS/PostgreSQL rewrite. | owner | 28 Oct 2026 |
| D2 | **Test policy:** stages still count from 1, but finished tests are **kept** and rerun; the most important tests deleted on 28 October are restored from Git history. Replaces the earlier "delete and never run again" rule. | owner (answer to the plan's decision 1) | 28 Oct 2026 |
| D3 | Referrals off by default for health (blocked until the client's adviser confirms in writing), nonprofit and restaurant (owner may switch on). Three tier benefits — points boost, tier-only rewards, one-time thank-you — are separate switches. | owner | 28 Oct 2026 |
| D4 | Newsletters are never labelled `ready` until a real test send with the client's own provider has succeeded; until then `owner_setup`. | owner | 28 Oct 2026 |
| D5 | Refund after points were spent: default `block` (take back what is left, show the rest to the owner); `carry_debt` stays available per program. | owner | 28 Oct 2026 |
| D6 | PHP member page: **option B** — rebuild the PHP kit's compiled pages from the shared Node source. Feasibility checked in Phase 0 (below). | owner (master plan) | 28 Oct 2026 |
| D7 | Imported tier and referral settings stay off in a kit until the owner switches them on. | owner (master plan) | 28 Oct 2026 |
| D8 | Automatic third-party booking/check-in integrations stay client-specific provider work; the hosted multi-business product is out of scope. | owner (master plan) | 28 Oct 2026 |

## Phase 0 — baseline (branch `claude/engagement-engine-v2`, commit `39a5ec4`, 28 Oct 2026)

| Feature | Current implementation | Evidence | Kit | Status | Gap | Next action |
|---|---|---|---|---|---|---|
| Ledger: earn, spend, holds, expiry, undo, approvals | `engagement/packages/engagement-core`, `adapters/sqlite/store.ts`; PHP port `Engagement/*` | 119 engine tests; PHP replays 314 vector comparisons (PHP 8.3) | both | Verified (engine, PHP 8.3) | PHP 8.1 not run | Phase 3 |
| Partial refunds | Engine `undo` takes an amount | engine tests | engine only | Implemented | Kits only reverse a whole order on cancel | Phase 3 |
| Contacts, consent, merge, retention, erasure | `adapters/sqlite/contacts.ts`, `ContactStore.php` | engine tests; kit contracts | both | Verified (Node against a Prisma stand-in) | Real Prisma never run | Phase 3 |
| Legacy loyalty migration | `adapters/sqlite/legacy-migration.ts`, `LegacyMigration.php` | kit contracts | both | Verified (stand-in) | No backup step or restore procedure documented | Phase 3 / 11 |
| Orders earn points and stamps (alcohol and tobacco excluded) | `lib/loyalty.ts`, `Loyalty.php` | kit contracts | both | Verified (stand-in / PHP 8.3) | No browser run | Phase 4 |
| Bookings, visits, jobs, memberships | none in any kit | — | — | Not built | No intake | Phase 5 |
| Tiers (status only) | `adapters/sqlite/tiers.ts`, `TierStore.php` | engine tests, kit contracts | both | Verified (stand-in / PHP 8.3) | No benefits, no override | Phase 6 |
| Referrals | `adapters/sqlite/referrals.ts`, `ReferralStore.php` | engine tests, kit contracts | both | Verified (stand-in / PHP 8.3) | No release or cancel; imported policies pay as soon as the program is active (conflicts with D7) | Phases 2 and 7 |
| Newsletters, mail services | `marketing-email.ts`, `mail-services.ts`, PHP equivalents | kit contracts with recorded transports | both | Implemented | No real provider (D4 gate) | Phase 9 |
| Member page | Node `AccountClient.tsx` shows tier, code, newsletter switch, friend's code; PHP prebuilt page (`public_html`, compiled) shows none of these | source read; never opened in a browser | both | Implemented (Node) / missing (PHP) | PHP rebuild (D6), browser checks | Phase 8 |
| Coverage per business type | `restrictionsFor`, `unitFit` in `lib/engagement-units.ts`; blueprints in `program.ts` | stage-2 pair `reward-wording` | Growth OS | Implemented | No per-feature coverage map; no provider-work list in kits | Phase 2 |
| Tests | Stage 1 (250 files) deleted on 28 Oct and recorded in `tests/archive/stage-1.json`; stage 2: 6 pairs, 36 tests | runner output | repo | Verified (current stage) | Auth/permission, release-identity and other regression suites gone (recoverable from commit `24c3cb5^`) | Phase 1 |
| CI | `.github/workflows/growth-os-validation.yml` | file read | repo | Unknown | Never seen running for this branch | Phase 1 / 12 |

### Feasibility of option B (D6)

- The Node kit contains the build that produced the PHP kit's pages: `scripts/build-static.mjs` (static export with `STATIC_EXPORT=1`, API routes removed, PHP serves `/api/*`). So the PHP member page can be rebuilt from the same `AccountClient.tsx`.
- The build runs `next build` and reads a database snapshot through Prisma. In this workspace the Prisma query engine is an empty placeholder file (its download host is not reachable), so neither the static build nor real-Prisma tests can run here as is. Phase 8 tries Prisma's npm-installable alternatives first; if that fails, the rebuild is prepared and documented to run on a machine or CI runner with Prisma, and the kit keeps the current pages until then.

### Contradictions found and how they are resolved

1. `AGENTS.md` and `tests/README.md` require deleting finished tests — replaced by D2 in Phase 1.
2. Imported referral policies (beauty, retail, fitness…) pay as soon as an imported program is active — conflicts with D7; fixed in Phase 2.
3. The earlier recommendation for the PHP member page (a standalone page) differs from the master plan — D6 (option B) applies.

## Next track: Growth Decision framework (supplied 28 October 2026)

The owner also supplied a plan for a durable decision trail in Growth OS (opportunity → evidence → score → approval → execution → measured outcome, with DataForSEO as the first provider). It is queued after the CRM and loyalty phases. Its principles already apply to this work: a new version never overwrites an old decision (re-exports reproduce the signed file; coverage files carry their map version), unknown stays unknown, and an approval covers one exact version. Before building it, the existing modules it overlaps (`lib/opportunity-compiler.ts`, `program-opportunity-state.ts`, `proposal-opportunities.ts`, `research-pipeline.ts`, `provider-orchestration.ts`, `search-evidence.ts`, `keyword-page-map.ts`, `canonical-evidence*.ts`, `search-console-evidence.ts`, the dossier projection) get the same baseline treatment as Phase 0 above, so existing functions are improved rather than duplicated.

## Phase gates

| Phase | Exit gate | State | Evidence |
|---|---|---|---|
| 0 Baseline | Branch and commit named, contradictions explained | Done | this file |
| 1 Tests | Stage close keeps tests; critical suites restored and running | Done (28 Oct) | 28 stage-1 files restored from `24c3cb5^` (authentication F-02/F-06, session, audit recovery, release identity, managed releases, D1 migrations, migration harness, client backbone, kit capabilities, blueprints, consent, engine ledger/PHP/contacts/consent pairs); `--regression` 127 tests, 125 pass, 2 historical skips; stage close keeps files and also runs the regression tests; CI Gates 3, 4 and 7 run them again. Remaining gaps: the other 222 stage-1 files stay deleted (recoverable); `tests/release-safety-gate-v9584.test.js`, named by the old Gate 3, does not exist in Git history; CI not yet seen running. |
| 2 Coverage map | Same capabilities and provider tasks in Growth OS, the program file and both kits | Done (28 Oct) | Engine `coverage.ts` v1 and PHP `Coverage.php` agree on 37 vector cases; `kit-capabilities.json` is the single source copied into kits; Growth OS panel shows the map per kit; program files carry `coverage` (version, shared provider tasks); kits show it on the review page, refuse to switch on what is not offered, and treat imported tiers/referrals as suggestions (D7); D4 newsletter verification recorded only from a real provider. Contracts: `php-coverage.php`, `node-engagement.mts`; pair `coverage-map`. Not verified: a real signed export → import round trip in a browser; Growth OS screen not opened in a browser. |
| 3 Ledger and identity | Duplicate events, concurrency, partial refunds, expiry and refund-after-redemption equal in both kits | Done (28 Oct), one gap | Partial/full refunds with a cumulative share rule (engine `refunds.ts`, PHP `Refunds.php`, 180 vector cases), `eng_refunds` append-only, explanations, PHP database copy before the first migration; duplicates, concurrency (five-way race), expiry and shortfall already covered by engine and kit contracts. **Real Prisma Client** run of the Node contract passes (Rust-free client + libSQL adapter, `scripts/prepare-real-prisma.mjs`). Gap: the kit's production Prisma query engine and PHP 8.1 were not run. |
| 4 Restaurant journey | Full journey in both kits | Partly (28 Oct) | Owner setup → join → paid order (alcohol excluded) → points and stamp once → member view → redeem → partial and full refund → tier and audit → permissions: covered end to end by `node-engagement.mts` (real Prisma Client and stand-in) and the PHP contracts. Browser part done on the PHP kit in Phase 8 (join, tier, referral, newsletter on phone and desktop); redeem and refunds are not walked in a browser. |
| 5 Manual activities | Non-restaurant pilot in both kits | Done (28 Oct) | Staff find the member, preview, record visits / completed bookings / jobs / membership payments / till sales; once per reference; not twice for a kit order; approval above the free limit by another person; correction by reversal; tiers and referrals follow. Fitness pilot and restaurant till sale pass on PHP (`php-manual.php`) and Node (stand-in and real Prisma Client); `manual_activity` declared for both kits, so the coverage map offers points to every type. Not verified in a browser. |
| 6 Tier benefits | Each benefit switches independently; overrides with approval | Done (28 Oct) | Boost, tier-only rewards and thank-you as separate owner switches gated by the coverage map; boost by the tier at the time and reversed with refunds; thank-you once per tier, reversed only when a refund loses the tier at once; tier-only rewards refused by the store; overrides with approval that never lower, pay no thank-you, end on their date. Engine and PHP agree on the new vector cases; `php-tier-benefits.php` and the Node contract (stand-in and real Prisma Client) pass. Not verified in a browser. |
| 7 Referral release | Same results in both kits incl. self-referral and release after qualification | Done (28 Oct) | Owner chooses releasable blocks; self-referral and double referral never; release by another person; duplicate requests return the first; an order made after the referral and before its deadline pays on release (even after the deadline passed); unpaid referrals cancelled with a reason; 0.6 tables rebuilt keeping rows. Engine/PHP vectors agree; `php-referral-release.php`, Node contract (stand-in and real Prisma Client). |
| 8 Member experience | Planned journey in each kit; browser checks | Done (28 Oct), with limits | Option B: the PHP kits now serve pages rebuilt from the Node source with the kit's own `build-static.mjs` (`scripts/build-php-member-pages.mjs`, Rust-free Prisma Client + libSQL at build time, kit sample database only). The export is tracked as `client-runtime-adapters/php-member-pages/` (archive + manifest with a source digest); the kit builder swaps it in, keeps `public_html/api/` and `.htaccess`, and refuses a stale or altered export. Every `/api/me/*` call in the pages has a PHP route. Browser check `tests/client-runtime/php-member-page-browser.mjs` (Chromium, phone and desktop, `php -S` as in `local-test`): register → join → own friend code and "no tier yet" → newsletter on and kept after reload → tier and boost after an order → a friend joins with the code (lower case) → invitation rewarded; no page errors or failed requests. Both PHP kits have identical `public_html`. PHP now declares `member_page_tiers/referrals/newsletter`. Not verified: the Node kit's member page in a browser (Node needs its production Prisma engine), Apache/LiteSpeed or the Docker image serving the pages, real Turnstile/social login, other browsers than Chromium. Pair `php-member-pages`. |
| 9 Mail | D4 gate enforced | Not started | |
| 10 Templates and onboarding | Two businesses of one category configured differently | Not started | |
| 11 Privacy and operations | Backup, restore, update and investigation documented and tried | Not started | |
| 12 Release and handover | Release checklist and handover package | Not started | |

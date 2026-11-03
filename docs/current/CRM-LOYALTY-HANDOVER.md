# CRM and loyalty: release check and handover

> **Current draft update, 2 November 2026:** the historical 29 October release assessment below predates the merged-contact privacy repair and standalone CRM work. The Node repair has new local regression evidence; the changed PHP code has not run in the current environment. Existing kits and installations do not automatically receive the repair. Broader erasure/retention across legacy links, free-text records, other databases, providers and backups, plus real host and runtime acceptance, remain open. Do not treat the historical "ready to offer" statement or older test totals as acceptance of the current draft; use [current validation](VALIDATION.md) and the [module backlog](MODULE-IMPLEMENTATION-BACKLOG.md).

Status date: 29 October 2026. Branch `claude/engagement-engine-v2`, draft pull request #3. Plan record: [CRM-LOYALTY-IMPLEMENTATION](CRM-LOYALTY-IMPLEMENTATION.md) (decisions D1–D8 and every phase gate). This document is the Phase 12 handover. It states what was verified and where; it does not claim CI, a deployment or a real provider.

## Release checklist

| Check | Status |
|---|---|
| Acceptance criteria of each phase met | Phases 0–11 recorded as done in the plan record; Phase 4's browser part done on the PHP kit only |
| Node and PHP tests pass | Yes, in this container (section 3); not in CI |
| Database and migration checks pass | Yes: schema module current, migrations keep rows, PHP copies the database first, restore drill passes |
| Browser journeys pass | PHP kit, phone and desktop; Node kit and Growth OS panel not opened |
| Security and permission checks pass | Owner/staff/member limits covered by contracts and the restored F-02 suites; no penetration test |
| Coverage map matches actual capability | Yes: capabilities are declared only after a passing test; matrix generated and checked |
| Program export and import contract verified | Yes: signed export from Growth OS validates; kits import it, re-exports keep their hash |
| Documentation describes actual behaviour | Updated with each phase; `check-docs` passes |
| Known limitations have an owner and status | Section 7 |
| Backup and recovery tested | On fixtures in both kits; not on a real host |
| Client owner has an activation checklist | Yes: "Before launch and day to day" on the review page, and the newsletter checklist |

**Ready to offer:** yes for a first, supervised client installation, priced to include the real-host checks in section 7. **Not ready:** an unsupervised rollout to several clients, until CI runs and one real installation has passed.

## 1. Branch and commits

Base: `39a5ec4` (Phase 0 baseline). The final commit is the one carrying this file; earlier phase commits:

| Commit | Phase |
|---|---|
| `24ffd33`, `330bf59` | 1 — tests are kept (D2), critical suites restored, stage 2 closed as regression tests |
| `0a6d255` | 2 — coverage map v1 in Growth OS and both kits; D4, D7 |
| `41be95c` | 3–4 — partial refunds, explanations, migration backup, real Prisma Client run |
| `4ad0cc2` | 5 — staff-recorded visits, bookings, jobs, memberships, till sales |
| `af990e6` | 6 — tier benefits as separate switches, staff tier overrides |
| `732b22a` | 7 — releasing and cancelling blocked referrals |
| `1b33faa` | 8 — PHP member page rebuilt from the Node source (D6, option B) |
| `cc82571` | 9 — newsletters need a real provider test (D4) |
| `15d58ec`, `a375ff7` | 10 — onboarding per business, LT/EN templates; owner checklist, health, simulator, estimate |
| `9211f03` | 11 — backup, restore check, integrity, access-request export, operations guide |

## 2. Changed components and migrations

- **Engine** `engagement/` 0.6 → **0.8.0**: coverage map, refunds, manual activities, tier benefits and overrides, referral release and cancel, simulator, privacy store. PHP port in `client-runtime-adapters/overlays/php/almachaab-app/src/Engagement`.
- **Schema** (SQLite, both kits; applied on start by `migrate()`): `eng_refunds`; `eng_activities.refunded_minor`; `eng_manual_activities`; `eng_tier_overrides`; `eng_rewards.min_tier`; `eng_referrals` rebuilt with release and cancel columns and the `cancelled` state, rows kept. The PHP kit copies its database before the first migration of old loyalty data. No Growth OS D1 migration was added in this work.
- **Node kit overlay**: engagement runtime, loyalty, mail services, marketing, launch, operations libraries; admin and member routes; `scripts/operations.mts`; package scripts `backup`, `restore:check`, `integrity`.
- **PHP kit overlay**: the same in `Engagement/`, `Loyalty.php`, `MarketingEmail.php`, `MailServices.php`, `Api/`, `cron.php` (`backup`, `restore-check`, `integrity`); ready-made pages from `client-runtime-adapters/php-member-pages/`.
- **Shared review page** `client-runtime-adapters/shared/engagement-review.html`.
- **Growth OS**: `lib/engagement-coverage.ts`, `lib/engagement-onboarding.ts`, `lib/engagement-blueprints.ts`, `app/admin/engagement-panel.tsx`.
- **Build and checks**: `scripts/upgrade-client-kits.py`, `scripts/verify-client-kits.py`, `scripts/build-php-member-pages.mjs`, `scripts/prepare-real-prisma.mjs`, `scripts/coverage-matrix.mjs`, test-stage scripts (D2).

## 3. Test commands and results (this container: Node 24.22.1, PHP 8.3.6)

| Command | Result |
|---|---|
| `cd engagement && npm test` | 145 tests pass; vectors match |
| `php client-runtime-adapters/overlays/php/local-test/vectors.php engagement/vectors` | 1,125 comparisons pass |
| `node tests/run-all-tests.cjs` (stage 3) | 63 tests pass |
| `npm run test:regression` | 163 tests: 161 pass, 2 historical skips |
| PHP contracts (run by the pairs): engagement, marketing, tiers-referrals, coverage, ledger, manual, tier-benefits, referral-release, mail-readiness, launch, operations | all PASS |
| `node --import tsx node-engagement.mts` in a Node kit (stand-in, and with `REAL_PRISMA_DIR`) | PASS both ways |
| `python3 scripts/verify-client-kits.py` | PASS for the three archives |
| `npx tsc --noEmit`, `node scripts/check-docs.mjs`, `node scripts/audit-readonly.mjs` | pass |
| `node scripts/coverage-matrix.mjs --check` | the table below is current |
| GitHub Actions | **not run**: every workflow run in the repository (main included) ends in `startup_failure` before any job starts |

## 4. Browser and real-provider verification

- **Done:** PHP kit served by `php -S`, headless Chromium, phone (Pixel 7) and desktop (1280×900), `tests/client-runtime/php-member-page-browser.mjs`. Member page: join, own friend code, tier and boost, newsletter switch kept after reload, a friend joining with the code in lower case, the invitation shown as rewarded. Owner's review page: launch checklist, six health items, simulator, ledger check. No page errors or failed requests.
- **Not done:** the Node kit's pages and the Growth OS engagement panel in a browser; browsers other than Chromium; Apache, LiteSpeed or the Docker image serving the pages.
- **Real provider:** none. No e-mail went through a real provider; no domain authentication was checked. Each client launch does this ([NEWSLETTER-LAUNCH](NEWSLETTER-LAUNCH.md)).

## 5. Capability matrix by business type and kit

Generated by `node scripts/coverage-matrix.mjs` from the coverage map and `client-runtime-adapters/kit-capabilities.json`, for each type's template program. Each cell is **Node/PHP**: **R** ready, **O** owner sets it up, **P** provider work first, **–** not offered. Health is off until the client's adviser confirms in writing. "General" has no template, so its rules are agreed and quoted per business. Automatic purchases are the kit's own online orders, which counts only for restaurants (the reference kit's order flow); other systems need a connection. Newsletters show **O** until a real test passes for that client (D4).

<!-- coverage-matrix:begin -->
| Feature | restaurant | beauty | fitness | retail | services | trades | health | accommodation | education | events | nonprofit | general |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Customers | R/R | R/R | R/R | R/R | R/R | R/R | R/R | R/R | R/R | R/R | R/R | R/R |
| Points | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | P/P |
| Stamps | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | P/P |
| Tiers | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | P/P |
| Tier boost | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | P/P |
| Tier rewards | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | P/P |
| Tier thank-you | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | P/P |
| Referrals | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | P/P |
| Newsletters | O/O | O/O | O/O | O/O | O/O | O/O | O/O | O/O | O/O | O/O | O/O | O/O |
| Member page | O/O | O/O | O/O | O/O | O/O | O/O | O/O | O/O | O/O | O/O | O/O | O/O |
| purchase (auto) | O/O | P/P | P/P | P/P | P/P | P/P | –/– | P/P | P/P | P/P | P/P | P/P |
| purchase (staff) | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | O/O |
| booking (auto) | P/P | P/P | P/P | P/P | P/P | P/P | –/– | P/P | P/P | P/P | P/P | P/P |
| booking (staff) | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | O/O |
| visit (auto) | P/P | P/P | P/P | P/P | P/P | P/P | –/– | P/P | P/P | P/P | P/P | P/P |
| visit (staff) | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | O/O |
| job (auto) | P/P | P/P | P/P | P/P | P/P | P/P | –/– | P/P | P/P | P/P | P/P | P/P |
| job (staff) | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | O/O |
| membership (auto) | P/P | P/P | P/P | P/P | P/P | P/P | –/– | P/P | P/P | P/P | P/P | P/P |
| membership (staff) | O/O | O/O | O/O | O/O | O/O | O/O | –/– | O/O | O/O | O/O | O/O | O/O |
<!-- coverage-matrix:end -->

Both kits now give the same answer in every cell. A client's own program file and onboarding choices add their own provider tasks (for example "Connect Treatwell").

## 6. Provider tasks that stay open

| Task | When it applies | Price |
|---|---|---|
| Connect the client's booking, visit, job, membership or sales system so activity arrives automatically | Any automatic intake other than the kit's own orders | custom quote |
| Count activity only N days after it happens | Onboarding choice "days later" | custom quote |
| Take back everything on any refund | Onboarding choice "everything" | custom quote |
| Agree and record program rules | Business type "general" | custom quote |
| Adviser's written confirmation before any program | Health | client's adviser |
| Newsletter launch: service, real test, SPF/DKIM/DMARC, unsubscribe check | Every client using newsletters | per setup |
| Automatic intake of later bounces and complaints | If the manual process is not enough | custom quote |

## 7. Known limitations and skipped checks

| Limitation | Owner | Status |
|---|---|---|
| GitHub Actions never starts in this repository (`startup_failure` on every run, all branches) | Repository owner | Decided (D9): no billing, so no CI; the local verification routine is the release gate |
| No real host tried (shared PHP hosting, Node host, Docker image) | Provider | Open: first client installation |
| PHP 8.1 floor not executed (tested on 8.3) | Provider | Open: run the contracts on 8.1 before promising 8.1 |
| Node production Prisma query engine not executed (stand-in and Rust-free client only) | Provider | Open: run `node-engagement.mts` on a machine where the engine downloads |
| Node kit pages and the Growth OS panel not opened in a browser | Provider | Open |
| No real mail provider, domain authentication or inbox placement | Provider, per client | Open per launch |
| Review page language | Product decision | Done (D10): English by default, Lithuanian switch; coverage-map and provider-task texts still English |
| 222 older stage-1 test files remain deleted (recoverable from `24c3cb5^`) | Repository owner | Decided (D12): stay archived |
| No penetration test of a deployed installation | Provider | Open before a client with sensitive data |
| Legal review of terms, retention and incentives | Client and adviser | Not started |

## 8. Setup, upgrade, backup and recovery

- Client setup: kit README (`README-GROWTH-OS.md` inside each kit), program file import, owner's "Before launch and day to day" checklist on `/engagement-review.html`.
- Newsletters: [NEWSLETTER-LAUNCH](NEWSLETTER-LAUNCH.md).
- Backups, restore, integrity, updates and rollback, monitoring, roles, versions: [CLIENT-OPERATIONS](CLIENT-OPERATIONS.md).
- Rebuilding the PHP pages after a Node source change: `node scripts/build-php-member-pages.mjs <installed-node-kit> [real-prisma-dir]`, then `python3 scripts/upgrade-client-kits.py`.

## 9. Decisions (answered 29 October 2026)

1. **GitHub Actions**: not available (no billing); the local verification routine is the release gate (D9).
2. **Pull request #3**: reviewed and merged into main.
3. **Review page language**: English by default with a Lithuanian switch (D10).
4. **First real installation**: the first client exists; their modules are connected step by step (D11). It covers the real-host, PHP-version, Prisma-engine and mail items in section 7.
5. **Older stage-1 tests**: stay archived (D12).
6. **Growth Decision framework**: next track, starting with the baseline of the existing research modules and a scan archive shared across clients.

## 10. What can be offered to a client today

For a **restaurant** on either kit: online orders earn points and stamps, alcohol and tobacco excluded; members join on their own page with consent, see tiers and their friend code, use rewards, switch newsletters on or off, and can erase themselves. The owner sets rewards, tiers with optional boost, tier-only rewards and thank-you, and referrals. Staff record till sales, refunds take back the right share, and approvals need a second person. Newsletters can be added once a real test with the client's provider passes.

For **beauty, fitness, retail, services, trades, accommodation, education, events and nonprofit**: the same programs, with visits, bookings, jobs, memberships and purchases **recorded by staff** on the review page. Automatic intake from the client's own systems is quoted as provider work.

**Health**: only after the adviser's written confirmation. **General**: rules agreed and quoted per business.

All of this is on fixtures and local servers. The first client installation is also the first real-host check, and should be priced and planned as such.

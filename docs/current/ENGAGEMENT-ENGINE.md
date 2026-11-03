# Customer value engine (loyalty, CRM, newsletters, retention)

Status date: 29 October 2026. Engine version **0.8.0**, in [`engagement/`](../../engagement/README.md) as a normal part of this repository ([architecture](../../engagement/docs/architecture.md), [how Growth OS and the kits use it](../../engagement/docs/integration-growth-os.md)). There is no separate repository and no lock on the folder: edit `engagement/` directly; the kit builder copies it into the kits. Engine decisions: [ADR-001](../../engagement/docs/decisions/ADR-001-one-engine-several-stores.md), [002](../../engagement/docs/decisions/ADR-002-decide-purely-persist-once.md), [003](../../engagement/docs/decisions/ADR-003-programs-and-accounts-not-layers.md), [004](../../engagement/docs/decisions/ADR-004-one-unit-per-program.md), [005](../../engagement/docs/decisions/ADR-005-award-keys-ignore-the-rule-version.md), [006](../../engagement/docs/decisions/ADR-006-shortfall-policy.md), [007](../../engagement/docs/decisions/ADR-007-holds-shield-value-from-expiry.md), [008](../../engagement/docs/decisions/ADR-008-lots-and-the-second-balance-identity.md), [009](../../engagement/docs/decisions/ADR-009-append-only-by-trigger.md), [010](../../engagement/docs/decisions/ADR-010-one-approval-table.md), [011](../../engagement/docs/decisions/ADR-011-events.md), [012](../../engagement/docs/decisions/ADR-012-blueprints-are-validated-data.md), [013](../../engagement/docs/decisions/ADR-013-golden-vectors-for-ports.md), [014](../../engagement/docs/decisions/ADR-014-separate-sqlite-file-in-client-kits.md), [015](../../engagement/docs/decisions/ADR-015-d1-needs-conditional-batches.md).

## What is implemented (and tested)

| Area | Where | Verified by |
|---|---|---|
| Engine: ledger of entries/lots/holds, rules with `eligibleAmountMinor` and `lacks`, approvals (team/solo, spend-equivalent thresholds), no-cash-value terms, liability report, retention (18/24 months), contacts, merge plan, consent, segments, signed configuration, marketing campaigns, tier ladders, referrals | `engagement/packages/engagement-core` | 119 engine tests; golden vectors (`engagement/vectors`) |
| SQLite store, contacts, campaigns and suppressions, tiers, referrals, legacy-loyalty migration | `engagement/adapters/sqlite` | engine tests |
| Node kit: runtime, loyalty, tiers, referrals, CRM, retention, newsletters, mail services, reward wording, signed-config import, member/admin/cron routes, review page | `client-runtime-adapters/overlays/node`, `shared/engagement-review.html` | `tests/client-runtime/node-engagement.mts` (Prisma replaced by a stand-in) |
| PHP 8.1 kit: the same, on the kit's own SQLite file | `client-runtime-adapters/overlays/php/almachaab-app/src/{Engagement,Loyalty.php,MarketingEmail.php,MailServices.php,Api}` | 314 golden-vector comparisons; `php-engagement.php`, `php-marketing.php` and `php-tiers-referrals.php` on native PHP/PDO SQLite; a five-process redemption race |
| Growth OS: unit registry, Module map panel, blueprint drafts with reward wording, owner approval, signed export (migration `0077_engagement_blueprints`) | `lib/engagement-units.ts`, `lib/engagement-rewards.ts`, `lib/engagement-blueprints.ts`, `app/api/engagement-blueprint`, `app/admin/engagement-panel.tsx` | stage-2 pair `reward-wording`, archived blueprint pairs |
| Kits | `scripts/upgrade-client-kits.py` builds adapter **4** (`…-growth4.zip`) for Node and PHP | `npm run verify:client-kits` (Node 24) |

## Rules the code enforces

- Points and stamps have no cash value, cannot be transferred and are redeemed only at the issuing business. A `liabilityReport` exists for the client's accountant.
- Alcohol and tobacco never earn and are never rewards. The kit sends `eligibleAmountMinor`; an order whose items cannot be read earns nothing.
- A member opens an account only with recorded consent and an 18+ confirmation (the parent is the member in child-facing businesses). No luck-based rewards. Health programs need a recorded adviser confirmation; sectors without a blueprint (`financial`, `gambling`, `weapons`) stay off.
- Adjustments and redemptions above the thresholds need a second person (team) or a 24-hour cool-off (solo). Merging two funded balances needs an approval bound to that exact pair.
- Retention: amounts stay; the link to the person is removed after 24 months without activity (reminder at 18 months to people who consented to push) or on an erasure request.
- The kit holds only a public key and verifies a signed program file offline.

## Generated client module selection (2 November 2026)

**Current privacy repair:** Node access export and erasure follow the complete business-scoped merge family, including alias identifiers, consents and historical accounts. The PHP equivalent is source-only until its native contract passes. This pseudonymizes direct contact fields and unlinks loyalty accounts; it does not by itself erase legacy source links, free-text ledger/activity fields, other site databases, provider copies or backups. Those require separately scoped retention and erasure handling.

For CRM or loyalty selections, the client-project builder checks the input kit's engine file hashes and installs the current privacy source overlay. `node scripts/generate-client-engagement-overlay.mjs --check` detects a stale overlay during the verified build. The existing downloadable reference kits and installed client sites are unchanged; each installed client needs a reviewed upgrade and verification. Generated projects contain `CLIENT-SOURCE-CHANGES.json` and a hash of their input archive. Their source receipt also records the generated ZIP hash; the staging health endpoint attests only the manifest, not the actual ZIP.

- Selecting CRM in the client-project builder includes a staff-only customer directory at `/customer-directory.html` and `/api/admin/crm/contacts`. Staff can add or search canonical contacts without an order, member account, loyalty, or push. Matching identifiers reuse the existing contact; ambiguous matches are sent to the existing review queue. Adding a contact does not record consent or enrol them in loyalty.
- Loyalty selects the customer-account foundation but no longer automatically selects restaurant pickup, menu or CRM. Staff-recorded activities remain subject to the signed program and coverage map; automatic order awards require the separately selected order module.
- The shared engagement endpoint checks the enabled module for each action and approval subject, and filters its response. Customer, newsletter, push and cron routes have corresponding generated-kit guards. These are staging-source controls: existing staff permission, consent, approval and provider checks continue to apply.
- For a generic client, the generated runtime reports the business type as `general` until an imported program states otherwise. It refuses loyalty activation and enrolment until an approved signed program containing both points and stamps has been imported. This prevents the restaurant defaults from silently becoming the client's active program.
- The Node directory was exercised with the actual SQLite contact store, and Node/PHP source assemblies were generated from the kit sources. PHP execution, a full generated Node application run, live providers and host acceptance have not been verified for this change. The kit still contains shared and unselected source files; module switches do not yet produce physically separate minimal backends. The legacy customer list still derives from orders; use the new directory for contacts without orders.

## Reward wording

- **Automatic.** When an operator creates a program draft, the rewards and the stamp-card prize get names that fit the business type in Lithuanian or English (`lib/engagement-rewards.ts`). The type comes from the business details, entered by hand or found by the scan (the intake category). Prices are given in euros of spend and converted through the program's own earn rate. Health gets no suggestions.
- **Growth OS.** In the Module map panel, operators rename rewards, change prices, switch language or go back to the suggestions. A changed business type brings that type's wording. The draft records whether names came from the business type or were edited, by whom.
- **In the kit.** The client's owner or staff rename any reward and the stamp-card prize on `/engagement-review.html` (both runtimes). Rewards from the program file appear in the kit's catalogue (`cfg-<key>`); a later file renames one only if nobody renamed it in the kit.
- **Everywhere**, names with alcohol, tobacco, cash or prize-draw words (Lithuanian and English, plus the business's own list) are refused.

## Member tiers (VALUE-TIERS-3)

On `/engagement-review.html` → **Member tiers** the owner switches tiers on and sets up to 4 levels, counted by spend in euros (only the part that may earn: alcohol and tobacco never count), visits, or points earned, over the last 6, 12 or 24 months or all time.
- **Moving up** happens at once, after each order. **Moving down** waits for the end of the review period (every 1–24 months from the day the member joined) or, if the owner chooses, happens at once. A refunded order no longer counts. The reconcile job applies downgrades whose period ended.
- The tier is recomputed from what was recorded (`eng_activities`, earn entries); the stored tier and every change (`eng_tier_changes`, append-only, with an outbox event) are only a record of the result.
- Members see their tier, what is missing for the next one and a waiting downgrade on the Node member page; the PHP kit returns the same in `/api/me/loyalty` (its prebuilt page does not show it).
- **Benefits (decision D3), each its own switch** in the same section, and only while the coverage map offers it:
  - *Extra points:* a percentage per tier (0–100), on what each later order or recorded activity earns, for the tier the member holds when it comes in (the order that lifts a member into a tier earns no boost); its own ledger entry with the order as source, so a refund takes back the same share.
  - *Rewards only from a tier:* the owner marks catalogue rewards "from Gold" in the admin panel. Lower tiers see them locked with the level they need; the store refuses them when the voucher is made. A voucher already issued stays valid if the tier later falls.
  - *Thank-you:* one-time points on first reaching a tier, once per member per tier even after a downgrade and a later upgrade. If a refund drops the member at once (immediate downgrades), thank-yous paid this period go back; with period-end downgrades they stay.
- **Staff tier override:** staff ask for a member to hold at least a tier until a date (at most 12 months) with a reason; another person approves (owner after the cool-off in solo mode; approval subject `tier_override`). It never lowers the earned tier, pays no thank-you, drives the boost and tier-only rewards while active, ends by itself on the date or early by the owner. Listed under Member tiers.
- There are no price discounts per tier.
- A tier ladder in a signed program file from Growth OS is only a suggestion (decision D7): the admin panel offers "Use the program file's tier settings", and nothing runs until the owner switches it on.

## Refer a friend (VALUE-REFER-4)

On `/engagement-review.html` → **Refer a friend** the owner switches referrals on and sets the points for the member who shares, the points for the new customer, the minimum first order (€) and how many days the new customer has for it.
- Each member gets one code (shown on the Node member page; `ALMA` + 5 characters). A new customer types it when joining the program (or opens a link with `?ref=CODE`). A wrong code never stops the joining; the member is told.
- **Blocked for good:** using one's own code, the same e-mail (Gmail dots and `+tags` ignored) or phone as the referrer, and anyone who already bought before using the code. A person can be referred only once per program.
- **Paid once per side** after the new customer's first qualifying order (eligible amount at least the minimum, before the deadline), as earn entries keyed by the referral. If that order is cancelled or refunded, both payouts are taken back (anything already spent is raised for a person, as with any refund).
- The review page lists every referral with its state and why it was blocked.
- **Release (approval subject `referral_release`):** the owner chooses which blocks staff may ask to release (shared e-mail, shared phone, same household, already a customer; default the first three). Using one's own code, or a person already referred, is never released. Staff give a reason; another person approves (owner after the cool-off in solo mode); a second request while one waits returns the first. Once released, the first qualifying order made after the referral was entered and before its deadline pays at once, even if the approval came later.
- **Cancel:** staff stop an unpaid referral (joined or blocked) with a reason; it stays on record as cancelled.
- Program files from Growth OS carry referral policies for several business types (for example 50 points for the referrer in beauty and retail). Under decision D7 they are suggestions only: nothing is paid until the owner switches referrals on in the kit. Restaurants and nonprofits have none by default; health referrals are not offered without an adviser's written confirmation.

## Activities staff record by hand (bookings, visits, jobs, memberships, till sales)

On `/engagement-review.html` → **Record a visit, booking, job or payment**, staff find the customer (name, e-mail or part of the phone number; addresses are masked), choose what happened (completed visit, completed booking, finished job, membership payment, till or phone sale), enter the reference, date and — for sales — the amount that may earn (without alcohol and tobacco), check the preview and record it.
- It earns through the program's own rules (engine `adapters/sqlite/manual.ts`, PHP `ManualActivityStore.php`), counts for tiers, and can complete a waiting referral.
- **Once per reference** (case, spaces and punctuation ignored); a till sale typed with the number or id of an online order the kit already recorded is refused. Only activities of the last 90 days, never in the future.
- **Approval:** if it would award more than the program's free limit (the same limit as manual adjustments), it waits; a second person approves (or the owner after the cool-off in solo mode). A decline earns nothing. Approval subject `manual_activity`.
- **Corrections** reverse everything it earned and keep the record with who and why; nothing is edited.
- Only kinds the coverage map offers can be recorded; automatic connections to a client's own booking or check-in system remain provider work (D8). With this, every business type except health without an adviser, `general` (quoted) and the no-blueprint sectors can start a program on either kit.

## Refunds and explanations

On `/engagement-review.html` → **An order's points**, staff record a refund of part or all of an order (the money itself goes back through the payment provider or at the till) or ask why an order earned what it did.
- **Rule (engine `refunds.ts`, PHP `Refunds.php`):** refunded eligible amount = refunded so far × eligible ÷ total, rounded down, the whole eligible amount once everything is refunded; each award gives back the same share of itself minus what was already taken back. Cumulative, so two partial refunds and the rest end where one full refund does. A stamp, and any referral payout, go back only with a full refund. Refunded spend stops counting for tiers.
- **Once per reference:** refunds are recorded append-only in `eng_refunds`; the same reference twice changes nothing.
- **Already spent:** the program's shortfall policy applies (D5: `block` by default — the rest is shown to the owner once as "could not recover"; `carry_debt` keeps it as debt).
- **Explanation:** the eligible amount, every entry with its rule, refunds, and why nothing was earned (loyalty off, no contact, not a member, alcohol and tobacco, unreadable items, not paid).
- **Before the first migration** the PHP kit copies its SQLite file (`backup-before-engagement-<time>.db` next to it) when old loyalty rows exist; the boot report names the copy. The Node kit never writes to its old database.

## What each business can use (coverage map)

One versioned map (`engagement/packages/engagement-core/src/coverage.ts`, v1; PHP port `Coverage.php`, replayed against the golden vectors) says for each business type and feature whether a client can use it: **ready** (works and verified), **owner setup** (the owner switches it on), **provider work** (the service provider must build, connect or check something first, with the task) or **not offered** (on purpose, with the reason).
- **Features:** customer records, points, stamps, tiers, the three tier benefits, referrals, newsletters, the member page, and for purchases, bookings, visits, jobs and membership payments both automatic and staff recording.
- **Anything unknown is provider work:** an unknown business type, feature, kit capability, or a program file written for a newer map than the kit knows.
- **Kits:** what each kit build can do is declared once in `client-runtime-adapters/kit-capabilities.json` (a capability is listed only when built and tested); the kit builder copies it into each kit. Today the Node kit lists orders and the full member page; the PHP kit lists orders only.
- **Where it shows:** Growth OS → the project's Customer value panel ("What this client can use", per kit); the kit's `/engagement-review.html` → "What this site offers" and "Needs your provider". Members never see a feature that is provider work or not offered: the kits refuse to switch such a feature on and keep it off if the map changes.
- **Program files** (optional `coverage` part) carry the map version and the provider tasks that hold in every kit; the kit adds its own (for example an earning rule for bookings the kit cannot record). Older files without it stay valid. A version exported before this change is re-exported exactly as first signed.
- **Newsletters (D4)** are never "ready" until a real test message went through the connection newsletters use; a recorded test transport never counts, and changing the service clears it.

## Mail services (set up by hand in the admin panel)

On `/engagement-review.html` → **Mail service**, the owner connects the service that sends e-mails. Pick a provider, paste the login and password (or API key), save, then send a test message.
- **Providers:** Gmail / Google Workspace, Microsoft 365, Outlook.com, Brevo, SendGrid, Mailgun (EU and US), Amazon SES (by region), Postmark, Mailjet, Zoho, or any other SMTP server. The preset fills the server, port and encryption, and shows what to paste and the provider's own conditions.
- **SMTP for all of them, with TLS:** port 465 with SSL or 587 with STARTTLS; unencrypted port 25 is refused. Providers that also have HTTP sending APIs are reached through their SMTP endpoint, so no extra code or keys per provider are needed.
- **Two connections:** the main service sends order and account e-mails (the same setting the kit's own settings tab edits). Newsletters use it too, unless a separate newsletter service is set up and switched on. Postmark newsletters go on its broadcast stream automatically.
- **Secrets:** passwords and keys are stored encrypted (`APP_SECRET_KEY` / `app_secret_key`) and never sent back to the browser. An empty password field keeps the saved one. Only the owner changes the service or sends a test; the last test result is shown.

## Newsletter e-mails (KIT-CRM-2)

- **Off by default.** Only the owner switches it on, and only with a sender name, a postal address, working SMTP settings and the kit's secret key.
- **Campaigns.** Staff write a subject and plain text (no markup) and choose who: everyone who agreed, or active / at-risk / lapsed customers. A dry run counts the recipients and shows masked addresses. Approval comes next: in team mode from someone other than the author; in solo mode from the owner. The first campaign a business ever sends always needs the owner.
- **Sending.** Messages go out in batches, limited per run (default 50) and per day (default 300), from the review page or the scheduled job. Node: `POST /api/cron/campaigns`. PHP: `php almachaab-app/cron.php campaigns`.
- **Checks at send time.** Before each message, the person is checked again: their latest `marketing_email` consent must be a grant, and no unsubscribe may be newer than that grant. Nobody is attempted twice per campaign; uncertain sends are recorded, not retried.
- **What every message carries.** The sender, the postal address, why the person gets it, a signed one-click unsubscribe link, and `List-Unsubscribe` / `List-Unsubscribe-Post` headers.
- **Unsubscribing.** Opening the link shows a page with one button; the POST (or the mail app's one-click POST) withdraws consent and adds the address to an append-only suppression list. The list is kept by address hash, so erasure and merges do not undo it. A later fresh consent lifts it.
- **Getting consent:** the checkout newsletter tick (recorded by the reconcile job); the member's own switch on the account page (`/api/me/newsletter`; shown on the Node member page, API only on the PHP kit's prebuilt page); and staff recording a customer's yes or no on the review page. Every change is a new consent record saying who and where.
- **Bounces:** when the mail server permanently refuses a recipient (a 5xx answer to that address), the address is blocked automatically. Timeouts and login errors are not treated as bounces. Staff can also block an address by hand (asked us, bounced elsewhere, complained).
- **Unchanged:** the old win-back campaign still never sends e-mail, and order and account e-mails do not use this code.

## PHP member page, launch controls, onboarding and operations (0.8.0)

- **PHP member page.** The PHP kits serve pages rebuilt from the Node source (`scripts/build-php-member-pages.mjs`; export tracked in `client-runtime-adapters/php-member-pages/`, refused by the kit builder when stale). PHP members see their tier and boost, their friend code, a box for a friend's code when joining, and the newsletter switch.
- **Newsletters need a real test (D4).** Both kits refuse to switch newsletters on, and stop every batch, until a real test message went through the newsletter service with its current settings. Owner checklist on the review page; launch steps in [NEWSLETTER-LAUNCH](NEWSLETTER-LAUNCH.md).
- **Onboarding per business (Growth OS).** `lib/engagement-onboarding.ts` records what earns, how it reaches the kit (only the kit's own orders are automatic), when it counts, how it earns, refunds and modules; programs and provider tasks follow from it. Lithuanian and English suggested text per type.
- **Owner controls in both kits.** Launch checklist and health view, `simulateActivity` (engine, PHP `Simulate`; matches what the store books), owner-only cost per point for an estimated liability.
- **Operations in both kits.** `PrivacyStore` (engine, PHP port): a person's data for an access request and a read-only integrity check. Backup, restore check and integrity commands; exports and erasures logged as hashes. Guide: [CLIENT-OPERATIONS](CLIENT-OPERATIONS.md).

## Decisions made while implementing

- **Signed configuration uses Ed25519, not HMAC**, so a kit holds only a public key. The per-workspace seed comes from HKDF over `GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY`.
- **Migration number is `0077`** (`0076` was the latest).
- **One adapter version (4) for both runtimes**; `growth2`/`growth3` archives remain as history. The kit manifest records the engine version and a content digest of the engine files it carries.
- **The PHP kit keeps engine tables in its main SQLite file** (the Node kit uses `db/engagement.db`, ADR-014).
- **Contacts, not logins, own accounts.** Unclear matches go to a review list.
- **The first newsletter needs the owner** rather than the Growth OS operator: a kit has no operator identity of its own.
- **`restaurantOnly` is not lifted** for `loyalty` and `crm` in `lib/client-backbone.ts`: only the restaurant reference kit has an order flow that feeds the engine; no kit has a bookings or visits intake for other verticals yet.
- **No human rewrite requirement (former H9)** and **no separate repository (former H1)**: both were dropped on 28 October 2026. "Kaupa" was only a suggested working name; nothing uses it.

## Operating the kits

Node: `POST /api/cron/engagement-reconcile` every 15 minutes, `POST /api/cron/campaigns` hourly and `POST /api/cron/retention` monthly, all with `x-cron-secret` (`CRON_SECRET`, at least 24 characters). PHP: `php almachaab-app/cron.php engagement-reconcile`, `campaigns` and `retention`, or the same HTTP routes with `cron_token`. Newsletter links need `SITE_URL` (Node) or `site_url` (PHP) and `APP_SECRET_KEY` / `app_secret_key`. Anything needing a person appears in `/engagement-review.html`.

A per-client kit can carry its signed program file: `python3 scripts/upgrade-client-kits.py --embed-config FILE DIR`.

## Not done, or not verified

- Not run: GitHub Actions (every workflow run in the repository ends in `startup_failure`, a repository or account setting), PHP 8.1 itself (tests ran on 8.3; the 8.1 floor is a syntax and function check), the kit's production Prisma query engine (the Node contract runs on a SQLite-backed stand-in and on the real Rust-free Prisma Client with libSQL), shared hosting, the Docker image, any deployment or remote D1 migration.
- Browser: the PHP kit's member page and review page were walked in headless Chromium on phone and desktop sizes. The Node kit's pages and the Growth OS engagement panel have not been opened in a browser.
- No message has gone through a real mail provider; domain authentication and inbox placement are untested. Bounces and complaints that arrive later are handled by the manual process in NEWSLETTER-LAUNCH.
- Automatic intake of bookings, visits, jobs and memberships, and of purchases from systems other than the kit's own orders, is provider work per client.
- Not started: the hosted multi-business product (D8, out of scope), the lawyer review.

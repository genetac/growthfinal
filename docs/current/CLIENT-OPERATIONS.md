# Running a client installation: privacy, backups, updates and investigations

Status: written for the customer value programs (loyalty, tiers, referrals, newsletters) in both client kits, plan Phase 11. Commands and checks named here exist and are tested on fresh fixtures (`tests/client-runtime/php-operations.php`, the operations block of `node-engagement.mts`). **Not yet tried on a real client host:** native shared PHP hosting, the Docker image, a client's own backup storage. Nothing here is legal advice; the client and their adviser decide what the law requires for their business.

## Who is responsible for what

| Area | The client (the business) | The provider (agency) |
|---|---|---|
| Customer data | Controller: decides purposes, answers customers, keeps orders for accounting | Processor where it hosts or supports the site; follows the client's instructions |
| Programs and rewards | Switches programs on, sets rewards, approves exceptions | Prepares the program file, explains provider work, does provider tasks |
| Backups | Agrees where backups are kept and who can open them | Sets up the daily backup and its off-server copy; runs a restore drill at handover and after major updates |
| Updates | Agrees the update window | Takes a backup, updates, runs the integrity check, can roll back |
| Incidents | Reports problems, decides on customer communication | Investigates with the checks below, fixes, writes down what happened |

Write the names, contact details and the agreed backup location into the handover.

## What is kept, why, and for how long

Periods are the kits' settings, not legal conclusions. Change them only with the client's adviser.

| Data | Purpose | Kept | How it ends |
|---|---|---|---|
| Customer contact (name, e-mail, phone, account link) | Recognising the member, orders, programs | While the person is a member or customer | Erasure on request; retention sweep after 24 months without activity (accounts closed, person unlinked) |
| Consent records (loyalty, newsletters, push) | Showing what the person agreed to and when | Kept with the contact; a newer record replaces the older decision, history stays | Removed with the person on erasure |
| Ledger (points, stamps, vouchers, refunds) | Honouring points; accountant's liability figure | For the life of the program | On erasure the value is written off and the account unlinked; entries stay without the person, so the books still balance |
| Newsletter block list | Not mailing someone who unsubscribed or bounced | As long as the client sends newsletters | Stored as a hash of the address only; delete with the marketing data if newsletters stop for good |
| Orders | Accounting, tax, warranty | The client's accounting rules | Not touched by loyalty erasure; the client decides |
| Privacy log (exports and erasures) | Showing requests were handled | Last 500 entries | Holds a hash of the person, who acted and when — no personal data |
| Backups | Recovery | Agreed rotation (suggested: 14 daily, 6 monthly) | Deleted by rotation; a restored backup brings back people erased after it was taken, so re-apply erasures from the privacy log after a restore |

Members reach 18-month inactivity reminders and 24-month closure through the scheduled `retention` job.

## Access requests and erasure

- **What do you hold about me?** Owner opens `/engagement-review.html` → "Privacy requests and checks", enters the e-mail and prepares the data file. It contains the contact, every consent record, accounts with their full ledgers, vouchers, referrals both ways, tiers, staff-recorded activities, whether the address is blocked from newsletters, and the person's orders. Send it to the person through a channel you already use with them. Only the owner can prepare it; the request is logged.
- **Delete me.** Members use "Ištrinti" on their own page; staff use erase on the customer record. Unused points are forfeited (the member is told first), accounts are closed and unlinked, consents withdrawn. Orders stay for accounting. Each erasure is logged.
- **Stop sending me newsletters.** The one-click link in every newsletter does it; staff can also record a "no" or block the address.

## Backups

Both kits make a consistent copy with SQLite `VACUUM INTO` while the site runs. The copy is readable only by the owner of the files, checked straight away, and recorded so the owner's health view shows the last backup.

| Kit | Daily command | Writes |
|---|---|---|
| PHP | `php ~/almachaab-app/cron.php backup` (optional folder as the last argument) | `almachaab-app/data/backups/custom-YYYYMMDD-HHMMSS.db` |
| Node | `npm run backup` (optional `-- FOLDER`) from the installed kit folder | `db/backups/custom-….db` and `engagement-….db` |

Also back up, separately and less often: uploaded images (`almachaab-app/data/uploads` or `uploads/`), and the installation's secrets — PHP `almachaab-app/config.php`, Node `.env.local`. **Without the original application key, saved mail passwords cannot be decrypted and sessions are lost.** Keep the key apart from the database copies.

Copy backups off the server (the hosting provider's backup space, or an encrypted storage bucket). A backup on the same disk does not survive the disk.

## Checking a backup can be restored

| Kit | Command |
|---|---|
| PHP | `php ~/almachaab-app/cron.php restore-check PATH/TO/custom-….db` |
| Node | `npm run restore:check -- PATH/TO/custom-….db PATH/TO/engagement-….db` |

It opens only the given files and reports SQLite's own integrity check, missing tables, and any account whose balance does not equal the sum of its ledger entries. Exit code 0 means restorable. Run it at handover, after major updates, and monthly on a randomly chosen backup.

## Restoring

1. Put the site into maintenance (hosting panel) or stop the Node process.
2. Keep the current, broken files: rename `custom.db` (and Node `engagement.db`) to `*.broken-DATE`. For SQLite also move any `-wal` and `-shm` files next to them.
3. Copy the chosen backup files to the original names.
4. Run the integrity check (below). It must say `"ok": true`.
5. Start the site. Sign in as the owner and look at "Before launch and day to day" → Health.
6. Re-apply erasures made after the backup was taken (privacy log, newest first), and tell the client which orders or points between the backup and the incident must be re-entered by hand.
7. Write down what happened (date, backup used, what was lost, who did it).

The restore drill in the contracts does exactly this on a copy and opens it in a separate process.

## Integrity check (investigations)

| Kit | Command |
|---|---|
| PHP | `php ~/almachaab-app/cron.php integrity` |
| Node | `npm run integrity` |
| Either, in the browser | Review page → "Check the ledger" |

Read only. It runs SQLite's integrity and foreign-key checks, checks every account against the ledger rules (balance equals entries, lots and holds agree, no debt beyond the shortfall rule) and counts open items and waiting approvals. Exit code 1 means a problem: do not edit balances by hand. Every correction goes through an adjustment or a reversal, so the history explains itself.

## Updating and rolling back

1. Announce the window. Take a backup and run `restore-check` on it.
2. Replace the application files with the new kit. Keep `almachaab-app/data/` and `config.php` (PHP) or `db/`, `uploads/` and `.env.local` (Node).
3. Start the site. Schema changes run on first start; the PHP kit makes its own copy (`backup-before-engagement-….db`) before the first migration of old loyalty data.
4. Run the integrity check and `php cron.php check` (PHP) or `npm run runtime:check` (Node).
5. Open the member page and the review page; check Health.
6. **Rollback:** put back the previous application files and restore the backup from step 1 (see Restoring). Never run an older kit against a database a newer kit has migrated.

## Monitoring and incidents

Scheduled jobs and what to watch:

| Job | Schedule | Watch |
|---|---|---|
| Outbox (order e-mails, push) | every minute | `/delivery-review.html` for failed or uncertain sends |
| `engagement-reconcile` | every 15 minutes | items under "Needs a person" |
| `campaigns` | hourly | campaign states; nothing goes out unless newsletters are ready (D4) |
| `retention` | monthly | accounts closed |
| `backup` | daily | Health → last backup date |
| `cleanup` (PHP) | daily | — |

A job that fails exits with a non-zero code; set the hosting panel or cron to e-mail its output to the provider. Weekly, the provider (or the owner) opens Health on the review page. The items there are how errors reach the provider: approvals waiting, things needing a person, a refused program file, failed or uncertain deliveries, last mail test, last backup.

Incident checklist: 1) what did the customer or owner see, when; 2) Health and "Needs a person"; 3) integrity check output; 4) `/delivery-review.html` for message problems; 5) the order's own explanation ("An order's points"); 6) decide: correct by adjustment or reversal, or restore; 7) tell the client what changed for customers; 8) write it down and, if a rule or setting caused it, fix the setting.

## Access, by role

| Role | Can | Cannot |
|---|---|---|
| Owner | Everything on the review page; program settings; mail services; newsletters; estimates; data files for access requests | — |
| Staff | Record activities and order refunds, use vouchers, request approvals, find customers, record consent, erase on request | Import a program file; change program, mail or newsletter settings; approve their own requests; prepare data files |
| Provider | Works through the owner's account during setup, or a staff account; prepares program files in Growth OS | Read members' data from Growth OS (Growth OS stores configuration only) |
| Member | Own page: points, tier, code, newsletter switch, vouchers, erase themselves | See anyone else's data; every member route reads only the signed-in member |

These limits are checked by the kit contracts (owner-only refusals for settings, mail, newsletters, estimates and exports; approvals by another person) and the earlier security suites (F-02 authentication, request auth policy). Not yet done: a penetration test of a deployed installation, and review of hosting logs.

## Supported versions

| Component | Kit requirement | Verified here |
|---|---|---|
| PHP | 8.1 or newer, with pdo_sqlite, sodium, openssl, mbstring (gd, curl, intl for uploads, push and slugs) | 8.3.6 (CLI and built-in server) |
| SQLite | 3.27 or newer (`VACUUM INTO`) | bundled with PHP 8.3 and Node 24 |
| Node | 24 or newer | 24.22.1 |
| Prisma | the kit's version (6.x) | Rust-free client with libSQL for tests and the page build; the default query engine was not run |
| Next.js | the kit's version (16.x) | 16.4.3 (static build of the PHP pages) |
| Browsers | current Chrome, Safari, Firefox, Edge | Chromium (headless) on phone and desktop sizes |
| Hosting | shared PHP hosting with cron; Node host with a persistent disk; the Docker image | not yet tried on a real host |

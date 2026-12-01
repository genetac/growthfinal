# Engine operations and migration reference

Applies to the current rc40.7 source. Dated results below describe their original engine-integrity run; use [VALIDATION.md](VALIDATION.md) for current commands/results and [the backend review](BACKEND-VISUAL-ALIGNMENT.md) for later repairs and open launch gates.

Growth OS is the primary platform. Scout is a derived commercial interface. The
current dossier design and business identity confirmation gate are preserved.

## Start on Windows

1. Extract the complete ZIP to a short path such as `C:\dev\GrowthOS`. Open the
   folder containing `package.json`, `package-lock.json` and `START_GROWTH_OS.bat`.
2. Install Node 24 LTS. Open PowerShell in that project folder.
3. Run each command separately:

```powershell
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run doctor
npm.cmd run local:start
```

The launcher installs locked dependencies when needed, applies pending local D1
migrations, starts the authenticated public-page/Maps collector and the app,
chooses a free port beginning at 4173 and opens the actual URL. Keep that terminal
open. Stop with Ctrl+C. Reopen with `npm.cmd run local:start`.

If Windows reports a workerd DLL / `write EOF` failure, install Microsoft's
Visual C++ 2022 Redistributable x64, then retry. No Google Places key or Scout
extension is required for the local collector flow. Google consent remains an
explicit interaction in the collector panel; verification challenges require the
operator. Availability of Google results is not guaranteed by local tests.

## Preserve existing work

Never overwrite an existing installation while it is running. Back up its private
configuration, original credential-encryption key, collector profile and database.
Private profiles, database files and credentials are excluded from downloads.
Copying the public project source does not copy your prior business data.

Migrations are immutable and applied before serving requests. Normal requests
only check schema readiness. A pre-migration bootstrap database may have tables
without migration history. The launcher stops visibly on a collision; it does not
delete, reset or silently mark history applied. With the server stopped, use the
existing `scripts/baseline-d1-existing.mjs --database <copy.sqlite> --dry-run`
and `scripts/d1-upgrade-rehearse-f04.mjs` against a backup first. Review the exact
plan and drift before using the guarded write mode on your original local file.
Keep the original backup. Remote migration remains a separate backup-first
operator procedure; `local:migrate` refuses `--remote`.

Migration 0074 preserves the physical legacy `scans` table and any older extra
columns. The ORM writes through `canonical_scan_snapshots`; triggers keep core
rows and evidence metadata atomic. The scoped compatibility copier transfers
legacy evidence without DDL. Review future generated schema SQL: this writable
view is deliberately represented as a table-like ORM projection. Do not apply a
generator's proposed destructive `DROP COLUMN` conversion automatically.

## Normal workflow

- Search for one business, an area or a website.
- Read the candidate identity and ordering/social/directory classifications.
- Confirm the exact branch or reject it. Discovery creates no approved scan.
- Confirmation queues durable public research. Source failures stay visible.
- Open the unified dossier. The horizontal categories separate findings,
  sources, local keyword/page proposals, the 90-day plan, integrations and work.
- Connect optional accounts for measured search demand, backlinks, Search Console
  or performance. A saved API key alone is not measured evidence.
- Refresh public evidence or explicitly recollect Maps and the area comparison.
  A changed identity requires reconfirmation. Coverage describes requested public
  dimensions; optional paid enrichment has its own availability.
- Save client runtime and module choices. Choose origin, market and design, then
  generate staging source. Disabled modules are guarded in the generated APIs.
- Build the exact generated source, deploy to staging and verify its manifest.
  Provider sandbox tests, restore proof, content review and launch approval are
  still required before publishing a client's production site.

## Client runtime operations

Node/Render and PHP/Getspace integrity kits are built reproducibly from the
pinned sanitized rc.15 imports plus tracked overlays. Original imports remain
separate. Render is a container deployment of the Node runtime; PHP is a separate
shared-hosting implementation. Both use per-client SQLite and private owner keys.
No Docker image execution or target-host deployment is certified here.

Order numbers, aggregated stock, stock reservation, loyalty and voucher writes
have actual-runtime tests. Cancellation returns tracked unpaid inventory once;
paid cancellations require payment reconciliation. Cancelled orders cannot be
reopened against already released stock. Order records are retained for audit.

Order/payment commits create durable notification and signed outcome jobs. A
business-scoped `outcomes:write` API credential connects the client's
`GROWTH_OS_OUTCOME_ORIGIN`, `GROWTH_OS_OUTCOME_TOKEN` and `GROWTH_OS_BUSINESS_ID`.
Only event/amount/currency summaries are sent; customer contact details stay in
the client runtime. Receipts are explicitly unattributed until evidence supports
attribution.

Schedule PHP `php almachaab-app/cron.php outbox` regularly on the client host.
For Node, the authenticated `/api/admin/outbox` endpoint lists and drains jobs;
schedule it using the client's existing authorized admin/service arrangement.
Inspect uncertain delivery at the provider before an explicit `retry` or
`acknowledge`, with a review note. PHP offers the CLI equivalent
`outbox-resolve <outbox-key> <retry|acknowledge> <review-note>`.
SMTP/push delivery cannot be called exactly once from a local transaction.
The Node live event bus is process-local; use existing polling fallback for a
single instance and verify shared transport before scaling multiple instances.

## Security controls (phase 2 hardening, 1 December 2026)

Implemented in code and covered by the pairs `security-headers`, `public-write-guard`, `vault-rotation` and `activity-seal`. Not yet observed on a hosted deployment.

**Response headers.** `lib/security-headers.ts`, applied by `worker/index.ts` to every response:

- `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (camera, microphone, geolocation and payment off), `Cross-Origin-Opener-Policy` and `X-Frame-Options: SAMEORIGIN`.
- Rendered HTML gets a per-request nonce `Content-Security-Policy`. vinext reads the nonce from the request's policy header and stamps it on its scripts, so scripts need no `'unsafe-inline'`. Styles keep `'unsafe-inline'` because React renders `style` attributes.
- HSTS is sent only over HTTPS on a non-local host.
- A response with its own policy keeps it (the sandboxed `/api/site` previews). Static asset HTML gets only the base headers.
- Cloudflare serves static assets without running the worker, so `public/_headers` repeats the base headers for `/*`. Keep the two lists in step; the `security-headers` pair checks them.
- When the receptionist starts using the browser microphone, `Permissions-Policy` must allow `microphone=(self)` on that page only.

**Public writes.** `lib/public-write-guard.ts` runs in the worker before every unauthenticated write: intake, upload, the public website check, orders, plan requests, proposal and dossier replies, and analytics.

- Per-minute and per-hour limits per client, counted in `public_rate_limits` (migration 0081). Over the limit the worker returns 429 with `Retry-After`.
- Keys are SHA-256 hashes of bucket, address and hour; raw addresses are not stored. The scheduled task purges rows after two hours.
- If the counter cannot be written the request continues and the failure is logged. This is an availability control, not an access control.
- **Bot check.** Set `GROWTH_OS_TURNSTILE_SITE_KEY` (public) and the Worker secret `GROWTH_OS_TURNSTILE_SECRET_KEY`. The intake, website check, order and plan-request forms then show Cloudflare Turnstile and send its token in `x-turnstile-token`. The worker verifies it and fails closed. Without the keys only the rate limits apply, and `GET /api/security` reports the bot check as not configured.

**Credential vault key rotation.** `lib/credential-vault.ts`:

- New values are `v2.<key id>.<iv>.<ciphertext>`, with the header bound as AES-GCM additional data.
- Older `v1` values are tried against the current key and then each previous key.
- To rotate:
  1. Copy the current `GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY` into `GROWTH_OS_CREDENTIAL_ENCRYPTION_PREVIOUS_KEYS` (comma-separated).
  2. Set a new current key.
  3. As the owner, send `POST /api/security` with `{"command":"rotate-vault"}`. It re-encrypts the eight stored encrypted columns with compare-and-swap updates.
  4. Remove the old key only when `GET /api/security` shows `pending: 0`.
- A value the vault cannot read is reported, never cleared.
- Customer project-status links already issued keep working while their key stays in the previous keys.

**Tamper-evident activity log.** `lib/activity-seal.ts` and migration 0081:

- Triggers refuse any edit of `activity_events` and any delete of a sealed event. The seal and chain tables are append-only.
- The scheduled task seals settled events (older than one minute) in batches of up to 500. Each seal hashes its events and links to the previous seal's hash.
- `GET /api/security` recomputes the whole chain and names the first broken seal (`events-hash`, `event-count`, `seal-hash`, `seal-link` or `sequence`).
- Limit: someone with direct database access could drop the triggers and rebuild the whole chain. Copying `latestSealHash` outside the database closes that gap; this is a manual step until it is automated.
- Demo cleanup deletes only unsealed demo events.

**Owner security route.** `GET /api/security` returns the vault key ids and backlog, the activity log verification and the bot-check state. `POST` accepts `rotate-vault` or `seal-activity`. Only the unrestricted workspace owner may use it, and it returns no secrets or key material. There is no screen for it yet.

**Outside the application.** These are configured in Cloudflare, not in code:

- Sign-in MFA and passkeys: require them in the Cloudflare Access policy for the Growth OS application.
- WAF and managed rules.
- Zone-level rate limits.

Their state is not visible to these checks.

## Audit disposition

| Finding | Implementation |
| --- | --- |
| F01 Current rating history | Latest same-source measurements supersede earlier values; simultaneous contradictions remain. |
| F02 Freshness | Per-field expiry enforced in evidence usability and canonical resolution. |
| F03 Ordering URL | Every website refresh path uses the same URL classification gate. |
| F04 Scan settlement | Atomic scan/evidence/usage/credits/reservation/outbox write; resumable derivation. |
| F05 Quota/spend | Atomic operation and API quota reservations; provider calls and fallbacks reserve estimated cost before requests. Provider-side pricing/caps still need account verification. |
| F06 Egress | Reject special/private address forms, validate every DNS answer and pin connections; bound bodies, redirects, time and concurrency. |
| F07 Agency scale | Workspace queries avoid unbounded IN bind lists; dossier reads focus on one business. Long-term history pagination remains follow-up work. |
| F08 Releases | Working prepare/review/activate API; exact approval and route-head compare guards; governed rollback preserved. |
| F09 Public delivery | Public managed paths and consented analytics use enumerated authentication policies. |
| F10 Draft isolation | Authorize workspace, role and business before reading stored draft artifacts. |
| F11 Numbering | Actual Node/SQLite concurrent allocation is unique. |
| F12 Stock | Aggregate duplicate cart rows, conditionally reserve stock and release unpaid inventory. |
| F13 Loyalty | Atomic ledger/balance writes, nonnegative redemption and single voucher use in both runtimes. |
| F14 Billing | Signature validation, event inbox, deduplication, current subscription reconciliation and terminal fences. |
| F15 Assembly | Generate actual Node/PHP staging source from saved choices, empty client catalog, identity, market and design; manifest-bound staging receipts. |
| F16 Automation bridge | Durable effect jobs, bounded retries, explicit uncertain-send review and signed per-business outcomes. |
| F17 Coverage | Requested public scan coverage separated from optional enrichment; missing data stays unknown. |
| F18 Area sample | Show bounded sample size and location; no invented 10–20 km radius or distance certification. |
| F19 Source contracts | Per-adapter operational use/expiry/export policies; account terms and commercial rights require independent review. |
| F20 Keywords | LT/EN intent clusters, unique page destinations, proof requirements and local review. No invented keyword volume/rankings. |
| F21 Dossier | Keep current design; add operational trace, recovery state, source policies and project source generation. |
| F22 Release gates | Recursive tests, restored current contracts, schema/kit checks, release identity and reproducible manifests. Historical missing captures remain explicit skips. |
| F23 Recovery/tenancy | Workspace-bound hosted collectors, fair jobs, leases and retry ceilings; production restore/tenant isolation certification still requires the actual deployed environment. |
| F24 Capability truth | Ads are drafts; external providers, host deployment and production launch require explicit observed receipts. |
| F25 Authority | Small evidence, reservation, egress, delivery and storage seams; append-only migrations; no wholesale framework rewrite. |

The old Scout worker, remaining source-text tests and reference compatibility
packages remain documented technical debt. They are not represented as a completed
Scout redesign. This release is an implementation candidate, not a guarantee of
revenue, Google availability, search rankings or production certification.

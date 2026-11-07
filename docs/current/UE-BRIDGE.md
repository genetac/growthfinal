# Growthfinal ↔ Universal Engine bridge

Living record for connecting Growthfinal client installations to the Universal Engine (UE): what the code shows today, the decisions taken, the protocol, what Bridge v0.1 proves and what remains. It follows the 5 November 2026 master specification. Status words follow its evidence levels: *implemented*, *locally tested*, *integration tested*, *browser verified*, *production verified*, *deferred*. **Nothing here is production verified.**

The protocol itself is the machine-readable [bridge contract](../../contracts/ue-bridge-v1.json). Capability status for the 22 expansion modules is in the [expansion record](EXPANSION-CAPABILITY-RECORD.md); the engine component is described in its [component guide](../../universal-engine/README.md).

## Gate 0: what the repository shows (5 November 2026)

| Question | Finding (code-evidenced) |
|---|---|
| Where do modules open their database? | **Node.** One shared opener, `moduleStore()` in `kernel/node/runtime.ts`, gives every pack one connection to the client's `engagement.db`. The only other openers are the standalone intake and appointments runtimes, the overlay's engagement runtime and the operations backup drill (a read-only copy). **PHP.** One opener, `Runtime::pdo()` / `Runtime::store()` in `kernel/php/Api.php`, plus `container-init.php`. |
| Do modules bypass the kernel? | No pack opens its own connection. 59 of 60 packs extend the kernel's `ScopedStore` (directly or through the queue, workflow or record layers); the remaining one, `ai-budgets`, extends the kernel's `BudgetLedger`. |
| How are businesses represented? | Each client installation is one business: every pack store runs with tenant `local`. **Two businesses therefore means two installations with separate SQLite files.** |
| Where are care findings produced? | One kernel function: `WorkflowStore.careCheck` (Node `workflow.ts`, PHP `Workflow.php`). All 22 expansion capabilities and `cash-flow` use it, so one hook reaches all of them. |
| How do background tasks run? | Packs declare scheduled commands; the generated kit's `growth-schedule` script (Node `.mts`, PHP `.php`) runs them from the host's cron. |
| Does UE already have identity, idempotency and jobs? | Yes. Tokens carry the tenant plus granted actions and businesses (`security.mjs`); commands are idempotent by key with payload fingerprints (`engine.execute`, `store.commit`); records, events and leased jobs commit together. These are reused, not rebuilt. |
| Can the old expansion bridge be reused? | No. `universal-engine/integration/expansion-bridge.mjs` forwards actor-scoped calls to the original expansion kit's own workflow store. The native modules replaced that kit, so it reaches none of them. |

## Decisions (architecture decision records)

| ID | Decision | Status |
|---|---|---|
| ADR-1 | Reuse the existing UE host (Node HTTP server, worker, console) and the Growthfinal kit runtimes. No new framework until a documented limitation needs one. | Recommended default, awaiting owner approval |
| ADR-2 | Three operating modes. **LOCAL** is the default: SQLite is authoritative and nothing is queued. **CONNECTED:** SQLite stays authoritative and selected events go through an outbox. **UE_MANAGED** is refused until a migration manager exists and a migration is accepted. | Implemented |
| ADR-3 | The bridge lives in the shared kernel, not in modules: `ScopedStore.ueEmit`, kernel `bridge.ts` / `Bridge.php`, and the kit cron scripts. | Implemented |
| ADR-4 | Business scope comes from the installation token's grant. The event's `businessId` must equal the command's business, and the token must grant it. | Implemented |
| ADR-5 | The event ID is the UE command key, so duplicate delivery returns the first result. The same ID with different content is refused (409). | Implemented |
| ADR-6 | One alert per finding. Delivery (v0.1: the business owners' dashboard list), acknowledgement and resolution are separate, and the last two are attributed to a person. A passing check closes the *finding*, not the alert. | Implemented |
| ADR-7 | No fallback writes, no dual writes and no database switch in v0.1. | Implemented as refusals |
| ADR-8 | Catalog areas keep auto-including their modules for now; explicit bundles and dependency kinds come later (spec section 16). | Deferred |

## Bridge v0.1 protocol summary

The Node and PHP clients use the kernel outbound transport for delivery and health reports. It checks the destination, validates the returned IPv4 and IPv6 addresses, and connects to a validated address while retaining TLS hostname verification. An HTTP redirect ends delivery with a dead outbox row and its original HTTP status. A health report records the same refusal. The explicit bridge configuration supports loopback HTTP for local drills.

Automations use the same transport and read the owner's approved host list again before sending a queued webhook. Removing a host prevents the next queued delivery. Payment requests and messaging use the transport for their configured HTTPS provider endpoints.

- **Settings (server environment only).** `GROWTH_UE_MODE`, `GROWTH_UE_URL` (https; http only for loopback), `GROWTH_UE_TOKEN`, `GROWTH_UE_BUSINESS` and `GROWTH_UE_INSTALLATION`. Invalid settings never stop local work. Events are still queued, and delivery reports the problem without sending.
- **Outbox.** Table `growth_ue_outbox`, in the kernel schema of both runtimes. A row is written in the same transaction as the finding change, so a rolled-back change leaves no event.
- **Delivery.** The kit cron runs it after the scheduled pack commands.
  - Due rows are claimed under a two-minute lease, and outcomes are recorded only while the lease is still held.
  - **2xx:** acknowledged.
  - **Network failure, timeout, 5xx or 429:** retry with backoff of 1, 2, 4 … minutes, capped at 6 hours.
  - **401 or 403:** retry, recorded as `credential_rejected`.
  - **Other 4xx:** dead letter. After 20 attempts the event is also dead.
  - **Operator requeue:** `requeueUeEvent` / `UeBridge::requeue`.
- **Events (v1).** `care.finding.opened` and `care.finding.closed`. Payloads carry identifiers and the rule and reason only, never finding detail such as amounts.
- **Engine (`universal-engine/src/bridge.mjs`).**
  - **Commands:** `bridge.event`, `alert.acknowledge` and `alert.resolve`. Each needs its granted action.
  - **Alert list:** `GET /v1/alerts?business=…` needs `data.read` for that business.
  - **Records:** `ue-installation` holds the installation's last-seen time; `ue-alert` holds the alert's lifecycle.

## Alerts screen and email (pair `ue-alert-email`, local verification)

**Console.** The engine console has a **Care alerts** section.
- It shows a business's alerts, newest first, filtered by state, and is reachable at `#alerts`.
- Each alert shows the reason, installation, record, dashboard delivery and email state.
- Each alert has an acknowledge form (note optional), then a resolve form (note required).
- Text from alerts is only ever set as text.
- If the module catalog cannot load, alerts still load.

**Recipients.**
- Managers with `alert.configure` for a business set up to 10 email addresses for that business only, with a revision check (`alert.configure`, `GET /v1/alert-route`).
- Installations and other businesses cannot change them.

**Email delivery.**
- **Queuing:** a new alert queues one `alert.email` job in the same commit when recipients are enabled.
- **Sending:** the engine worker sends it over SMTP with nodemailer 10.2.1, the version the client kits pin, then records `sent`, `skipped` (recipients removed) or keeps the job's failure state visible.
- **Content:** the email carries module, rule, reason, opening time, installation and a link to `#alerts`, and no amounts. It says that email is not acknowledgement.
- **Duplicates:** a duplicate event sends nothing more.

**Operator configuration.** `alertEmail` in the engine's private `configuration.json`: `host`, `port`, `secure`, `from`, `consoleUrl` (https) and an optional private `credentialsFile` with `user` and `pass`.
- TLS is required and certificates are verified.
- Plain SMTP is allowed only for a loopback test server with `allowPlaintextLoopback`.
- The worker token needs `alert.delivery`.

**Browser check (5 November 2026).** On a local engine with synthetic alerts: open the workspace, list alerts, acknowledge with a note, resolve with a note, and see who did each and when.

**Not run.** A real mail provider, deliverability checks (SPF, DKIM) and a remote engine host. Escalation is covered in the next section.

## Escalation and webhook (pair `ue-alert-escalation`, local verification)

**Webhook targets are operator-defined.** `alertWebhooks` in the engine's private `configuration.json` maps a target id to `url`, `secretFile`, `businesses` (a list, or `"all"`) and `label`.
- URLs must be https on a public, allowlisted address; they carry no credentials or fragment. Plain loopback http is allowed only with `allowLoopbackWebhooks` for tests.
- Each signing secret lives in its own private file `{ "secret": "..." }` of at least 32 characters.
- Businesses see only the id and label of targets granted to them, and choose one by id. A URL is never accepted from a business.

**Routing settings.** `alert.configure` also takes `webhook` (a granted target id or none), `escalateAfterMinutes` (5 to 10080, or none) and `escalationEmail` (up to 10 addresses). Escalation needs escalation addresses or a webhook.

**Delivery.**
- A new alert queues, in the same commit, the email, an `alert.webhook` job (`alert.opened`) and a delayed `alert.escalate` job due after the window.
- Webhook requests are JSON with `x-ue-delivery-id`, `x-ue-timestamp` and `x-ue-signature: sha256=<HMAC-SHA256 of timestamp + "." + body>`. They carry module, rule, reason, state, times, installation and a console link, and no amounts.
- A non-2xx reply fails the job; the worker retries with backoff and the alert shows the failure after the last attempt. A webhook removed from the route is recorded as skipped; a target that is not configured on the server is refused (`destination_denied`).

**Escalation.** When the check is due, an alert that is still open is marked escalated once and queues the escalation email (subject "Escalated: care alert not acknowledged") and an `alert.escalated` webhook. An alert acknowledged or resolved in time is marked not-needed. Escalation does not acknowledge the alert.

**Console.** Each alert card shows the webhook state and the escalation state (scheduled time, escalated with each channel's state, or not needed). The recipients panel has the webhook choice, the window and the escalation addresses.

**Browser check (5 November 2026).** On a local engine with synthetic alerts: scheduled and escalated alerts display their states, and the recipients panel shows the granted target, the window and the escalation address.

**Not run.** A real webhook receiver or mail provider, a remote engine host, repeated or multi-level escalation, and webhook secret rotation.

## Installation health (pair `ue-health`, local verification)

**Report.** After each cron run, a CONNECTED installation sends `installation.health_reported` (Node `reportUeHealth`, PHP `UeBridge::reportHealth`; the kit's cron output shows it as `ueHealth`).
- It is sent directly, not queued: only the latest snapshot matters, so an outage leaves the last report to turn STALE instead of replaying old ones. A failed send never fails the cron run.
- It carries counts and times only: scheduled jobs (ran, failed, skipped), outbox counts and the oldest waiting event, whether the delivery run stopped with an error, and the last care check, module count and open findings. No records, amounts, names or error text.
- The engine refuses extra fields, other installations, non-kernel sources, negative or fractional counts and bad times. A report older than the stored one is ignored.

**View.** `GET /v1/health?business=…` (staff token with `data.read`) and the console's **Health** section return five separate dimensions and no single overall state. States follow spec 14.2; UNKNOWN, STALE and NOT_CONFIGURED are never shown as HEALTHY.

| Dimension | What it shows today |
|---|---|
| UE service | API (answered), control database (read succeeded), job processing (overdue or dead jobs → DEGRADED; no jobs → UNKNOWN; this measures backlog, not worker liveness), secrets (UNKNOWN, not checked) |
| Provider API | NOT_CONFIGURED: no provider management API adapters exist yet |
| Resources | Each registered connection's last direct check: verified (HEALTHY), failed (UNAVAILABLE), verified more than 24 hours ago (STALE), untested (UNKNOWN). No configuration or secret reference is shown |
| Application | Each installation's latest report: bridge delivery, scheduled jobs and care checks; no report for 90 minutes → STALE; never reported → UNKNOWN |
| Data integrity | UNKNOWN: backups, migrations and checksums are not reported yet |

Operator thresholds go in `configuration.json` `health` (`reportStaleMinutes`, `backlogMinutes`, `careCheckHours`, `jobOverdueMinutes`, `resourceStaleHours`), each range-checked.

**Browser check (5 November 2026).** On a local engine with synthetic reports from two installations, the five cards display, with one installation healthy and one degraded with its reasons.

**Not run.** A real host's cron, PHP 8.1/Linux, a worker heartbeat, provider API checks, and data-integrity reporting.

## Health alerts (pair `ue-health-alerts`, local verification)

- **Incidents.** A stored report whose bridge delivery, scheduled jobs or care checks are DEGRADED, STALE or UNAVAILABLE opens one alert (`kind: "health"`, module `installation-health`, rule named after the first problem, for example `bridge_delivery`). UNKNOWN components (nothing ran yet) open nothing.
- **One alert per incident.** Further reports with problems add nothing. A report without problems marks the alert "healthy again" (`findingState: closed`, with a reason); the alert stays open until a person acknowledges and resolves it.
- **Routing.** Health alerts use the business's existing routing: email (subject "Health alert - <installation> - <rule>"), signed webhook and escalation.
- **Missing reports.** Each stored report schedules a `health.stale` job due after `reportStaleMinutes` (90 by default). If no newer report has arrived and no incident is open, it opens a `report_stale` alert; the next report closes it. The operator worker registers this job.
- **Clock skew.** Installation times (oldest waiting event, last care check) are compared with the report's own `reportedAt`; only the arrival of reports is judged by the engine clock. An installation whose clock is wrong cannot fake or hide a backlog this way.
- **Console.** Health alerts appear under Care alerts as "Installation health · <installation> · <rule>"; the Health section points to an open incident.

**Browser check (5 November 2026).** On a local engine with synthetic reports: one open health alert and one marked healthy again, and the Health card pointing to the open incident.

**Not run.** A real host, a real mail provider or webhook receiver, and an engine worker running on a schedule. One `health.stale` job is stored per report; finished jobs are not pruned yet.

## Installation setup and credential rotation (pair `ue-installations`, local verification)

**Who.** A staff token with `installation.*` (or the specific `installation.register`, `installation.rotate`, `installation.revoke`) for the business. Alert managers (`alert.*`) and installation tokens cannot do this. The console's **Installations** section does all three; `GET /v1/installations?business=…` lists them.

**Register.** The administrator gives an installation ID, a name, the runtime and a token lifetime (1 to 90 days; 90 is the engine's token limit). The reply contains the token and the environment settings (`GROWTH_UE_MODE`, `GROWTH_UE_BUSINESS`, `GROWTH_UE_INSTALLATION`, `GROWTH_UE_TOKEN`; the operator adds `GROWTH_UE_URL`). The console shows them once, in a box the person closes after storing them. Records keep only the token ID and expiry; `ue_tokens` keeps a hash. As with `auth.issue`, the sealed command result keeps the reply so that a retried request returns the same answer instead of a second token.

**Binding.** The token may only send `bridge.event` for that business. Once an installation ID is registered, only its own tokens are accepted for it, and a registered token cannot speak for any other ID. Tokens issued earlier with `auth.issue` still work for unregistered IDs, and the health view marks those installations "not registered".

**Rotate.** A new token is issued. The old one keeps working for 0 to 72 hours (default 24; 0 ends it at once, and an already expired token gets no overlap). A token still in an overlap from an earlier rotation ends immediately.

**Revoke.** A reason is required. Every token of the installation ends, and a revoked installation is not reactivated (register a new ID instead). In the health view it is listed as retired (NOT_CONFIGURED) and no longer counts towards the application state.

**Health.** Each registered installation has a credential component: valid (HEALTHY), under 14 days to expiry (DEGRADED, "rotate it"), expired (UNAVAILABLE). Registered installations that have not reported yet are listed as UNKNOWN.

**Browser check (5 November 2026).** On a local engine: register (settings shown once), rotate with a two-hour overlap (both expiry times shown), revoke (the settings box clears and the health card updates).

**Not run.** A real host using a registered token, and rotation without downtime on a live site.

## Credential expiry reminders (pair `ue-expiry-reminders`, local verification)

- Registering or rotating a token schedules two `installation.expiry` jobs: a reminder 14 days before expiry (at once for a token that lasts 14 days or less) and a check at expiry.
- If that token is still the installation's current one, the job opens a credential alert (`kind: "credential"`, module `installation-credential`, rule `token_expiring` or `token_expired`), routed like every alert: email ("Credential alert - <installation> - <rule>"), webhook and escalation.
- Rotation or revocation marks open credential alerts closed with the reason ("the token was rotated" / "the installation was revoked"); people still acknowledge and resolve them. Checks for a replaced token do nothing. A repeated check raises nothing new.
- The operator worker registers the job (`bin/worker.mjs`).

**Operator note.** The engine worker's own token is also limited to 90 days (`owner.token` or `UE_WORKER_TOKEN_FILE`). Reminders for installation tokens do not cover it; the worker heartbeat below shows its expiry, and the operator must renew it.

## Worker heartbeat (pair `ue-worker-heartbeat`, local verification)

- `bin/worker.mjs` sends `worker.heartbeat` (system business; grant `worker.heartbeat`) about every 30 seconds, with a worker ID (`UE_WORKER_ID`, default `worker-1`) and the job kinds it handles. It logs a warning when its token expires within 14 days; a failed heartbeat is logged and job processing continues.
- Each worker has one record that is overwritten in place (`Store.touch`, a portable upsert): heartbeats add no command or event rows. The upsert is tested on SQLite only; PostgreSQL is not run here.
- The health view's UE service dimension adds two components once any heartbeat exists: **worker** (HEALTHY if a worker beat within `workerStaleMinutes`, default 5; otherwise UNAVAILABLE, "no alert, email or escalation is being sent") and **worker credential** (under 14 days DEGRADED, expired UNAVAILABLE). Before any heartbeat, the dimension says liveness is unknown.
- The public `GET /health` adds `worker` (`alive`, `stopped`, `unknown`) and `workerCredential` (`valid`, `expires-soon`, `expired`), with no names, kinds or times.
- **A stopped worker cannot raise its own alert.** An external uptime monitor must watch `/health` for `worker: "stopped"`; that monitor is not part of this repository.

**Not run.** A real host with an external uptime monitor, PostgreSQL, and a browser check of the two new components (the Health card lists components generically and was checked earlier).

**Not run.** A real mail provider; a reminder for the worker's or staff members' own tokens; a browser check of the credential alert card (its wording follows the health alert card, which was checked).

## What v0.1 proves (pair `ue-bridge`, local verification)

Against a live engine HTTP server on loopback:

1. LOCAL mode runs care checks and queues nothing.
2. In CONNECTED mode the finding and its outbox event commit together, and two simultaneous deliveries send it once.
3. The engine creates one alert for the business owners. Resolving before acknowledging is refused. A person acknowledges, the local finding later closes, and the person then resolves the alert, all with attribution.
4. With the engine stopped, local care continues and the event waits under backoff. With the engine back, it is delivered with the same ID.
5. Re-sending a delivered event changes nothing.
6. Business Beta's installation and manager cannot read, acknowledge or write Business Alpha's alerts or events.
7. `UE_MANAGED` is refused and nothing is sent.
8. Node and PHP write identical outbox rows and classify delivery outcomes identically.
9. A generated PHP client in CONNECTED mode delivers its finding from its cron script over real HTTP (cURL), and a second run sends nothing.

## Not yet done (with the spec's gate)

| Item | Gate | Status |
|---|---|---|
| Browser walk-through of the 22 modules with two staff accounts on a served client | 1 | Not started |
| UE console screen for alerts | 2, 6 | Locally tested and browser checked (local) |
| Email alert channel | 2 | Locally tested against a loopback SMTP server; a real provider is not tested |
| Webhook channel; escalation when an alert is not acknowledged in time | 2 | Locally tested against a loopback receiver; one escalation level; real receivers not tested |
| Installation registration flow and credential rotation in the console | 3 | Locally tested and browser checked, with expiry reminder alerts; not used on a real host; the worker's own token needs operator renewal |
| Health reports from installations (`installation.health_reported`) and the separate health dimensions | 3, 6 | Locally tested, with health alerts, missing-report alerts and a worker heartbeat; provider API and data integrity are shown as not configured / unknown; an external uptime monitor must watch `/health` |
| Served Node kit run of the cron delivery (Node is verified in-process) | 3 | Not run |
| Real hosted PostgreSQL and Cloudflare R2 accounts | 4 | Not run; needs owner credentials |
| Migration manager (inventory, backup, compare, writer fence, switch, retention) and the first synthetic cutover | 5 | Not started |
| Erasure journal replay after a client restore | 5 | Not started for client installations; the engine keeps its own journal |
| Routing policies, bindings UI, connection wizard, provider capability matrix | 6 | Not started |
| Bundles and dependency kinds in the catalog | 7 | Deferred (ADR-8) |
| Supplier receipts to inventory; till to fulfilment | 7 | Open module gaps |
| Packages, payer model, quotas | 8 | Owner decision |
| Proprietary storage research | 9 | Deferred |

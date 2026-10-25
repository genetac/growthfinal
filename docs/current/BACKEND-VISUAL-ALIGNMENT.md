# Growth OS rc40.5 — client delivery and product alignment

Retained current technical review: its unresolved acceptance gates still apply to rc40.7. Dated test counts are historical; consult [VALIDATION.md](VALIDATION.md) for the cleanup verification and current commands.
Date: 24 October 2026. Baseline: dec570928e32c6c5f7bbb457e86993b1825e9027 (rc40.4).

This release repairs the actual Node/PHP delivery path and its admin controls, and makes Node client installation reproducible. It retains rc40.4 security and core API recovery. It preserves rc40.3's confirmed-business research flow, horizontal dossier sections, evidence/connection/launch distinctions and saved-projection repairs. Growth OS remains an owner-private engineering release. The companion JSON retains all 20 audit tasks and their unfinished acceptance gates.

## Client delivery in this release

Node and PHP now save each customer email, business email, owner device and signed Growth OS outcome separately. Provider acceptance, configuration waits, safe retries, permanent failure and unknown acceptance have distinct states. A successful recipient is preserved when another fails. Readiness waits do not consume attempts; definite transient failures back off and stop after five attempts. A saved parent lease and compare-and-swap fence late workers.

Malformed jobs are isolated without blocking healthy work. Private raw bytes remain in a separate quarantine record, outside the listing and settings reader. Future work and live leases are filtered before the batch limit. An interrupted external send becomes unknown; an idempotent outcome retains its original operation key. A provider acceptance followed by failed database persistence never causes an automatic resend.

`/delivery-review.html` is the same readable surface in Node and PHP. Jobs start collapsed, with an attention filter and per-recipient status. Retrying one recipient or marking it reviewed requires a note and saves a private audit record. Legacy sends without receipts can be acknowledged without enabling whole-job replay. Acknowledgement does not assert delivery. Node links this page from the orders hub; PHP adds an authorized admin entry point. Admin mutations require existing order permission and bounded 4 KiB JSON input. This is not a rewrite of every client API boundary.

The Node kit ships a real `package-lock.json` and a shell-free `npm ci` launcher. Bun is no longer required. Node includes `npm run outbox:drain` for a one-shot drain from the full installed client folder; PHP provides `php almachaab-app/cron.php outbox`. Configure an actual host schedule and preserve the original private environment and key. NextAuth's unused optional email-sign-in peer is kept separate from the website SMTP adapter by the `growthos-smtp` npm alias to Nodemailer 10.2.1. Existing credentials/social sign-in remain on NextAuth 4.24.15. SMTP requires certificate-verified TLS and stores the accepted Message-ID. Sharp is pinned to 0.35.5. The client audit snapshot is 10 affected package entries (six high, four moderate), down from 12 (eight high, four moderate); unresolved dependencies remain a launch gate.

Adapter 3 packages are built from the unchanged, checksum-pinned growth1 imports. Growth2 archives remain historical; downloads and generated projects select growth3. Original source release 1.12.0-rc.15 is provenance, not a claim that the imported client is newly launch-approved. Overridden and removed files are recorded explicitly. No environment, customer database, SMTP fixture keys or provider credentials are distributed.

## Current verification

- Core Growth OS regression: **723 passed, zero failed, two missing historical fixtures skipped**. TypeScript and 2,171-column schema conformance pass. No new migration is required.
- Cold Linux Node client install: **937 packages**, actual TypeScript/Next standalone production build passes. Native Sharp resize/WebP encode passes.
- Actual Node/Prisma and PHP/PDO SQLite outboxes pass controlled partial/retry/crash/fault/concurrency/legacy/queue tests. PHP runs as PHP 8.5.10 WebAssembly here; native Getspace and Docker remain unverified.
- Actual Nodemailer runs against a synthetic certificate-verified TLS SMTP endpoint: accepted DATA/lost QUIT, unknown acceptance, rejection and no-plaintext-credentials cases pass. PHP SMTP runs against a controlled stream boundary; that does not certify native TLS or a real mailbox.
- The shared admin script passes a controlled DOM interaction test: read-only load, collapsed jobs, plain statuses, escaped text, note enforcement, recipient selection and denied-permission controls. This is separate from real-browser and accessibility acceptance.

The companion JSON contains exact runtime boundaries and all 20 audit statuses. Full hosted schedules, live mail/push, real client browser journeys, Windows, backups/restores, payment/AI budgets and public SaaS acceptance remain open.

## Retained core backend facts and visible behavior

| Backend condition | Product behavior |
| --- | --- |
| A host has no configured identity provider | Workspace access is denied; hosted traffic cannot fall back to the local owner. |
| Explicit local mode and a loopback request | Opening the app initializes an origin-bound HttpOnly session capability. The launcher supplies a fresh server key. |
| Foreign Origin, hostile Host or unsupported workspace body type | The Worker rejects the action before application routing and returns a short error. |
| A signed API mutation produces a known result | Its response and durable audit intent commit atomically. An audit-delivery failure cannot replace the successful result. |
| A completed operation key is repeated | The original response replays without executing the business handler again. |
| An expired acceptance never started execution | A new fenced holder may safely start it once. |
| A worker may already have committed an effect | The operation becomes review-needed. It cannot be automatically re-executed until its business/provider outcome is reconciled. |
| Audit or webhook fanout remains undelivered | Settings → Integration recovery shows delivery debt and a Retry saved receipts button. That action advances saved receipts. |
| A receipt worker repeatedly fails or is interrupted | Attempts include interrupted claims. Backoff ends at five attempts; exhausted debt stays visible for explicit retry. |
| Healthy work is still running | It is excluded from the interrupted-operation alert. Totals remain accurate beyond the 50-row detail window. |
| Stripe notifications share a second or arrive in reverse order | A workspace lease precedes retrieval of the current subscription. A fenced batch projects that provider state; timestamps remain metadata. |
| An AI route changes credential destination | Named providers require official endpoints, endpoint changes require key re-entry, and redirects are blocked. |
| An arbitrary hosted AI gateway lacks isolated public egress | Save/use is denied with setup guidance. Local Ollama is available only through explicit local loopback mode. |

The recovery panel uses a small, permission-checked server projection rather than loading all credentials or webhook history. Owners/admins can retry receipt delivery; read-only users do not receive operational controls.

## Input and identity contracts

The shared reader counts arriving bytes, applies one deadline to the complete stream, cancels overflow/disconnection and rejects invalid UTF-8 text. Limits: signed API 256 KiB; workspace JSON 512 KiB; two multipart routes 8 MiB; Stripe webhook 1,000,000 bytes; client-project command 8,000 bytes. These do not certify every public/capability endpoint or replace shared abuse admission.

Local launch explicitly enables loopback mode. Hosted Sites require GROWTH_OS_DEPLOYMENT_MODE=sites and the platform subject/email headers. Other Cloudflare deployments require Access verification. Sites service bypass tokens provide no visitor identity. Public signed API/capability routes keep their own authorization protocol and have workspace identity headers stripped.

An optional deployment-owner bridge preserves the existing owner-private Site's legacy workspace for one explicitly configured verified owner. Leave both bridge variables unset in a general multi-user deployment. A stable-subject membership lifecycle, actual two-user sign-in matrix and independent security review remain public-release gates.

## Dependencies and migration

Pinned root inputs now use Next 16.4.3, React/React DOM/React Server DOM 19.2.8 and Vite 8.3.5. A clean Linux install passes. The audit snapshot falls from 26 affected package entries (one critical) to 20 (zero critical, 13 high, six moderate, one low). Remaining dependency reachability/repair decisions are unresolved. Counts are not exploit counts and do not certify separate Node client kits.

0075_api_recovery.sql adds API idempotency lease fields, a workspace index and the receipt outbox. The prior 73 migration files remain unchanged. Fresh local D1 and preservation through upgrade are tested. Use normal migrations; never mark them applied manually or delete a database to fix an upgrade.

Runtime environment files, including .dev.vars, are excluded from source tracking and release packaging. Preview rows, databases, session keys and provider credentials are excluded.

## Retained rc40.4 verification

The downloadable release report records final regression, typecheck, Linux install, Worker build, schema and migration outcomes. Regressions cover audit outages, atomic receipt rollback, unknown effects, pre-execution recovery, concurrent retry, typed validation, interrupted last attempts, bounded streams, session/Origin admission, hosted identity, recovery totals/scope, AI destinations/redirects and same-second Stripe reconciliation.

A failed private publication exposed a Worker-global randomness bug in the new session helper. Randomness now initializes inside request handling. An actual workerd startup regression verifies this module, including its local fallback; the corrected publication result is recorded in the release report.

Real-browser checks use isolated synthetic records. Settings save succeeds through the session boundary. The review panel explains the unknown outcome and retains its key. Clicking Retry saved receipts produces one audit receipt, completes delivery, retains the unrelated operation in review and leaves scan/usage totals at zero. This is not live Alma Chaab, Maps, SMTP, payment or production-load certification.

## Remaining implementation order

1. Resolve remaining dependency advisories and qualify Windows/root/client installations.
2. Qualify the repaired recipient outboxes with live providers, native PHP/Getspace, Render/Docker and actual scheduled draining.
3. Add provider/business-specific reconciliation of ambiguous effects and complete billing replacement/refund/drift handling.
4. Enforce AI monetary budgets; complete tenant lifecycle, arbitrary-egress, rate/admission and retention controls.
5. Complete generic branding/locale, generated public journeys, capability classification and independently attested releases.
6. Qualify complete restore, hosted scheduling, live providers/payment, multi-tenant browser behavior and production soak/scale.

Growth OS remains the priority. Scout metadata is synchronized; Scout polishing and the separate Voice app remain deferred. Updated Node/PHP adapter 3 kits remain staging backbones. Their live delivery, generic branding and generated public-journey acceptance remain required before customer launch.

## Local install and run

Extract into a new folder. Open the inner directory containing package.json and package-lock.json. Preserve the old installation, database, uploads and encryption key; do not reset existing data.

Run each command separately in regular PowerShell:

~~~powershell
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run doctor
npm.cmd run local:start
~~~

Keep the launch terminal open and use its printed URL. The launcher starts the app and standalone collector, applies local migrations and initializes the session capability. Scout and Google Places remain optional. Complete source consent when requested and confirm the exact business before research continues. A hosted app needs its own isolated HTTPS collector; it cannot use a visitor's localhost collector.

Maintainer checks: npm.cmd run typecheck; node tests/run-all-tests.cjs; npm.cmd run test:d1; npm.cmd run verify:schema. Controlled tests do not replace a real discovery/research journey in the intended runtime.

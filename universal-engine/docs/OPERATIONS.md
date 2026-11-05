# Operator and integration notes

## Private state

`operator init` creates a dedicated SQLite database, a data encryption key and a separate journal key, private configuration, an erasure journal and a one-day owner token. Files containing keys and credentials use mode 0600; state directories use 0700. POSIX checks do not establish equivalent Windows permissions. The source ZIP contains no real state, keys, databases or tokens.

The data encryption covers payloads, secret values, grants, command receipts, event bodies and job bodies. IDs, tenant/business/type metadata, times, token hashes and routing-related metadata remain visible to a database operator. Local and R2 asset payloads are encrypted by the asset service. This is not a claim that every byte or every external provider is encrypted by this engine.

`operator issue-owner STATE_DIR NEW_TOKEN_FILE` is an offline administrator recovery action for someone who already possesses the private state and keys. Treat that filesystem access as administrative authority. Use `auth.issue` to delegate smaller action/business scopes; delegates cannot exceed their issuer. Never give a shared owner credential to client staff or agents. Rotate/revoke provider credentials at their provider and register replacement secret references; production encryption-key rotation remains an independent acceptance item.

## HTTP and browser console

The server binds to loopback by default. For a real host use a reviewed TLS reverse proxy and explicit origin settings. Remote binding requires `UE_ALLOW_REMOTE=explicitly-configured-behind-TLS`. This acknowledges configuration; it does not configure TLS, SSO, rate limiting at the edge or a host identity system. Integrate the existing Growthfinal sign-in and role model through the server-only example instead of exposing raw store handles or provider secrets.

The console is an operator/reviewer interface. It shows 61 historical scopes plus 22 expansion candidates, with their actual declared status. Saving a proposed selection does not install code. Record identity before normal data intake. Evidence carries classification, subject, time window, unit and method. Generated and estimated values cannot become verified health observations.

Public endpoints are `/health` and static console files. Authenticated reads include `/v1/catalog`, `/v1/entity`, `/v1/entities`, `/v1/audit`, `/v1/care`, `/v1/context`, `/v1/usage`, `/v1/export` and `/v1/backup`. Writes use `/v1/command` with `business`, `operation`, stable `key` and typed `input`. Assets use `/v1/assets`; download responses force attachment to avoid serving uploaded active HTML.

Supported command families are data, relations, workflows, care, catalog selection, connection registration/probes, resource registration, explicit bindings, usage, prompts, call allowances, inference, record erasure, secret provisioning and credential issuance/revocation. See `src/http.mjs` for the exact allowlist; arbitrary SQL and arbitrary remote execution are unavailable. Query filters apply to a bounded page and say so explicitly. Exports and scans report bounds/truncation.

## Providers and resource bindings

Provider configuration never goes directly to the browser as privileged credentials. `SecretVault` is server-only. PostgreSQL probes are limited to operator-allowlisted hosts with pinned resolved addresses and verified TLS; R2 uses the account-specific endpoint. Private and metadata IP addresses and redirects are denied by the network policy. A loopback HTTP option exists only for explicit local protocol tests.

The R2 bucket HEAD probe verifies bucket access only. It reports supported operations separately from the operation actually checked. It does not prove write/delete permission, billing visibility or account-wide discovery. Run `examples/r2-roundtrip.mjs` only with an explicitly authorized isolated private bucket and inspect actual permissions and costs. No roundtrip was run against a real account for this delivery.

`examples/postgres-schema.mjs` applies the dedicated `ue_` schema with migration credentials. Use separate non-superuser/non-BYPASSRLS application credentials with required table grants. The core's Postgres driver is distinct from a generic customer-database probe. Do not attach the schema to a customer's existing database without namespace, role, ownership and migration review. Dedicated hosting acceptance, pool limits, native multi-process contention and restore remain separate checks.

A binding chooses an explicit same-business resource. Resources, their ownership and their tested connection state remain visible. Bindings do not automatically move existing data. There is no automatic fallback write to another independent database. Provisioning, billing APIs, private-network agents and multi-region replication are not enabled.

## Application-bound paths

`Applications` consumes actual bindings. For relational records it accepts only the operator-prepared primary resource configured by `primaryResourceId`; another resource is blocked with `migration_required`. This is not an arbitrary per-application database migration or dynamic customer-schema API. The operator must verify that the configured resource corresponds to the actual core database profile.

For assets the application obtains the selected verified connection's real object adapter. The stored metadata includes binding/resource/version identity, and a read through another storage binding is rejected. The local API also has an explicit default local object store. Asset uploads use immutable keys and reconcile retries; a failure between object storage and metadata commit can leave an encrypted orphan that needs reviewed cleanup. No cross-store atomic transaction is claimed.

The two-application test performs an actual embedded-PostgreSQL CRM write and an encrypted object roundtrip through a loopback S3/R2 protocol fixture, under one business identity. The real Growthfinal host, real R2 account and hosted PostgreSQL remain separate acceptance work.

## Queue, collectors and notifications

Business changes and jobs commit together. Workers claim matching jobs using compare-and-set leases and fences. Delivery is at least once; consumers and remote receivers must reconcile stable job IDs. Default HTTP timeouts are below the default lease duration; workloads exceeding it need a reviewed lease/heartbeat policy. Expired workers cannot acknowledge another worker's lease. An uncertain remote outcome is retained as `uncertain`, not silently retried as a new effect.

`HTTPChecks` performs one explicitly permitted request and records an HTTP-status observation. It does not verify a booking, a payment or customer service. The default worker does not fetch arbitrary URLs. `Notifications` requires configured target endpoints and signing secrets. HTTP 2xx confirms receiver acceptance; a separate authorized acknowledgment records a person/agent response. There is no implicit email/SMS campaign, staffed response or provider purchase.

## Privacy, journal, backup and restore

The new core supports independently approved erasure of selected contact/intake/document/evidence/proposal/relationship records and checks declared references. It does not discover every personal fact in free text, erase financial/legal records without policy, delete all provider copies or implement a complete data-subject request. Asset erasure needs its own object reconciliation and retention workflow and is excluded from the core record-erasure request. The original module kit retains its own separate privacy implementation and journal.

The journal is encrypted, signed, chained, separately persisted and fsynced before database erasure commits. An incomplete/corrupt or stale journal fails closed. A process death after intent persistence can be reconciled by `maintenance.recover(tenant)` before serving requests. The current engine deployment profile is single host with one authoritative service; independent writers must use the same protocol. Offsite replication and a trusted latest journal head must be provided and tested operationally.

`operator backup STATE_DIR OUTPUT` creates an encrypted logical database snapshot and a signed erasure sidecar. Preserve the latest journal separately; a sidecar made at backup time is not necessarily current later. Objects, external providers and key custody require their own backup plans. No automatic offsite upload occurs.

`Maintenance.restore` accepts an empty destination tenant, the current signed erasure history and an operator-provided trusted minimum sequence. It applies erasures before the restored database becomes usable, revokes copied tokens, disables copied bindings and connections, and prevents automatic replay of old jobs. The default destination stays staged. Restore requires the appropriate old data keys; do not discard them while backups still need them.

Stop or drain workers and reconcile uncertain remote outcomes before cutover. Source freeze refuses currently live job leases and prevents new claims; expired workers still require external idempotency and reconciliation. An exhausted/dead job is not proof that a remote service did nothing.

`examples/stage-migration.mjs` freezes source writes and restores into an already prepared target database. It does not change the actual Growthfinal host's routing. Verify counts, relationships, required files, business calculations and service operation before a separately approved cutover. Do not reopen the source after target writes; reverse movement needs a tested reconciliation strategy. Activation records an operator-supplied independent review reference; its authenticity must be checked separately. No such review is bundled.

## Model and calculation limits

The local extractive model does not call an external provider. Other model adapters require operator configuration. Retrieval is bounded lexical matching, not a vector database. Outputs are suggestions with citations and source fingerprints; citation validity does not prove factual correctness. A call allowance counts reserved inference attempts, not verified token prices or monetary spending. Uncertain calls keep their allowance and cannot be silently repeated.

The C01–C20 functions are reused from the supplied kit and replay the same fixed examples and edge cases. They provide bounded arithmetic, not current tax law, licensed rates, full accounting, financial advice or certification. Input provenance, jurisdiction and domain review remain required.

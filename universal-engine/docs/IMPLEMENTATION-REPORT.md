# Universal Engine implementation report

Delivery: **0.1.0-review**, finalized for review 5 November 2026. This is a separate runnable implementation beside the original expansion kit. It is not an approval of the full Growthfinal product or every historical proposal in the supplied plan.

## Result and scope

The new engine is code, not just provider cards or empty framework folders. It implements scoped records and schemas; confirmed business identity; access tokens and bounded delegation; encrypted payloads; optimistic revisions and private command fingerprints; transactional event/job enqueueing; independent workflow approval; evidence and care verification; database and object adapters; application-bound paths; local search and model interfaces; calculations; telemetry; and bounded recovery/migration controls.

The exact original kit is preserved in `expansion-kit/` and as `plans/ORIGINAL-EXPANSION.zip`. Its 22 finite manual workflows remain separate. `integration/expansion-bridge.mjs` forwards actor-scoped operations to that kit without duplicating its records; each side retains its own transaction. The bridge checks all 22 workflow entry points and recovers repeated writes through stable kit command keys. It does not port those workflows to PostgreSQL or synchronize all business events automatically.

The complete supplied Markdown is preserved unchanged at `plans/UNIVERSAL-ENGINE-PLAN.md`. The 61 original areas, 38 engine cards and historical implementation directions remain available to the reviewer. The 83 catalog entries are scope references and finite candidates; selecting one stores a proposal and does not install or qualify an application.

## Implemented framework responsibilities

| Area                            | Concrete code and behavior                                                                                                                                                                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core, data and relationships    | `core.mjs`, `data.mjs`, `engine.mjs`: JSON bounds, typed record contracts, tenant/business identity, same-business references, schema registration, explicit data ownership boundary and no raw public SQL.                                                                                       |
| API and contracts               | `http.mjs`, `client.mjs`, public `.d.mts` contracts and a local console: authenticated reads/commands, origin policy, payload bounds, safe errors, SDK and downloadable private assets. JavaScript implements the runtime; TypeScript declarations and contract fixtures are compiled separately. |
| Store, query and indexes        | `store.mjs`: real SQLite and `pg` drivers, atomic batches, revisions, tenant policies, ordinary relational metadata indexes and bounded page filters. No custom query optimizer or transparent arbitrary storage interchangeability is claimed.                                                   |
| Events and jobs                 | Data, command receipt, metadata event and job commit together. Worker claims use leases and fences; dead and uncertain states are explicit. External effects still require receiver idempotency/reconciliation.                                                                                   |
| Workflows                       | Definitions, version-bound runs, proposals, approval by a different authenticated actor, execution and evidence-age checks. A different actor ID is a software rule, not proof of a different human or an independent code audit.                                                                 |
| Evidence and care               | Subject/unit/freshness checks, unknown states, findings, rechecks and independent post-change closure. A local recorded-evidence worker, explicit HTTP-status collector, signed webhook notifier and separate receiver/person acknowledgment are available.                                       |
| Providers and application paths | Actual PostgreSQL probing and R2 SigV4/object code. Resources retain ownership and capabilities. The prepared primary relational binding is enforced; another database requires migration. Assets instantiate the selected real object adapter and retain binding identity.                       |
| Intelligence, search and cache  | Scoped bounded lexical retrieval, source revisions/hashes, prompt versions, local extractive model, configured JSON model adapter, durable call allowance, uncertain outcome handling and scoped TTL/LRU cache. No semantic vector database or verified monetary AI budget is claimed.            |
| Analytics                       | Reused C01–C20 exact arithmetic and calendar functions with reference-vector regression checks. Usage totals separate measured, estimated and provider-invoice values, units and currencies. No legal tax-rule source or statutory accounting service is bundled.                                 |
| Observability and recovery      | Bounded operational telemetry, durable business event history, separately persisted encrypted erasure journal, reviewed record erasure, encrypted logical snapshots, source write freeze, staged cross-store restore, old-token revocation and disabled old job replay/bindings.                  |

`review/SCOPE-COVERAGE.json` maps all 16 named UE responsibilities to source files. `review/ENGINE-CROSSWALK.json` maps all 38 business cards and explicitly records that their full business capabilities and current host acceptance are not complete.

## Recorded checks

| Check                                                 | Result                                           | Evidence                                                  |
| ----------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------- |
| Original expansion kit                                | 184 passed; 0 failures; 0 skipped                | `review/EXPANSION-TESTS.tap`                              |
| New engine and bridges                                | 57 passed; 0 failures; 0 skipped                 | `review/ENGINE-TESTS.tap`                                 |
| Public TypeScript contracts                           | Passed                                           | `review/TYPECHECK.log`                                    |
| Local browser console                                 | Six checks passed on Chromium 153.0.8010.0       | `review/BROWSER-RESULT.json`                             |
| Synthetic end-to-end demonstration                    | Work done; independently verified finding closed | `review/DEMO-RESULT.json`                                 |
| Independent agent / real host / live cloud acceptance | Pending                                          | `docs/REVIEWER-HANDOFF.md`                                |

The generic workflow executor records a permitted local state transition and its evidence/approval history. It does not perform an arbitrary website repair, charge a payment or carry out a physical service. Those effects need a specifically implemented and authorized module/adapter; the bundled end-to-end demonstration is explicitly synthetic.

## Verification evidence

See `review/TEST-RESULTS.json`, `review/ARTIFACT-VERIFICATION.json`, `review/RUNTIME-METADATA.json`, raw TAP files, `review/TYPECHECK.log`, `review/BROWSER-RESULT.json` and `review/DEMO-RESULT.json` for the recorded results. The source and distribution fingerprints accompany this report. A separate archive extraction with a clean pinned dependency installation reproduced the suites, contract checks, demo and browser checks. The original kit and new engine suites are reported separately; the new suite includes 22 bridge checks and replayed calculation-vector tests, so test counts are not counts of independent business features.

The local PostgreSQL checks use PostgreSQL 18.6 in PGlite 0.5.15, through a local socket server and the real `pg` driver. They exercise SQL transactions, scoped policies, limited session authorization, role checks and a SQLite-to-PostgreSQL staged restore. PGlite is an embedded engine with a different concurrency model; it does not establish native hosted PostgreSQL authentication, TLS, pool capacity or multi-process reliability.

The R2 checks verify AWS's published GET-range signature vector and perform real HTTP object operations against an isolated loopback protocol fixture. No real R2 account was connected. Notification tests send only to a local receiver. The browser checks use Chromium 153 against the local console and check actual data/selection persistence, inert untrusted text, absence of stored credentials and the 390px layout; they do not certify the real Growthfinal host or full accessibility.

## Boundaries the next reviewer must resolve

1. **Existing host:** no changes were pushed, merged or deployed to Growthfinal. Inspect its exact current branch, active work, kernel/roles, generators and frontend before registering the engine or either bridge. The example host hooks are not completed registration.
2. **Business modules:** this delivery does not create 61 complete host applications or 38 complete connected enterprise systems. The existing 22 workflows retain their finite documented scope. Their connected providers, country rules and full exception models remain separate work.
3. **Live services:** real hosted PostgreSQL/R2/model/provider accounts, actual permissions/costs, native runtime capacity, real alert destinations and staffed response have not been accepted. The code exposes only specifically implemented operations; the original provider descriptors do not become integrations.
4. **Identity and operations:** the console uses private service tokens. Actual host sign-in, SSO/MFA, production key rotation/custody, hardened multi-user operations, edge abuse controls and operational ownership require review. Tenant-isolated database access trusts server-controlled context; database credentials must never be given to browser users.
5. **Privacy and recovery:** the core erases selected declared records and checks declared references. It does not find every personal fact in free text or complete an organization-wide/provider-wide erasure. Asset and full-service backup/retention, current offsite journal replication, lost-host recovery and key retention require real operational proof. Immutable asset storage and metadata are not a distributed atomic transaction; encrypted orphan cleanup needs review.
6. **Routing and migration:** the primary database profile is explicit. Changing an application to another independent database is blocked until a real reviewed migration. A staged restore does not switch the real host's traffic. After target writes, pointing back to the old database is unsafe without reconciliation. Operator-supplied approval references must be checked for authenticity.
7. **Scope and specialist decisions:** forecasts, evidence labels, source rights, financial/legal rules, client agreements, consent and care prices need appropriate human/domain approval. The historical €2,490/€2,499 offer is not expanded by this code.
8. **Other environments:** Windows, PHP, Cloudflare Workers, live CI and container deployments remain unverified. The included templates and source-only bridges are not evidence that those environments passed.

## Handoff and independent decision

Read the full supplied plan, this report, the source/engine crosswalks and code. Reproduce the checks and inspect the current repository and target environment before implementing a host integration. `docs/REVIEWER-HANDOFF.md` provides the detailed review protocol. Default `release:check` remains blocked; no real independent approval receipts are bundled.

**Everything remains provisional. Another independent agent must review and re-verify the code, recommendations, assumptions and evidence. Required human, client and specialist approvals remain separate. No final or production approval is claimed.**

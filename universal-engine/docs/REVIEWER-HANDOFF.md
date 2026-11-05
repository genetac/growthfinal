# Independent reviewer handoff

This delivery is provisional. The implementing agent has not provided independent approval of its own work. Read the final notice in `plans/UNIVERSAL-ENGINE-PLAN.md`; review every changed code path against the exact current host, client scope and environment before deployment.

## Evidence and reading order

1. `IMPLEMENTATION-REPORT.md`, `review/TEST-RESULTS.json`, `review/SCOPE-COVERAGE.json` and the raw test logs distinguish actual checks from unverified acceptance.
2. `plans/UNIVERSAL-ENGINE-PLAN.md` contains the full supplied explanation, original master plan, 61-area runbook, proposed calculation contracts, delivery tickets and historical UE discussion. Resolve older contradictory proposals using the explicit corrections and real current evidence.
3. `review/SOURCE-INPUTS.json` records original input hashes. `review/DISTRIBUTION.sha256` identifies the delivered files. `plans/ORIGINAL-EXPANSION.zip` preserves the exact submitted archive; `expansion-kit/` is its separate unchanged source tree.
4. `universal-engine/src/` is the new code. `integration/expansion-bridge.mjs` is the bounded bridge to the kit; `integration/growthfinal-host.example.mjs` requires actual authenticated host hooks and is not registered in the live host.

## Reproduce

```sh
npm run setup
npm test
npm run typecheck
npm run verify
npm run demo
npm run release:check
```

The last command should remain blocked without independently verified evidence. The default tests do not contact real cloud, model, payment or messaging accounts. Browser checks, when supported, run separately as documented in the report. Container and CI configurations are included for inspection; do not infer that they have executed.

## Audit focus

- **Tenant and actor boundaries:** review every engine, API, provider, cache, search, backup, bridge, worker and error path. Raw stores and vaults are trusted server internals. The HTTP API must never expose their raw SQL or unscoped methods.
- **Concurrency and retry:** test both drivers, repeated/conflicting command keys, per-tenant serialization, role revocation, foreign references, overlapping edits, job expiry, old-worker completion, model call claims, remote uncertainty and crash windows. PGlite tests do not establish native hosted PostgreSQL multi-process behavior.
- **Evidence and verification:** verify subject/unit/time/classification consistency, stale and missing inputs, independent actor approvals, post-change checks and reopening. A website HTTP status cannot certify a booking/payment journey.
- **Privacy and recovery:** review the erasure protocol and independent journal, partial writes and trailing damage, stale history, source/destination fencing, old token revocation, dependencies, retention and metadata. The core's bounded record erasure is not complete data-subject erasure across free text, backups, the kit and providers. Validate offsite latest-history custody and actual object/service recovery.
- **Provider network behavior:** test R2 against a real private sandbox bucket and verify required scopes, conditional writes, errors, deletion and costs. Test PostgreSQL with real least-privilege hosted roles/TLS, deny private destinations, inspect pinned DNS handling, and review connection/secret lifecycle. No account-wide discovery or provisioning is implemented.
- **Intelligence:** inspect prompt/source injection boundaries, lexical scan bounds, citations, immutable source fingerprints, call allowances, concurrent retries and uncertain calls. The allowance counts calls, not verified token cost; local output and model suggestions are never verified facts automatically.
- **Host integration:** inspect the current Growthfinal branch, actual module kernel, identity/grant system, UI conventions, module registry, generators, Node/PHP/Workers targets and active work. Preserve current domains as authorities. Do not treat the 83 catalog references or 16 framework responsibilities as fully accepted client features.
- **Operations and commercial scope:** review keys/rotation, token expiry, schedules, recipient authorization, alert acknowledgment, staff coverage, resource ownership, cost classification, signed terms and required professional/jurisdiction review.

## Required review output

Record the code/distribution fingerprint, actual repository revision, configuration, test/runtime/provider versions, commands and raw evidence. For each finding list severity, affected path, reproduction, business impact, proposed repair, owner and re-test. Mark each scope approved, approved with explicitly accepted issues, blocked or not reviewed. A reference to a reviewer is not proof of their approval; inspect the underlying record. Documentation approval, source-code approval, host acceptance and production/client acceptance are separate decisions.

**Everything remains subject to another agent's independent review, re-verification, required human/specialist decisions and exact deployment acceptance. No final approval is claimed.**

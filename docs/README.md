# Current documentation

Read [project context](current/PROJECT-CONTEXT.md) first, then select the relevant document below. Versioned filenames do not automatically mean obsolete: the retained runtime, migration and security references still apply to rc40.7. Do not read all reports as an onboarding step.

## Product and current work

- [Root quick start](../README.md), [Windows guide](../WINDOWS_START_HERE.md), [launcher entry](../START-HERE.md)
- [Canonical state and authority](current/CANONICAL-STATE.md)
- [Current release notes](current/RELEASE-NOTES.md)
- [Current intelligence and integrations plan](current/integration-plan-v2/Growth-OS-Unified-Integration-Master-Plan.md)
- [Unified platform plan: Growth OS × Connect × Survibe (review, the engine host built locally on 8 December, and proposed phases I0–I6)](current/UNIFIED-PLATFORM-PLAN.md)
- [Current source reconciliation and ordered implementation tickets](current/integration-plan-v2/execution-readiness.json)
- [Disabled proposed blueprint](current/integration-plan-v2/Growth-OS-Integration-Blueprint.proposed.json) and [112 unexecuted acceptance scenarios](current/integration-plan-v2/Growth-OS-Stress-Test-Specification.json)

## Implemented product and retained reviews

- [Engine, Atlas and Business Case: graph schema, query API and M0–M7 roadmap](current/ENGINE-ATLAS.md)
- [Module journey audit and per-module completion roadmap](current/MODULE-AUDIT.md), [structured audit ledger](current/MODULE-AUDIT.json)
- [Growthfinal ↔ Universal Engine bridge: audit, decisions, protocol and remaining gates](current/UE-BRIDGE.md)
- [Expansion capabilities: native integration record](current/EXPANSION-CAPABILITY-RECORD.md) and the [operator-side Universal Engine component](../universal-engine/README.md)
- [Unified module delivery plan](current/GROWTH-OS-DELIVERY-PLAN.md): verified baseline, module packs, shared primitives and wave order
- [Current module implementation backlog](current/MODULE-IMPLEMENTATION-BACKLOG.md): incomplete areas and suggested build order
- [61-area implementation runbook](current/MODULE-IMPLEMENTATION-RUNBOOK.md): original historical snapshot; check the project context for current progress
- [Detailed 55-module build plan](current/MODULE-BUILD-PLAN.md), [structured build plan](current/MODULE-BUILD-PLAN.json), [paired-test workflow](../tests/README.md)
- [rc40.7 solutions and connection boundaries](current/ALL-IN-ONE-IMPLEMENTATION.md), [generated solutions catalog](current/ALL-IN-ONE-CATALOG.md)
- [Client plans, service requests and export behavior](current/CLIENT-PLAN-RELEASE.md)
- [Current Node/PHP client baseline and delivery choices](current/CLIENT-RUNTIME-RC15-2026-10-23.md)
- [Customer value engine: loyalty, CRM, retention, signed program files](current/ENGAGEMENT-ENGINE.md)
- [CRM and loyalty implementation plan: decisions, baseline and phase gates](current/CRM-LOYALTY-IMPLEMENTATION.md)
- [Newsletter launch checklist and manual bounce handling (both client kits)](current/NEWSLETTER-LAUNCH.md)
- [Running a client installation: privacy, backups, restore, updates, investigations](current/CLIENT-OPERATIONS.md)
- [CRM and loyalty: release check and handover (Phase 12)](current/CRM-LOYALTY-HANDOVER.md)
- [Growth Decisions, the scan archive and the learning loop: plan and decisions](current/GROWTH-DECISIONS-PLAN.md)
- [Latest backend/visual alignment review and open launch gates](current/BACKEND-VISUAL-ALIGNMENT.md)
- [Engine operations, security and migration reference](current/ENGINE-INTEGRITY-RELEASE.md)
- [Current commands, cleanup verification and limitations](current/VALIDATION.md), [welcome/audit verification](current/WELCOME-JOURNEY-VERIFICATION.json), [module/demo/template verification](current/MODULE-EXPLORER-VERIFICATION.json)

## Normative contracts and safeguards

- [Shared Scout/engine lifecycle](../SCOUT_SYSTEM_CONTRACT.md), [current contract changes](../CONTRACT_CHANGELOG.md)
- [Storage/event contracts](../contracts/README.md), [event registry](../contracts/event-registry.md), [event-ledger boundary](../events/README.md)
- [Agency operations](AGENCY_GOD_MODE.md), [sales pipeline](AGENCY_SALES_PIPELINE.md), [order qualification](AGENCY_ORDER_QUALIFICATION.md)
- [Privacy-development requirements](PRIVACY_POLICY.md), [research dataset boundaries](RESEARCH_DATASET_CATALOG.md), [MV3 lifecycle limits](MV3_LIFECYCLE_LIMITATIONS.md)
- [Commercial release policy](../COMMERCIAL-RELEASE-POLICY.md), [third-party notices](../THIRD_PARTY_NOTICES.md)

## Component and test guides

- [Standalone collector](../collector/README.md), [optional public-web service](../scrapling-service/README.md)
- [Scout distribution](../scout/README.md)
- [Shared core](../growth-os-core/README.md), [dashboard boundary](../growth-os-core/apps/dashboard/README.md), [local bridge](../growth-os-core/apps/local-cloud/README.md), [SaaS adapter boundaries](../growth-os-core/packages/saas/README.md)
- [Browser harness](../tests/browser/README.md), [actual client-runtime acceptance](../tests/client-runtime/README.md)

## Evidence: consult only when needed

[SOLUTIONS-VERIFICATION.json](current/SOLUTIONS-VERIFICATION.json) records the rc40.7 feature checks. [CLIENT-PLAN-VERIFICATION.json](current/CLIENT-PLAN-VERIFICATION.json), [BACKEND-VISUAL-ALIGNMENT.json](current/BACKEND-VISUAL-ALIGNMENT.json) and [ENGINE-INTEGRITY-VERIFICATION.json](current/ENGINE-INTEGRITY-VERIFICATION.json) retain their dated scope and open gates. Other retained verification JSON describes specific client, browser or migration observations.

These records are historical evidence, not automatic certification of every later commit. Their old command paths may refer to retired aliases; use the current recursive runner, or retrieve the original file at the report's source revision. Do not rewrite past results to imply a test was executed under a new name.

Superseded Markdown reports and duplicate test aliases were deleted from this tree. Their recovery point is Git commit `89b4e320f6074c55f8762f4aa99d2897df34c29b`; no history/archive directory is part of the current reading list.

# Growth OS — current project context

Updated: 25 October 2026

## Source and purpose

This branch imports the latest saved Growth OS application source available to this conversation, plus the unified integration/intelligence planning revision. The application is `1.0.0-rc.40.7-solutions`, retrieved from Site version 20 at source commit `f34d442760315a215bcbe840cff7f4fd62b39e55`. The application files are retained as that source snapshot; this synchronization adds documentation and planning artifacts rather than implementing the proposed engine.

The source Site remains the existing private Growth OS workspace. Repository backup does not deploy or change its audience. Runtime credentials, production databases, client account bindings, browser sessions and installed dependencies are not transferred by this source snapshot.

The destination is the owner-created private repository `genetac/growthfinal`, on `main`. The older `genetac/GROWTHOSS` repository was rc40.1 when checked and is unchanged by this import. This repository receives the latest saved application snapshot plus current planning/context documents; runtime data and Sites hosting remain separate.

## Product direction and user priorities

The owner is building an agency and eventual SaaS platform for business discovery, website/SEO/GEO auditing, service sales, website delivery and ongoing operations. Alma Chaab, a Lithuanian restaurant, is the first client/pilot. Its facts and design must not be copied into unrelated businesses.

Prioritize standalone Growth OS; polish/derive Scout later. Support useful research without requiring Google billing or the extension. Discovery must show candidates, persist explicit identity confirmation/rejection, then start the authorized research flow. A Wolt link is an ordering platform, not an owned website. Preserve unknown and blocked states.

UI priorities: compact plain-language dossier, horizontal section navigation, minimized detail, optional All view, consistent progress/activity, selected client-specific 90-day scope, useful free reading and clear service ordering. No raw JSON as the default explanation. Settings, links and HTML/JSON exports must work consistently.

Longer-term: self-owned permitted research corpus and deterministic audits; reusable Node/PHP client backbones; business-scoped CRM/messaging/integrations; the owner's inbound AI voice agent; advertising with actual account/budget/measurement controls; later a rights-filtered API and monthly/token plans.

## What rc40.7 documents

- Solution catalog: 61 areas, nine categories and 12 industry starters, with proposed provider choices, scope/dependencies and acceptance boundaries.
- Client plan selection, cart/estimate boundaries, interactive HTML/JSON, saved requests and agency handoff.
- Imported client runtime foundations with explicit support matrices; source availability is not live client verification.
- Encrypted workspace-administrator Sender account-read check. Campaign sends, contact sync, SMS and broader marketing execution are not implemented by that check.
- Prior verification artifacts exist in the source. This repository transfer did not rerun or expand their application certification.

## Authoritative planning documents

1. [Unified master plan v2](integration-plan-v2/Growth-OS-Unified-Integration-Master-Plan.md)
2. [Disabled integration blueprint v2](integration-plan-v2/Growth-OS-Integration-Blueprint.proposed.json)
3. [84 planned stress scenarios](integration-plan-v2/Growth-OS-Stress-Test-Specification.json)

These combine lead intelligence with service delivery and operational workflows. They supersede the earlier planning sequence. The blueprint has eight disabled workflow drafts, seven unbound connection drafts and seven source-policy descriptors. All 84 application scenarios are `not-run`. Artifact integrity checks are separate from application, browser, live-provider and production stress tests.

Optional artifact-only validation, with Python 3 installed:

```text
python docs/current/integration-plan-v2/validate_unified_spec.py
```

## Next implementation sequence

1. Inventory the actual current endpoints/jobs/settings/runtime capabilities and establish a reproducible baseline.
2. Add source/evidence policies, legal-entity/brand/location separation, website roles and durable confirmation/activity.
3. Prove one bounded standalone audit from confirmation to source-linked dossier, including partial results and recovery.
4. Add truthful coverage-aware scores, localized keyword/competitor context, selected lab measurements, ingestion and quality/cost benchmarks.
5. Bind findings, real service prices, approved scope, runtime modules and delivery acceptance in one manifest.
6. Add business-scoped connector ownership, durable effects, budgets, approval revisions, receipts and reconciliation before consequential actions.
7. Pilot enquiry/CRM/staff, Sender, inbound voice/booking and advertising in that order as their gates pass.
8. Expand industry operations, managed service and public API only after rights, data quality, runtime acceptance, costs and support are demonstrated.

## Launch and verification

For supported local use, enter the folder containing `package.json` and the lockfile, then run separately in regular PowerShell:

```powershell
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run local:start
```

Use the printed URL and keep its terminal open. Run `npm.cmd run doctor` for the project's environment checks. Preserve/backup an existing workspace before restoring local data or encryption keys. Provider/live-source/collector availability is a separate prerequisite from app startup.

Do not infer live business results, SEO rankings, keyword volume, backlink completeness, AI visibility or paid-action success from fixtures, generated plans or model guesses. Record actual commits, commands, results, data scope and remaining blockers for new verification.

## GitHub import verification

The rc40.7 import was committed to `main` as `d83fde619a86aeea50abe1ae218c46b9c797462c`. Its complete 1,472-file snapshot was checked through GitHub: paths, file modes and blob hashes matched the prepared source with zero mismatches. That import also contains the v2 planning artifacts and this repository context.

The initial GitHub Actions run `40230692021` reported `startup_failure` before any jobs ran. The API exposed no job logs or check-run diagnosis, so the cause is unresolved. Do not call CI green or claim application tests ran during this import. Inspect the workflow startup failure before relying on this repository's automated gate. The source import and artifact consistency checks are separate from application/runtime certification.

CI run: https://github.com/genetac/growthfinal/actions/runs/40230692021

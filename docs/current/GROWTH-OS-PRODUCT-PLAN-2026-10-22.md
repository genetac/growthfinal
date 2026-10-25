# Growth OS product and implementation plan — 22 October 2026

## Product direction

Growth OS is the primary business research and delivery workspace. A user finds a business, confirms its exact identity, and receives one dossier containing the observed facts, market context, proposals and implementation plan. Scout is a later interface to the same platform. The voice receptionist and client website templates remain later integration workstreams.

The user reports that the local Growth OS collector now finds the target business and captures competitors without paid APIs. Preserve that functioning discovery path while making the information usable. This report does not turn that user observation into an independent live-source certification.

## Audit findings and implemented changes

The previous reading surface rendered most provider and plan objects through one recursive HTML renderer. Large headers, the full search form, Maps, research state and the inline dossier also accumulated vertically. An operator had to scan many paragraphs before reaching a useful record. Provider catalog entries in settings could look connected even when Maps was unconfigured.

This release replaces the primary display with:

- A shared application frame: persistent Businesses / Research / Dossiers navigation, actual pending/running indicators, saved business shortcuts, Settings and AI Router access.
- A compact business overview with observed Google rating/review count, captured comparison count, keyword idea count and one proposed next focus. No synthetic ranking or revenue metric is added.
- Eleven horizontal section bars, all folded initially. Each bar has an icon, short summary, record count and a status label. One section opens at a time; its reading area scrolls independently. Section search and Collected / Plans / Needs data filters reduce navigation effort.
- Specific reading views: contact cards, competitor/rating comparisons, keyword/intent tables, findings and inspected pages, content briefs, strategy steps, integration setup, saved AI versions and source records.
- An automatic single-business confirmation handoff into the dossier. The existing research component stays mounted so accepted jobs continue while the user reads. Area searches keep their confirmation list; confirmed rows can open their own dossier.
- Search and Maps controls that minimize after results arrive. Source controls remain available, including consent and retry. Standalone research routes also use the same dossier view.
- A redesigned settings page using the shared frame. Optional integration descriptions stay collapsed. Included, configured, reachable and verified are separate states; a catalog entry is not a successful connection check.
- A browser request-ID fix discovered during HTTP preview QA. Request generation works when the browser exposes secure random bytes but not `crypto.randomUUID`.

The existing discovery, confirmation, queue, evidence, compiler, planning and export services remain authoritative. No new research framework, customer-data migration, paid provider dependency or Scout flow was introduced for this redesign.

## Dossier structure and contracts

| Section | First-level view | Data source | Status contract |
|---|---|---|---|
| Business & contacts | Identity fields, function-labelled links, public contacts | `presentation.identity`, contacts, registry and observed links | Explicit confirmation is distinct from website ownership |
| Website & technical audit | Findings, measured/unknown scores, inspected pages, technical proposals | Native presentation and master plan | No website means no completed website audit |
| Competitors & local market | Selected business + comparison table, actual ratings/counts, source/date | Area observations and canonical search candidates | Keep distinct branches and all captured ratings; no assumed radius or market completeness |
| Keywords & search intent | Searchable idea table and intent filters | Zero-budget plan, optional source datasets | Fit is a planning heuristic; volume/rankings remain unmeasured without a source |
| Content & website structure | Proposed pages and expandable content briefs | Existing SEO/GEO master plan | A plan is not a published page |
| Authority, citations & backlinks | Research queries, assets and qualification checks | Native authority paths and optional provider records | A research path is not an acquired or verified backlink |
| Growth strategy & priorities | Ordered next steps, workstreams, approval/implementation records | Existing compiler/blueprint/master plan | Proposals remain separate from evidence-bound actions and implementation permission |
| Integrations & measurement | Connection roadmap and guided setup | Native zero-budget/guided setup plans | First-party access and paid datasets remain optional, explicit connections |
| AI reviews & saved plans | Optional AI actions, current/stale saved versions | Existing evidence-bound artifact service | Model outputs are drafts; stale versions remain labelled |
| Sources & verification | Expandable source records, dates, quality and conflicts | Selected claims/resolver/source readiness | No arbitrary executable links or HTML interpretation |
| Research progress & activity | Layer ledger, events and job diagnostics | Existing durable requests/jobs/pipeline | Partial, running, failed and unavailable evidence remain visible |

“Sections contain records” includes proposals and is not a completion percentage. Scan coverage, observed ratings and planning status have different labels. Export retains the complete native dossier packet; the UI does not discard evidence just because a field is folded.

## Architecture to maintain

| Area | Responsibility | Implementation direction |
|---|---|---|
| Collector | Bounded public Maps observation, manual source actions, cancellation | Keep Node/Playwright adapter and dedicated profile; repair selectors from observed failures |
| Discovery service | Durable query, revision, candidate acquisition and source metadata | One standalone API path for business, market and website modes |
| Identity gate | Explicit acceptance/rejection of the exact branch | Server-owned approval; no UI/model shortcut |
| Research jobs | Public collection and native analysis/planning sequence | Existing queue, leases, retries and idempotency |
| Canonical evidence | Claims, conflicts, timestamps, usable evidence and business twin | Existing resolver; model output cannot manufacture measured facts |
| Planning | Strategy, keyword/content/authority/integration proposals | Reuse native compilers; paid measurements enrich rather than gate public planning |
| Reading model | One dossier packet and the same export | Existing `/api/unified-dossier`; pure UI section/comparison projection |
| User interface | Navigation, summary, section state, filters and actions | `app/ui/workspace-frame.tsx`, `app/dossier/dossier-view.tsx`, thin request controller |
| Future Scout | Commercial extension surface and optional browser adapter | Consume the same services/contracts after Growth OS is stable |

Avoid a wholesale backend rewrite while the discovery chain is working. Reorganize code by responsibility when changing that area, with a passing contract check before and after. Retire duplicate front-door flows only after their permissions, saved records and redirects have a proven replacement.

## Implementation sequence

### Phase 1 — usable research workspace (this release)

Deliver the new frame, collapsed dossier structure, explicit section states, purpose-built views, confirmation handoff and truthful settings display. Validate the actual renderer against a dossier produced by the existing API/service chain. Browser-check search state, manual fixture capture, confirmation, background progress, section toggles/filtering, refresh, export and settings.

Acceptance: the first dossier view contains an overview and section bars; no expanded raw object dump. One click opens a research segment. Refresh preserves the current open section/filter. Export does not close the workspace. No new scan, job or paid model call occurs just from reading a section.

### Phase 2 — completeness and source quality

1. Review actual Alma Chaab observations on the user's local installation and record missing fields by source. Use explicit observed/unknown states; do not infer contact ownership, competitors, review text or a search radius.
2. Strengthen business-link classification, source timestamps and branch deduplication only where live observations demonstrate a gap. Preserve the working consent and current-view continuation.
3. Improve the public website crawl for verified domains, structured data, contacts and functional integrations. Make every finding source-linked and show why an expected field was unavailable.
4. Make competitor relevance explicit through category/location evidence and operator review. Add location-backed distance calculations only when reliable coordinates exist; do not turn a bounded ten-row sample into an exhaustive census.
5. Expand keyword/content/local proposals with optional AI on the saved evidence. Keep keyword demand, backlink-index totals and first-party account outcomes separately sourced.
6. Add durable history pagination and accurate workspace-wide counts beyond the current latest-50 index. Keep business-scoped history complete.

Acceptance: a real business can be researched twice without losing provenance, duplicating approval or fabricating missing measurements. Unknown website/paid measurements do not block the public plan. Pending/source actions are obvious in the inbox and dossier.

### Phase 3 — delivery and implementation workspace

1. Consolidate proposal tasks into one approved business plan with accountable steps, dependencies, required account access and verification.
2. Connect the existing content, website, authority and execution tools through the dossier's business scope. Remove orphaned navigation after parity is demonstrated.
3. Turn approved website/backend patterns into reusable integration packs: booking/order/contact flows, CRM, analytics/consent, business-specific structured data, payments where appropriate and the later voice receptionist.
4. Audit the actual Alma Chaab client repository before extracting its backend patterns. This Growth OS UI review is not an audit of that separate client codebase.
5. Improve client-facing report formatting and review/approval flow. Retain a source-linked internal view and a clear commercial deliverables plan.

Acceptance: each implementation item has a source/problem, an approved action, prerequisites, a receipt and a verification step. A saved plan or successful deployment alone does not prove business impact.

### Phase 4 — SaaS operations and commercialization

1. Add tenant-isolated collector sessions and profiles before exposing interactive browser controls in a multi-customer hosted product. The current panel intentionally supports the local workspace owner.
2. Verify worker scheduling, job recovery/cancellation, provider outages, quotas and source-action continuation with real hosted infrastructure.
3. Complete subscription and credit/token metering against one usage ledger: reserve on an authorized job, settle once, and release/refund defined failures. Prevent duplicate charges on retries.
4. Separate internal operator entitlements from customer plans while retaining actual provider cost visibility. Monthly subscriptions and credits can share the same underlying usage accounting.
5. Complete production migration/backup/restore and permissions checks, then address the known broad regression inventory. Historical fixture gaps and legacy release assertions remain visible until resolved.

Acceptance: two customer workspaces cannot see/control each other's browser, business records, credentials or artifacts. Billing is idempotent. Recovery is tested. No “fully certified” release claim is made while known required checks remain failing.

### Phase 5 — derive Scout from stable Growth OS

After Growth OS's core live journeys and SaaS boundaries are stable, adapt the same research/identity/dossier contracts to Scout. Reuse the section metadata and display rules where suitable. Keep extension-only source observation behind an adapter and avoid a second business identity, planning authority or billing ledger.

## Release and validation checklist

- Automated focused checks for discovery, consent transport, approval, canonical evidence, native plans, AI permissions/artifact freshness, migrations and dossier rendering.
- Actual browser checks for collapsed defaults, exclusive expansion, section/keyword filters, navigation, refresh stability, downloads and settings access/status.
- Regression check of the existing broad failure names, not just totals.
- Production build and emitted browser-asset checks.
- Source ZIP with package/lockfile at its root and no secrets, databases, profiles or dependencies.
- Preserve local installation data while updating source. No production client identity or external account is approved by a UI test.

See `GROWTH-OS-WORKSPACE-VERIFICATION-2026-10-22.json` for results and limits. The overview screenshot uses a labelled local UI fixture, not Alma Chaab findings.

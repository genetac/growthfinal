# Package changes

## 0.2.0-review — 4 November 2026

- Audited the prior standalone ZIP, verified its existing checksum manifest and reran its 26 tests before modification.
- Added one independent bound Node entry point per candidate capability and a shared local manual-record prototype for all 22. Records have selected-module gates, validation, scoped storage, idempotency, optimistic revision and pagination. This is partial behavior rather than the complete domain implementation.
- Implemented explicit connection switches and reference links for the 14 candidate-to-candidate pairs in the plan, with management and unlink operations. No external or automatic business-data synchronization occurs.
- Added manual cash scenario inputs with duplicate-economic-event protection and voiding, plus previews for cash, spending, FX, demand baseline and ordinal risk.
- Added a reviewed supplier/demand replenishment proposal and a separate cash/spend-to-care observation proposal. Neither creates orders or performs financial/provider actions.
- Added stale-on-read care check status, stronger input snapshots and resource information at host authorization seams, plus stricter demand-history validation.
- Added a prototype workspace schema marker, a two-worker revision race, a single-database snapshot/restore fixture, all-candidate/all-pair tests, module-specific inspection matrix and an audit/research report.
- Changed blueprint status strings to describe `partial-local-manual-records`. Candidate production-readiness remains false. The care authorization callback still receives the installation ID as its third argument and additionally receives check information as its fourth; the new module bridge uses a resource object.

Open limitations are in [docs/IMPLEMENTATION-STATUS.md](docs/IMPLEMENTATION-STATUS.md) and [docs/AUDIT-AND-RESEARCH.md](docs/AUDIT-AND-RESEARCH.md). No modification, merge, deployment or provider activation was made in Growthfinal.

## 0.1.0-review

Initial source-plan mapping, individual capability contracts, seven foundation and 36 provider descriptors, calculation examples, care workflow, selection review, host seam and offline demos.

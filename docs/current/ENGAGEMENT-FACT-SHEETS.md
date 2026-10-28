# Fact sheets for the four public documents (decision H9)

Facts only, so the owner can write the README, PROVENANCE, architecture and integration documents in their own words. Nothing below is meant to be copied into those documents. Numbers come from the repository as of 28 October 2026.

## README

- Name: working title "growth-engagement" (product name "Kaupa" is a candidate only; no trademark or domain search has been done).
- Does: points, stamp cards, rewards, refunds, expiry, approvals for a single business; one program per unit (points, stamps).
- Does not: cash value, transfers between people, gift cards, tiers and referrals (not built), prize draws.
- Runs as: a TypeScript decision engine without storage code; SQLite store for client kits (Node), PHP 8.1 port on the kit's SQLite file, PostgreSQL store (tests only, no deployment).
- Tests: engine suites 107 tests; golden vectors: 5 ledger scenarios and 143 comparisons in total replayed by PHP.
- Needs: Node 24 for the SQLite adapter; PHP 8.1+ with PDO SQLite and sodium for the PHP kit.
- Status: used inside Growth OS client kits (adapter 4); not deployed to any client; not legally reviewed.

## PROVENANCE

- Origin: written inside the growthfinal repository by an AI assistant working for the owner, from the plan files `PLAN.md` and `DECISIONS.md`; no third-party loyalty code copied.
- Research package `PROVIDERS.zip` is internal only and is not part of this code.
- Overlap check against the research corpus: maximum 2.4% (run during the first slice; rerun before publication).
- Prose of README/architecture/ADRs in the vendored copy is AI-written and marked as a draft. Plan: the owner rewrites the four documents; each rewrite is its own commit under the owner's name; AI drafts join the overlap corpus.
- Code authorship statement: not decided. Needs the lawyer review (H7) before any public ownership claim.
- Dependencies: none at runtime in the core; `node:sqlite` built in; PHP `sodium` for signatures.

## Architecture

- Decide-then-persist: a pure function gets the account as it is and one command and returns a decision; the store writes it once (ADR-002).
- Ledger: append-only entries; lots (when value was earned and when it expires); holds (value set aside for a voucher). Balance = lots; `held` is separate.
- Keys: every award has a deterministic key `earn:<source>:<activity>:<rule>`; the rule version is not part of it (ADR-005).
- Refund after spend: `block` or `carry_debt` per program (ADR-006); what cannot be recovered is raised as an item for a person.
- Concurrency: SQLite `BEGIN IMMEDIATE`; compare-and-set revision on the account; PostgreSQL uses forced row-level security.
- Contacts: one canonical contact per person; accounts belong to contacts, not logins; ambiguous matches go to a review list; merge needs an approval for the exact pair.
- Consent: append-only records per purpose (`loyalty`, `push`, `marketing_email`); the latest decides; checked at send time.
- Retention: reminder at 18 months (consented, once), close and unlink at 24 months, erasure on request.
- Configuration: validated data, signed with Ed25519 in Growth OS, verified offline in the kit with a public key (the kit cannot sign).
- Ports: PHP reproduces the golden vectors (`vectors/ledger-v1.json`, `vectors/policy-v1.json`).

## Integration

- Growth OS: unit registry in `lib/engagement-units.ts`; Module map panel; blueprint drafts per detected business type; owner approval; signed export; table migration `0077_engagement_blueprints`.
- Kit: Node overlay in `client-runtime-adapters/overlays/node`; PHP overlay in `…/overlays/php`; builder `scripts/upgrade-client-kits.py` creates the `growth4` archives.
- Kit input: orders send an activity with `amountMinor` and `eligibleAmountMinor`; the kit decides eligibility (alcohol and tobacco excluded).
- Kit output: voucher codes, balances, items needing a person at `/engagement-review.html`; events `engagement.*.v1` in an outbox.
- Schedules: reconcile every 15 minutes; retention monthly.
- Not integrated: marketing e-mail (blocked until KIT-CRM-2), tiers, referrals, hosted multi-client service.

## ADR "Decision" paragraphs (2–4 sentences each, owner to write)

Facts per ADR are in the files under `vendor/growth-engagement/docs/decisions/`. Additional decision made in growthfinal, not in the vendored ADR set:

- ADR-016 candidate, signed configuration: Ed25519, not HMAC; the kit holds a public key only; per-workspace seed from HKDF over the credential encryption key; the key id is the first 16 hex characters of the SHA-256 of the public key; envelope fields `alg`, `keyId`, `payload`, `payloadSha256`, `signature`; canonical JSON with sorted keys; a version must increase and the blueprint id must match.
- ADR-017 candidate, PHP storage: the PHP kit keeps engine tables in its own SQLite file (no Prisma there); same schema file as Node; vectors replayed in CI.

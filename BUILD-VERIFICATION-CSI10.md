# Growth OS Commercial — CSI-10 Build Verification

## Scope

CSI-10 adds Proposal and Client Report generation and strengthens canonical research execution with observation reuse across duplicate same-mission source requests.

## Source certification

```text
Targeted CSI-10 TypeScript: PASS
CSI-10 deterministic certification: PASS
Alma Chaab canonical research certification: PASS
Unified platform suite: 23 / 23 PASS
New database migration required: NO
```

## Proposal gates

```text
immutable proposal snapshot identity                   PASS
explicit service pricing                              PASS
mixed-currency proposal                               BLOCK
factual opportunity Claim/Evidence lineage            PASS
numeric scenario without assumptions                  BLOCK
scenario represented as guarantee                     BLOCK by policy/boundary
locked price/scope/evidence mutation                  BLOCK
execution/payment approval implied by acceptance      BLOCK by boundary
```

## Client Report gates

```text
OBSERVED / CALCULATED / INFERRED / NOT_MEASURED       PASS
calculated item without formula                       BLOCK
observed/calculated item without Claim/Evidence       BLOCK
NOT_MEASURED carrying numeric value                   BLOCK
missing metric coerced to zero                        BLOCK by contract
causality inferred from simple before/after           BLOCK by boundary
```

## Alma Chaab canonical research gate

```text
all relevant canonical facets planned                 18 / 18 PASS
all first-round facets executed before follow-up      PASS
canonical first-pass network calls                    18
canonical result reuses                               11
canonical homepage network fetches                    1
canonical homepage observation reuse                  PASS
same-mission duplicate request loop                   ELIMINATED
ritual follow-up after complete first pass             NONE
```

The fixture is deterministic and does not depend on live network availability. It uses the real Source Reach and Research Orchestrator contracts with source adapters representing the canonical source families.

## Full dependency-installed application gate

The platform/source certification does not imply the full dependency-installed production gate. That remains:

```text
npm ci
npm run typecheck
npm run lint
npm run build
npm test
```

A fresh `npm ci` attempt was made for CSI-10 but exceeded the execution/transport window. The orphaned process was terminated and partial `node_modules` plus temporary npm cache state were removed. The full dependency-installed gate therefore remains explicitly unclaimed rather than inferred from platform tests.

## Next phase

```text
CSI-11 — Application APIs
```

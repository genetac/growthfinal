# Validation for the engine-integrity release

Run `npm run typecheck`, `npm run lint`, `npm run build` and
`node tests/run-all-tests.cjs`. The recursive battery includes Node, API/D1 and
workerd contracts; the Python public-egress matrix is invoked by its own test.

Run `node scripts/check-schema-conformance.mjs` and
`python3 scripts/verify-client-kits.py` for immutable migrations, writable scan
projection, source checksums, sanitized seeds and repeated first setup.

Actual client tests live in `tests/client-runtime`. They run inside an extracted
kit using its Prisma/SQLite dependencies or PHP with PDO SQLite. Reference kit
success does not certify generated source; generate a fresh client project and
validate its compilation, empty catalog, module guards and staging manifest too.

The dated results and honest verification limits are recorded in
`ENGINE-INTEGRITY-VERIFICATION.json` and `ENGINE-INTEGRITY-RELEASE.md`.
Two absent external historical bootstrap captures are explicitly skipped.
Legacy lint warnings and deferred Scout source-text debt remain visible.
No fixture, compilation or health response certifies production hosting, a
licensed provider account, payment settlement, customer delivery or a restore.

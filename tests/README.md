# Test workflow

The completed baseline is recorded in [baseline-2026-10-27.json](completed/baseline-2026-10-27.json): 220 preserved test files, 797 passes and two skipped historical fixtures in its original run. Those files retain their paths, can still be run and protect current behavior. A previous pass is a historical observation, not proof the current code or a live provider passed.

For meaningful new behavior or fixes, create `tests/pairs/<pair-id>/behavior.test.mjs` and `boundaries.test.mjs` (Node `.js`/`.cjs` equivalents are supported). Register exactly those two paths and an `active` status in [registry.json](pairs/registry.json). Behavior tests exercise the actual useful outcome; boundary tests exercise permissions, invalid input, failure, isolation or recovery appropriate to that change. Avoid a test that merely repeats the implementation.

```text
npm run test:active                         # active new pairs
npm run test:pair -- <pair-id>              # one active or completed pair
npm run test:complete -- <pair-id>          # run, save receipt, mark completed
npm run test:completed                      # recorded baseline and completed pairs
npm run test:regression                     # all registered tests, release/CI
node tests/run-all-tests.cjs --summary      # counts and historical boundary
node tests/run-all-tests.cjs --list         # every regression; no execution
```

Completion requires an actual nonempty passing run. The receipt records original counts, skipped tests, Node version, test-file hashes and the run-log digest; it does not certify a provider or production. Failed, cancelled, all-skipped or concurrently changed runs cannot be marked complete. Previous receipts stay available when a pair is re-run. The registry validates exactly two distinct roles per pair, rejects unregistered tests and verifies preserved source hashes. If an old assertion genuinely needs revision, explicitly review its invariant and update/reopen the baseline with a new dated receipt rather than silently overwriting history.

`npm test`, `node tests/run-all-tests.cjs`, source certification and CI retain the full recursive regression suite, including completed tests. New changes can run a relevant pair first and broaden coverage for their actual risk.

PHP-dependent pairs (`engagement-php`) assemble a scratch kit from the base archive, the tracked overlay and the pinned engine files (`tests/helpers/php-kit.mjs`) and need `php` with PDO SQLite and sodium on the machine; without PHP they fail instead of skipping, because a skipped PHP check would look like a pass. Kit-level contracts that need a full extracted kit live in `tests/client-runtime/`.

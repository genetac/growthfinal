# Test workflow

**Only active work is tested.** Completed tests are retired: they are not kept or re-run. On 27 October 2026 the 218-file baseline (797 passes and 2 skips in its original run) and ten completed pairs were retired at the owner's direction. Their paths, hashes and results remain in [the baseline record](completed/baseline-2026-10-27.json) and the pair receipts in `tests/completed/`. The files are recoverable from Git at the baseline's `retiredFromCommit`. A retired pass is a historical observation, not proof about the current code.

Three security suites are deliberately **retained** and run with active work: the fail-closed authentication checks (`request-auth-policy`, `fail-closed-auth-f02`) and the web-collector SSRF wrapper (`scrapling-security-f06`). The CI security audit requires them.

For each meaningful new behavior or fix, create `tests/pairs/<pair-id>/behavior.test.mjs` and `boundaries.test.mjs`. Register exactly those two paths with `active` status in [registry.json](pairs/registry.json). Behavior tests exercise the useful outcome; boundary tests exercise permissions, invalid input, failure, isolation or recovery.

```text
npm run test:active                  # active pairs + retained security suites (the default)
npm run test:pair -- <pair-id>       # one active pair
npm run test:complete -- <pair-id>   # run it; on success save a receipt, mark completed and delete its files
node tests/run-all-tests.cjs --summary
node tests/run-all-tests.cjs --list  # every test file still present
```

Completion requires a nonempty passing run. The receipt records counts, skips, Node version, test-file hashes and the run-log digest; it does not certify a provider or production. Failed, cancelled, all-skipped or concurrently changed runs cannot be completed. The registry still requires exactly two roles per pair and rejects unregistered test files. `npm test` and CI Gate 7 run active work only.

Support folders (`helpers/`, `fixtures/`, `support/`, `browser/`, `client-runtime/`) are tools, not tests, and stay. Node 24 is the baseline runtime.

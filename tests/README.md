# Test workflow: stages

Tests are grouped in **stages**. Each stage starts counting from 1.

- **Current stage**: [registry.json](pairs/registry.json) has the stage number and its pairs. Every meaningful new behavior or fix gets one pair in `tests/pairs/<pair-id>/`: `behavior.test.mjs` (the useful outcome) and `boundaries.test.mjs` (failure, refusal and edge cases). `.js`/`.cjs` equivalents are supported. Shared fixtures go in `tests/helpers/`.
- **Finished stages**: `tests/archive/stage-N.json` lists every test of that stage: path, SHA-256, state, where it came from (pair and receipt, or the 27 October baseline) and the result of the run that closed the stage. Their files are **kept** (state `run`) and rerun as regression tests.
- **Rule (decision D2, 28 October 2026):** finished tests are kept and rerun; stages still count from 1. A kept test that changes needs a revision recorded in its ledger. Stage 1 was deleted on 28 October 2026 before D2: 28 critical files were restored from Git history (`24c3cb5^`) and are marked `run`; the other rows stay `deleted`, and the runner refuses a new file at their path or with their content — restore the original instead.
- **Receipts**: `tests/completed/` keeps the receipts of completed pairs and the 27 October baseline record, as history.

```text
node tests/run-all-tests.cjs                # the current stage (npm test and CI use this)
npm run test:active                         # current-stage pairs still active
npm run test:pair -- <pair-id>              # one pair
npm run test:complete -- <pair-id>          # run, save receipt, mark completed
npm run test:regression                     # kept tests of finished stages
npm run test:release                        # regression + current stage (release checks)
npm run test:close-stage                    # run the stage with the regression tests, record it, keep the files, open the next stage
node tests/run-all-tests.cjs --summary      # stage, pairs, finished stages and their recorded results
node tests/run-all-tests.cjs --list         # every runnable test file; no execution
```

`test:close-stage` refuses while a pair is still active and records nothing unless the run (stage and regression tests) passes cleanly. `--retire <path>=<reason>` notes a test whose behaviour was deliberately replaced; it is recorded and no longer run. A recorded result is evidence of that run, not proof about the current build or a live provider.

PHP-dependent tests assemble a scratch kit from the base archive, the tracked overlay and the engine files from `engagement/` (`tests/helpers/php-kit.mjs`) and need `php` with PDO SQLite and sodium; without PHP they fail instead of skipping. Kit-level contracts that need a full extracted kit live in `tests/client-runtime/`; they are scripts, not stage tests.

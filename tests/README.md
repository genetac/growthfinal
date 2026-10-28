# Test workflow: stages

Tests are grouped in **stages**. Each stage starts counting from 1.

- **Current stage**: [registry.json](pairs/registry.json) has the stage number and its pairs. Every meaningful new behavior or fix gets one pair in `tests/pairs/<pair-id>/`: `behavior.test.mjs` (the useful outcome) and `boundaries.test.mjs` (failure, refusal and edge cases). `.js`/`.cjs` equivalents are supported. Shared fixtures go in `tests/helpers/`.
- **Finished stages**: `tests/archive/stage-N.json` lists every test of that stage: path, SHA-256, where it came from (pair and receipt, or the 27 October baseline) and the result of the run that closed the stage. The files themselves are **deleted**.
- **Rule: a finished test is never written or run again.** The runner refuses a test file whose path or content matches a deleted one. New behaviour gets new tests.
- **Receipts**: `tests/completed/` keeps the receipts of completed pairs and the 27 October baseline record, as history.

```text
node tests/run-all-tests.cjs                # the current stage (npm test and CI use this)
npm run test:active                         # current-stage pairs still active
npm run test:pair -- <pair-id>              # one pair
npm run test:complete -- <pair-id>          # run, save receipt, mark completed
npm run test:close-stage                    # run the stage once, record it, delete its tests, open the next stage
node tests/run-all-tests.cjs --summary      # stage, pairs, finished stages and their recorded results
node tests/run-all-tests.cjs --list         # every runnable test file; no execution
```

`test:close-stage` refuses while a pair is still active and records and deletes nothing unless the run passes cleanly. `--retire <path>=<reason>` notes a test whose behaviour was deliberately replaced. A recorded result is evidence of that run, not proof about the current build or a live provider. `--archive` and `--all` remain for old commands; finished stages have nothing left to run.

PHP-dependent tests assemble a scratch kit from the base archive, the tracked overlay and the engine files from `engagement/` (`tests/helpers/php-kit.mjs`) and need `php` with PDO SQLite and sodium; without PHP they fail instead of skipping. Kit-level contracts that need a full extracted kit live in `tests/client-runtime/`; they are scripts, not stage tests.

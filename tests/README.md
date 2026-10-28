# Test workflow: stages

Tests are grouped in **stages**. Each stage starts counting from 1, so a new stage of implementation never re-runs hundreds of finished tests by default.

- **Current stage**: [registry.json](pairs/registry.json) has the stage number and its pairs. Every meaningful new behavior or fix gets one pair in `tests/pairs/<pair-id>/`: `behavior.test.mjs` (the useful outcome) and `boundaries.test.mjs` (failure, refusal and edge cases). `.js`/`.cjs` equivalents are supported.
- **Finished stages**: `tests/archive/stage-N.json` lists every test of that stage as done: path, SHA-256, where it came from (pair and receipt, or the 27 October baseline), whether it still runs or was retired (with the reason), and the result of the run that closed the stage. Archived files stay where they are. Editing one is refused by the runner.
- **Receipts**: `tests/completed/` keeps the receipts of completed pairs and the 27 October baseline record, as history.

```text
node tests/run-all-tests.cjs                # current stage only (npm test and CI use this)
npm run test:active                         # current-stage pairs still active
npm run test:pair -- <pair-id>              # one pair
npm run test:complete -- <pair-id>          # run, save receipt, mark completed
npm run test:close-stage                    # run the stage once, archive it, open the next stage
npm run test:archive                        # rerun finished stages
npm run test:regression                     # archive + current stage (release certification)
node tests/run-all-tests.cjs --summary      # stage, pairs, archived stages and their recorded results
node tests/run-all-tests.cjs --list         # every runnable test file; no execution
```

`test:close-stage` refuses while a pair is still active and archives nothing unless the run passes cleanly. `--retire <path>=<reason>` records a test whose behaviour was deliberately replaced instead of running it. A recorded result is evidence of that run, not proof about the current build or a live provider.

PHP-dependent tests assemble a scratch kit from the base archive, the tracked overlay and the engine files from `engagement/` (`tests/helpers/php-kit.mjs`) and need `php` with PDO SQLite and sodium; without PHP they fail instead of skipping, because a skipped PHP check would look like a pass. Kit-level contracts that need a full extracted kit live in `tests/client-runtime/`.

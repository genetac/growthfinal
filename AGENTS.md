# Growth OS repository context

Read `docs/current/PROJECT-CONTEXT.md` and `docs/README.md` before making changes, then read only the relevant subsystem guide. Do not scan/load every historical verification record as onboarding. The current validation commands and results are in `docs/current/VALIDATION.md`.

- Focus on standalone Growth OS. Scout is an optional interface to polish later; Google Places and Scout must not become mandatory research dependencies.
- Keep confirmed business identity, source evidence, selected scope, prices, workflow actions and receipts connected through persisted records.
- Preserve distinctions among observed facts, owner confirmations, inferred suggestions, unavailable evidence, controlled fixtures and live verification.
- `docs/current/integration-plan-v2/` contains proposed work. Its eight workflow examples are disabled; its 112 application stress scenarios have not been executed. Do not describe these plans as implemented functionality.
- Keep Node and PHP support explicit and independently verified. Preserve existing runtime capabilities and client assets.
- Keep credentials, local databases, browser profiles, generated runtime state and dependency directories out of Git. Use documented environment examples and scoped secret storage.
- Run checks appropriate to actual changes and record limitations. Historical test totals must not be reported as new runs.
- A repository synchronization task does not authorize a website deployment, live campaign, message, call or payment. Follow the user's current task authorization.

When code changes, update the project context and relevant implementation/verification records so later sessions can distinguish completed work from the backlog.

Keep documentation current: update existing guides instead of adding build-by-build Markdown reports. Preserve unresolved review findings and live acceptance gates. Run `npm run verify:docs` after changing documentation or test entrypoints. Older version numbers do not make an active regression test obsolete.

## Test organization: stages

Tests are organised in stages, and each stage counts from 1. The current stage is in `tests/pairs/registry.json` (`stage`). For each meaningful new behavior or fix, register one pair under `tests/pairs/<id>/`: a behavior test and a boundary/failure test. `node tests/run-all-tests.cjs` (and `npm test`, CI) runs only the current stage. `npm run test:pair -- <id>` runs one pair; after it actually passes, `npm run test:complete -- <id>` saves a receipt and marks it completed.

When a stage of implementation is finished, `npm run test:close-stage` runs every test of the stage once, records each file with its hash and the result in `tests/archive/stage-N.json`, and opens the next stage with an empty registry. Archived tests are done: they leave everyday runs but stay in place, and `npm run test:archive` (finished stages) or `npm run test:regression` (`--all`, used by release certification) reruns them. Do not edit an archived test; if behaviour it checks is deliberately replaced, record it as retired with the reason when closing the stage, or add an explicit correction to the ledger. Stage 1 (28 October 2026) holds every test written before stages existed, including the 27 October baseline. `tests/README.md` explains the commands.

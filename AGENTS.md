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

## Test organization for new work

The 27 October baseline is recorded in `tests/completed/baseline-2026-10-27.json`; its original files and two historical skips stay intact and runnable. For each meaningful new behavior/fix, register one pair under `tests/pairs/<id>/`: a behavior test and a boundary/failure test. Use `npm run test:active` for active pairs or `npm run test:pair -- <id>` for one pair. After a pair actually passes, `npm run test:complete -- <id>` runs it and preserves a dated receipt before marking it completed. A completed record is historical evidence, not proof about the current build or a live provider.

`node tests/run-all-tests.cjs` and `npm run test:regression` still run every registered historical and new regression, including nested files, for release/CI and when appropriate to a change. Do not weaken or silently delete them. If a historical assertion must change, review its invariant and explicitly revise the recorded baseline rather than silently overwriting it. `tests/README.md` explains the commands and registry.

# Independent package tests

`node --test` runs every retained and new test in this package. `test/pairs/` groups each behavior change with boundary/failure coverage; a few groups include additional schema, freshness or process cases. Helpers and worker programs live in `fixtures/` so the default test runner does not launch them as independent tests.

The immediate v0.3 baseline contains 52 files/137 cases. They remain present. Four files were revised: the schema expectation advances to version 3, the real service test supplies its required ledger, and monitoring/catalog behavior gains two cases. Version 0.4 adds 10 files and 47 cases overall, for 62 files/184 cases in 30 groups. The earlier v0.2 checks are also retained. See [validation](../docs/VALIDATION.md) for actual results and file hashes. Fixtures are explicitly synthetic/controlled.

These tests are independent of the Growthfinal repository test-stage registry. When porting code, follow that repository’s actual current `AGENTS.md`, preserve its retained regressions and register real new behavior/failure pairs. A local result does not certify a provider or deployed host.

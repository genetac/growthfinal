# Technical sources and dependency provenance

The attached ZIP and complete Markdown plan are the project inputs. Their exact hashes and preserved paths are in `review/SOURCE-INPUTS.json`.

- Node 24 SQLite API: https://nodejs.org/docs/latest-v24.x/api/sqlite.html
- SQLite WAL/concurrency: https://www.sqlite.org/wal.html
- PostgreSQL row-security policy and role behavior: https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- Cloudflare R2 S3 operations/capabilities: https://developers.cloudflare.com/r2/api/s3/api/
- Cloudflare R2 credential permissions: https://developers.cloudflare.com/r2/api/tokens/
- AWS single-chunk SigV4 signing examples: https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html
- OWASP SSRF prevention: https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
- node-postgres driver documentation: https://node-postgres.com/
- PGlite embedded engine: https://pglite.dev/

The S3 GET-range test uses AWS's published example credential and signature. These are public synthetic test values, not an actual account. The localhost R2/notification fixtures and repeated calculation vectors are controlled evidence. They do not establish a real provider deployment or current legal/financial rules.

Dependencies are pinned in the engine's package lock. `pg` is a production dependency; PGlite, its socket implementation, TypeScript, Node types, formatting and any browser tools are development dependencies. Their installed licenses/notices must be checked when publishing or integrating. No dependencies are vendored as owned proprietary code or stripped of notices. The distribution omits `node_modules`; run the pinned setup.

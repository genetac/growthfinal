# Client runtime acceptance contracts

These run inside an extracted current adapter 3 kit, using its actual dependencies. They are separate from the Growth OS root suite. Never point a test at a customer database or live delivery provider.

For Node, run the kit installer, then copy `node-delivery.mts`, `delivery-ports.mjs`, `node-delivery-command.mts`, `node-delivery-ui.mts` and `node-smtp.mts` from this directory into the extracted Node kit root. Run each with `node --import tsx FILE`. The database contracts create their own temporary SQLite database from the sanitized seed and generate a throwaway key. They do not reuse the client database or environment secrets.

`node-smtp.mts` additionally takes a synthetic TLS key and certificate path. Create a short-lived certificate for 127.0.0.1 with OpenSSL, and set NODE_EXTRA_CA_CERTS to that certificate for this test process. Do not disable certificate verification. The endpoint is loopback-only, and no real mailbox is contacted. The UI test uses the kit's existing happy-dom dependency as a controlled DOM with a mocked same-origin API; it is not browser certification.

For PHP, copy `php-delivery.php` and `php-smtp.php` into a fresh extracted PHP kit root. Run `php -f FILE` with native PHP/PDO SQLite, or an explicitly recorded PHP/WebAssembly CLI. The delivery test creates only `controlled-delivery.db` and refuses an existing file; use a fresh fixture directory for each run. The SMTP test controls stream functions and simulated TLS and does not contact a host.

Actual Windows, native PHP host, Docker, mailbox/push provider, scheduled draining and authenticated browser acceptance must be recorded separately. `node-integrity.mts` and `php-integrity.php` are older commerce integrity probes; use only fresh fixtures for those as well.

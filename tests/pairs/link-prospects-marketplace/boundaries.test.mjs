import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('link prospects never contact anyone and never call a provider; hand-over uses the existing authority pipeline', () => {
  const src = read('lib/link-prospects.ts') + read('app/api/link-prospects/route.ts');
  assert.ok(!/fetch\(|gmail|sendEmail|dataForSeoLive|dataForSeoRequest|archivedRequest/.test(src));
  assert.match(read('app/api/link-prospects/route.ts'), /\(input\) => createAuthorityTarget\(owner, actor, input\)/);
  assert.match(read('lib/link-prospects.ts'), /if \(p\.status !== "shortlisted"\) throw/);
});

test('the marketplace adapter is off by default, honours robots.txt and reads one page', () => {
  const py = read('scrapling-service/server.py');
  assert.match(py, /if not host:\n\s+return \{"status": "not_enabled"/);
  assert.match(py, /if not robots_allowed\(url, deadline=deadline\):\n\s+return \{"status": "blocked"/);
  assert.match(py, /plan = guard\.validate_public_http_url\(url\)/);
  assert.match(read('scrapling-service/marketplace.py'), /return \{h\.strip\(\)\.lower\(\)\.lstrip\("\."\) for h in \(env\.get\("SCRAPLING_MARKETPLACE_HOSTS"\) or ""\)/);
  assert.match(read('lib/marketplace-observations.ts'), /costUsd: 0, taskId: "", capturedAt, source: `scrapling:\$\{listing\.platform\}`/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { deliverUeOutbox, reportUeHealth } from '../../../client-runtime-adapters/kernel/node/bridge.ts';
import { ueOutboxSchema } from '../../../client-runtime-adapters/kernel/node/kernel.ts';

const phpHarness = fileURLToPath(new URL('../../helpers/php-ue-deliver.php', import.meta.url));
const php = promisify(execFile);

test('real Node and PHP bridge calls leave redirects undelivered', async t => {
 const requests = [];
 const receiver = createServer((req, res) => {
  requests.push({ path: req.url, authorization: req.headers.authorization });
  req.resume();
  if (req.url === '/v1/command') {
   res.writeHead(302, { location: '/unexpected-target', 'content-type': 'application/json' });
   res.end('{"error":{"code":"remote_redirect_body"}}');
  } else {
   res.writeHead(200, { 'content-type': 'application/json' });
   res.end('{"ok":true}');
  }
 });
 await new Promise((resolve, reject) => {
  receiver.once('error', reject);
  receiver.listen(0, '127.0.0.1', resolve);
 });
 t.after(() => new Promise(resolve => receiver.close(resolve)));

 const env = {
  GROWTH_UE_MODE: 'CONNECTED', GROWTH_UE_URL: `http://127.0.0.1:${receiver.address().port}`,
  GROWTH_UE_TOKEN: 'synthetic-installation-token', GROWTH_UE_BUSINESS: 'alpha', GROWTH_UE_INSTALLATION: 'gf-alpha',
 };
 const eventId = randomUUID();
 const at = '2027-01-01T00:00:00.000Z';
 const now = () => at;
 const envelope = { eventId };
 const db = new DatabaseSync(':memory:');
 t.after(() => db.close());
 db.exec(ueOutboxSchema);
 db.prepare(`INSERT INTO growth_ue_outbox
  (tenant_id,event_id,event_type,schema_version,business_id,installation_id,envelope_json,status,attempts,next_attempt_at,created_at)
  VALUES('local',?,'care.finding.opened',1,'alpha','gf-alpha',?,'pending',0,?,?)`)
  .run(eventId, JSON.stringify(envelope), at, at);

 const delivery = await deliverUeOutbox(db, { env, now });
 const health = await reportUeHealth(db, { scheduled: { results: [] }, delivery }, { env, now });
 const call = php('php', [phpHarness], { timeout: 20_000 });
 call.child.stdin.end(JSON.stringify({ env, rows: [{ id: eventId, envelope }], runs: [{ now: at }], health: { now: at } }));
 const counterpart = JSON.parse((await call).stdout);

 assert.deepEqual(counterpart.reports, [delivery]);
 assert.equal(delivery.dead, 1);
 assert.equal(delivery.acknowledged, 0);
 assert.equal(delivery.retry, 0);
 const [row] = db.prepare('SELECT event_id,status,attempts,next_attempt_at,last_error FROM growth_ue_outbox').all();
 assert.deepEqual(counterpart.rows, [{ ...row }]);
 assert.equal(row.last_error, 'http_302');
 assert.equal(health.sent, false);
 assert.equal(health.status, 302);
 assert.equal(health.error, 'http_302');
 assert.equal(counterpart.health.sent, false);
 assert.equal(counterpart.health.status, health.status);
 assert.equal(counterpart.health.error, health.error);
 assert.deepEqual(requests, Array.from({ length: 4 }, () => ({
  path: '/v1/command', authorization: `Bearer ${env.GROWTH_UE_TOKEN}`,
 })));
});

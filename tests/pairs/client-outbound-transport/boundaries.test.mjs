import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { isIP } from 'node:net';
import { DestinationDenied, publicAddress, safeFetch, selectAddress } from '../../../client-runtime-adapters/kernel/node/transport.ts';
import { setAutomationTransport } from '../../../client-runtime-adapters/modules/automations/api.ts';
import { parity } from '../../helpers/php-parity.mjs';

const phpProbe = String.raw`
require 'client-runtime-adapters/kernel/php/Api.php';
use Alma\Growth\Transport;
use Alma\Growth\TransportError;
$input=json_decode((string)stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);
$dns=[];
foreach($input['answers'] as $answers){
 try{$dns[]=Transport::selectAddress($answers);}
 catch(TransportError $error){$dns[]=$error->destinationDenied?'denied':'error';}
}
$urls=[];
foreach($input['urls'] as $case){
 try{Transport::fetch($case['url'],['allowedHosts'=>$case['hosts']],1000);$urls[]='sent';}
 catch(TransportError $error){$urls[]=$error->destinationDenied?'denied':'error';}
}
echo json_encode(['addresses'=>array_map([Transport::class,'publicAddress'],$input['addresses']),'dns'=>$dns,'urls'=>$urls]);
`;

test('both runtimes reject mixed DNS answers and forbidden destinations before making a request', async () => {
 const vectors = [
  ['8.8.8.8', true], ['2606:4700:4700::1111', true], ['0.0.0.0', false], ['10.0.0.5', false],
  ['127.0.0.1', false], ['100.64.0.5', false], ['169.254.169.254', false], ['172.31.0.2', false],
  ['192.168.0.5', false], ['192.0.2.5', false], ['198.51.100.6', false], ['203.0.113.7', false],
  ['224.0.0.1', false], ['::1', false], ['::ffff:127.0.0.1', false], ['fe80::2', false],
  ['fc00::1', false], ['2001:db8::1', false], ['2002:7f00:1::1', false], ['3fff::1', false],
 ];
 const addresses = vectors.map(([address]) => address);
 const expected = vectors.map(([, allowed]) => allowed);
 assert.deepEqual(addresses.map(publicAddress), expected);
 const answers = [['8.8.8.8'], ['8.8.8.8', '172.16.2.3'], ['169.254.169.254'], ['2606:4700:4700::1111', '::1']];
 assert.equal(selectAddress([{ address: '8.8.8.8', family: 4 }]).address, '8.8.8.8');
 for (const list of answers.slice(1)) {
  assert.throws(() => selectAddress(list.map(address => ({ address, family: isIP(address) }))), DestinationDenied);
 }
 const urls = [
  { url: 'http://127.0.0.1:8090/x', hosts: ['127.0.0.1'] },
  { url: 'https://127.0.0.1:8090/x', hosts: ['127.0.0.1'] },
  { url: 'https://169.254.169.254/latest', hosts: ['169.254.169.254'] },
  { url: 'https://user:secret@hooks.example.test/x', hosts: ['hooks.example.test'] },
  { url: 'https://hooks.example.test/x#fragment', hosts: ['hooks.example.test'] },
  { url: 'https://other.example.test/x', hosts: ['hooks.example.test'] },
 ];
 for (const { url, hosts } of urls) {
  await assert.rejects(safeFetch(url, { allowedHosts: hosts }), DestinationDenied);
 }
 const result = spawnSync('php', ['-r', phpProbe], {
  input: JSON.stringify({ addresses, answers, urls }), encoding: 'utf8', timeout: 10_000,
 });
 assert.equal(result.status, 0, result.stderr || result.error?.message);
 const actual = JSON.parse(result.stdout);
 assert.deepEqual(actual.addresses, expected);
 assert.deepEqual(actual.dns, ['8.8.8.8', 'denied', 'denied', 'denied']);
 assert.deepEqual(actual.urls, urls.map(() => 'denied'));
});

test('removing an automation host prevents a queued delivery from reaching it', async () => {
 const id = 'scheduled-update';
 const host = 'hooks.example.test';
 const now = '2027-01-04T10:00:00.000Z';
 const steps = [
  { body: { action: 'set-hosts', hosts: [host] } },
  { body: { action: 'save-rule', id, revision: 0, rule: {
   name: 'Send scheduled update', trigger: { type: 'schedule', weekdays: ['mon'], time: '09:00', zone: 'UTC' },
   actions: [{ type: 'webhook', url: `https://${host}/event`, body: { result: 'synthetic' } }],
  } } },
  { body: { action: 'enable', id, enabled: true } },
  { body: { action: 'run-due' }, now },
  { body: { action: 'set-hosts', hosts: [] }, now },
  { body: { action: 'dispatch' }, now },
  { query: { query: 'deliveries' }, now },
 ];
 const { node, php } = await parity('automations', steps, [], {
  setTransport: setAutomationTransport, transport: [{ status: 200, json: { ok: true } }], mask: ['webhookSecret'],
 });
 assert.deepEqual(php, node);
 assert.deepEqual(node[5].body, { failed: 1 });
 assert.equal(node[6].body.deliveries[0].state, 'failed');
 assert.deepEqual(node.at(-1).transportCalls, {});
});

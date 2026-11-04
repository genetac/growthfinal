import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {queueRefusals,publicBurst} from '../../helpers/queue-parity-steps.mjs';

const data={customerName:'Ada Kaunas',message:'Hello'};
const publicData={customerName:'Bo Lee',message:'Hello'};
const badData=[{customerName:'Ada'},{customerName:'Ada',message:'Hi',email:'not-an-email'},{customerName:'Ada',message:'Hi',phone:'call me'},{customerName:'Ada',message:'Hi',channel:'pigeon'},{customerName:'Ada',message:'Hi',secret:'x'},{customerName:'A'.repeat(121),message:'Hi'},[1]];

test('the PHP support inbox refuses exactly what the Node pack refuses, with the same status and error code',async()=>{
 const steps=queueRefusals({data,publicData,badData});
 const {node,php}=await parity('human-handoff',steps);
 assert.equal(firstDifference(node,php),null);
 const codes=node.map(r=>r.status);
 assert.ok(codes.includes(401)&&codes.includes(403)&&codes.includes(404)&&codes.includes(409)&&codes.includes(413)&&codes.includes(415),'the script reaches every refusal class: '+codes.join(','));
});
test('the public rate cap cuts off a burst at the same request in both runtimes, with Retry-After',async()=>{
 const {node,php}=await parity('human-handoff',publicBurst(publicData,23));
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[...Array(20).fill(200),429,429,429]);assert.ok(Number(node[20].retryAfter)>0);
});

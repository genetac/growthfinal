import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {queueRefusals} from '../../helpers/queue-parity-steps.mjs';
import {queuePackSpecs} from '../../helpers/queue-pack-specs.mjs';

for(const [id,spec] of Object.entries(queuePackSpecs)){
 test(`${id}: the PHP twin refuses bad data, stale revisions, missing sign-in, cross-origin and oversized requests exactly as the Node pack`,async()=>{
  const steps=queueRefusals({data:spec.data,publicData:spec.publicData,badData:spec.badData});
  const {node,php}=await parity(id,steps);
  assert.equal(firstDifference(node,php),null);
  const statuses=node.map(r=>r.status);assert.equal(statuses[0],200,'the valid item is accepted');
  for(const s of [400,401,403,404,409,413,415])assert.ok(statuses.includes(s),`refusal ${s} is reached: ${statuses.join(',')}`);
  assert.ok(!statuses.includes(500));
  for(let i=4;i<4+spec.badData.length;i++)assert.equal(statuses[i],400,'bad data is refused: '+JSON.stringify(spec.badData[i-4]));
 });
}

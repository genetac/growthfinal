import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {queueLifecycle,queueSql} from '../../helpers/queue-parity-steps.mjs';
import {queuePackSpecs,packScript} from '../../helpers/queue-pack-specs.mjs';

for(const [id,spec] of Object.entries(queuePackSpecs)){
 test(`${id}: the PHP twin answers the lifecycle, the pack's own rules and its extra commands exactly as the Node pack`,async()=>{
  const lifecycle=queueLifecycle({data:spec.data,publicData:spec.publicData,assignedState:spec.assignedState,moveTo:spec.moveTo}),own=packScript(spec,lifecycle.length);
  const {node,php}=await parity(id,[...lifecycle,...own],queueSql);
  assert.equal(firstDifference(node,php),null);
  const statuses=node.slice(0,lifecycle.length+own.length).map(r=>r.status);
  assert.ok(!statuses.includes(500),'no step fails internally: '+statuses.join(','));
  assert.ok(node.slice(0,lifecycle.length).filter(r=>r.status===200).length>=lifecycle.length-(spec.publicData?1:1),'the lifecycle succeeds: '+statuses.slice(0,lifecycle.length).join(','));
  if(own.length)assert.ok(statuses.slice(lifecycle.length).some(s=>s===409||s===403||s===400),'the pack rules refuse something: '+statuses.slice(lifecycle.length).join(','));
  const sql=node.length-queueSql.length;assert.match(String(php[sql+2].sqlError),/append_only/);assert.match(String(php[sql+3].sqlError),/append_only/);
 });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {queueLifecycle,queueSql} from '../../helpers/queue-parity-steps.mjs';

const data={customerName:'Ada Kaunas',email:'ada@example.test',phone:'+370 600 00001',channel:'phone',category:'booking',message:'Can I move my booking to Friday?'};
const publicData={customerName:'Bo Lee',email:'bo@example.test',category:'question',message:'Do you open on Sundays?'};

test('the PHP support inbox answers the full lifecycle exactly as the Node pack: create, replay, assign, edit, note, move, public intake, erase',async()=>{
 const steps=queueLifecycle({data,publicData,assignedState:'assigned',moveTo:['waiting_customer','resolved','closed']});
 const {node,php}=await parity('human-handoff',steps,queueSql);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[2].replayed,undefined);assert.equal(node[2].body.replayed,true,'the same request key replays');
 assert.equal(node[steps.length-3].body.erased,false,'a second erase is a no-op');
 const items=node[steps.length].sql;assert.ok(items.some(i=>i.kind==='handoff'&&i.created_by==='public'&&JSON.parse(i.data_json).channel==='web'),'public requests enter as web requests');
 assert.ok(items.some(i=>i.erased===1&&i.title==='[erased]'&&i.data_json==='{}'));
 assert.match(String(node[steps.length+2].sqlError),/append_only/);assert.match(String(php[steps.length+2].sqlError),/append_only/);
 assert.match(String(node[steps.length+3].sqlError),/append_only/);
});

const test=require('node:test'),assert=require('node:assert/strict');
const {validateInventory,resultIsCompleted,selectTestFiles}=require('../../test-workflow.cjs');
const old={path:'tests/old.test.cjs',sha256:'a'.repeat(64)},baseline={schemaVersion:1,status:'completed',result:{total:2,passed:1,failed:0,skipped:1,cancelled:0},files:[old]},pair={id:'demo',purpose:'A real behavior and failure boundary',status:'active',tests:[{role:'behavior',path:'tests/pairs/demo/behavior.test.cjs'},{role:'boundaries',path:'tests/pairs/demo/boundaries.test.cjs'}]},registry={schemaVersion:1,pairs:[pair]},discovered=[old.path,...pair.tests.map(t=>t.path)];
test('pair validation rejects missing, duplicate, unregistered or escaping tests',()=>{
 assert.doesNotThrow(()=>validateInventory(baseline,registry,discovered));
 assert.throws(()=>validateInventory(baseline,{...registry,pairs:[{...pair,tests:pair.tests.slice(0,1)}]},discovered),/exactly two/);
 assert.throws(()=>validateInventory(baseline,{...registry,pairs:[pair,pair]},discovered),/unique/);
 assert.throws(()=>validateInventory(baseline,registry,[...discovered,'tests/unregistered.test.mjs']),/Unregistered/);
 assert.throws(()=>validateInventory(baseline,registry,discovered.slice(1)),/missing/);
 assert.throws(()=>validateInventory(baseline,{...registry,pairs:[{...pair,tests:[{...pair.tests[0],path:'tests/pairs/demo/../../escape.test.cjs'},pair.tests[1]]}]},discovered),/traversal/);
 assert.throws(()=>validateInventory(baseline,{...registry,pairs:[{...pair,status:'completed'}]},discovered),/receipt/);
 assert.throws(()=>selectTestFiles({pairs:[pair],baselineFiles:[]},'pair','other'),/Unknown/);
});
test('historical skipped tests stay skipped, and failed or all-skipped runs cannot be marked complete',()=>{
 assert.equal(resultIsCompleted(baseline.result),true);assert.equal(baseline.result.skipped,1);
 assert.equal(resultIsCompleted({total:1,passed:0,failed:0,skipped:1,cancelled:0}),false);
 assert.equal(resultIsCompleted({total:2,passed:1,failed:1,skipped:0,cancelled:0}),false);
 assert.equal(resultIsCompleted({total:2,passed:2,failed:0,skipped:1,cancelled:0}),false);
});

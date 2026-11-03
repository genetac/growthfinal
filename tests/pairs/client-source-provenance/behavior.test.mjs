import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {build} from '../../helpers/standalone-crm.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
test('generated Node and PHP kits identify their input and verify every recorded changed file',()=>{
 for(const runtime of ['node','php']){
  const kit=build(runtime,['crm']),log=JSON.parse(kit.text('CLIENT-SOURCE-CHANGES.json'));
  assert.match(log.sourceTemplateSha256,/^[a-f0-9]{64}$/);assert.equal(log.sourceTemplateSha256,kit.manifest.sourceTemplateSha256);
  assert.equal(kit.manifestHash,hash(JSON.stringify(kit.manifest)));
  for(const row of log.added)assert.equal(hash(kit.output.get(row.path)),row.sha256,row.path);
  for(const row of log.modified)assert.equal(hash(kit.output.get(row.path)),row.afterSha256,row.path);
  for(const row of log.removed)assert.ok(!kit.output.has(row.path),row.path);
  assert.ok(log.added.some(row=>row.path==='CLIENT-ACCEPTANCE.md'));
  assert.ok(![...log.added,...log.modified].some(row=>row.path==='CLIENT-SOURCE-CHANGES.json'));
 }
});
test('a changed template produces a different manifest identity',()=>{
 const a=build('node',['crm']),b=build('node',['crm'],[],{'unrelated-fixture.txt':'different template'});
 assert.notEqual(a.manifest.sourceTemplateSha256,b.manifest.sourceTemplateSha256);assert.notEqual(a.manifestHash,b.manifestHash);
});

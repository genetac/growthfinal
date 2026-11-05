import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {ScopedStore,share,totals,currency,exponentOf,formatMinor,appendOnly} from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import {clientModuleKernelFiles,clientModulePackSources} from '../../../lib/client-module-packs.generated.ts';
import {clientModulePackMeta,clientModulePackIds} from '../../../lib/client-module-packs-meta.generated.ts';
import {backboneModules} from '../../../lib/client-backbone.ts';
import {solutions} from '../../../lib/solution-catalog.ts';
import {integrationStories,validatePresentationSelection} from '../../../lib/client-presentation.ts';
import {build} from '../../helpers/standalone-crm.mjs';

class Probe extends ScopedStore{migrate(){this.migrateKernel();}
 once(key,payload,now,fn){return this.command('probe',key,payload,now,fn);}
 forget(key){this.tombstone('probe',key);}
 number(name){return this.nextNumber(name,1000);}}
const now='2026-11-03T10:00:00.000Z';

test('the command ledger returns the first result, refuses changed payloads and keeps erased keys refused',()=>{
 const db=new DatabaseSync(':memory:'),p=new Probe(db,'a');p.migrate();let runs=0;
 const first=p.once('request-key-0000001',{x:1},now,()=>({value:++runs}));
 assert.deepEqual(first,{value:1});assert.deepEqual(p.once('request-key-0000001',{x:1},now,()=>({value:++runs})),{value:1,replayed:true});assert.equal(runs,1);
 assert.throws(()=>p.once('request-key-0000001',{x:2},now,()=>({})),{code:'request_conflict'});
 assert.deepEqual(new Probe(db,'b').once('request-key-0000001',{x:2},now,()=>({other:true})),{other:true},'keys are scoped per business');
 p.forget('request-key-0000001');assert.throws(()=>p.once('request-key-0000001',{x:1},now,()=>({})),{code:'erased_request'});
 assert.deepEqual([p.number('invoice'),p.number('invoice'),new Probe(db,'b').number('invoice'),p.number('quote')],[1000,1001,1000,1000]);
});

test('money is exact integer minor units with real currency exponents and per-line rounding',()=>{
 assert.equal(share(1050,2100),221);assert.equal(share(1,5000),1);assert.equal(share(-1,5000),-1);assert.equal(share(333,3333),111);
 assert.equal(exponentOf('JPY'),0);assert.equal(exponentOf('KWD'),3);assert.equal(exponentOf('EUR'),2);assert.throws(()=>currency('XXX'),{code:'invalid_currency'});
 assert.equal(formatMinor(123456,'EUR'),'1234.56 EUR');assert.equal(formatMinor(1234,'KWD'),'1.234 KWD');assert.equal(formatMinor(-5,'EUR'),'-0.05 EUR');
 const t=totals([{description:'A',quantity:3,unitMinor:333,taxBasisPoints:2100},{description:'B',quantity:1,unitMinor:1,taxBasisPoints:2100}]);
 assert.deepEqual([t.netMinor,t.taxMinor,t.totalMinor],[1000,210,1210]);assert.equal(t.lines[0].taxMinor,210);
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE ledger(x)');appendOnly(db,'ledger');db.exec('INSERT INTO ledger VALUES(1)');
 assert.throws(()=>db.exec('UPDATE ledger SET x=2'),/append_only/);assert.throws(()=>db.exec('DELETE FROM ledger'),/append_only/);
});

test('every pack is registered once, maps to a real solution, and generates only its own files plus the shared kernel',()=>{
 assert.ok(clientModulePackIds.length>=1);
 for(const pack of clientModulePackMeta){
  assert.equal(backboneModules.filter(row=>row.id===pack.id).length,1,pack.id);
  // Revision 2026-11-04: a pack with a parity-tested PHP twin (php/Pack.php) is limited on PHP like Node; all others stay refused.
  assert.equal(backboneModules.find(row=>row.id===pack.id).php.status,pack.phpReady?'limited':'adapter-required',pack.id+' PHP must be refused until its adapter passes');
  assert.ok(integrationStories[pack.id],pack.id+' story');
  // Revision 2026-11-04 (audit P1-8): only complete coverage makes a solution client-kit; a partial slice keeps the service delivery.
  for(const sid of pack.solutions){const s=solutions.find(row=>row.id===sid),partial=!!pack.partialSolutions[sid];assert.ok(s&&s.modules.includes(pack.id)&&(partial||s.delivery==='client-kit'),sid);}
  assert.ok(validatePresentationSelection({runtime:'node',modules:[],solutionIds:pack.solutions}).modules.includes(pack.id));
  const generated=build('node',[pack.id]);
  assert.deepEqual(generated.manifest.modulePacks,{[pack.id]:{version:pack.version,sha256:pack.sha256}});
  for(const [path,content] of [...Object.entries(clientModuleKernelFiles),...Object.entries(clientModulePackSources[pack.id].files)])assert.equal(generated.text(path),content,path);
  for(const other of clientModulePackIds.filter(id=>id!==pack.id))assert.ok(!generated.output.has(`src/lib/growth-${other}-store.ts`),other+' must not ship with '+pack.id);
  for(const path of Object.keys(clientModulePackSources[pack.id].files))if(path.endsWith('.ts')){const src=generated.text(path);assert.doesNotThrow(()=>stripTypeScriptTypes(src),path);assert.doesNotMatch(src,/from '\.\.\//,path+' must import only kit paths');}
  assert.match(generated.text('src/app/page.tsx'),new RegExp('growth-console\\.html\\?module='+pack.id));
  assert.ok(generated.text('CLIENT-ACCEPTANCE.md').includes(pack.acceptance));
 }
 const console=clientModuleKernelFiles['public/growth-console.html'].match(/<script>([\s\S]*)<\/script>/)[1];assert.doesNotThrow(()=>new Function(console));
 execFileSync(process.execPath,['scripts/generate-client-module-packs.mjs','--check']);
});

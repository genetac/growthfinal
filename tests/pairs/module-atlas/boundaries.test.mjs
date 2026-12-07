import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {kitConnections,kitConnection} from '../../../lib/kit-connections.ts';
import {compileClientBackbone} from '../../../lib/client-backbone.ts';
import {clientModulePackIds} from '../../../lib/client-module-packs-meta.generated.ts';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
function edit(file,from,to){const s=readFileSync(file,'utf8');assert.ok(s.includes(from),`${file} no longer contains the edited text`);writeFileSync(file,s.replace(from,to));}

test('the atlas fails when a layer stops corresponding, names the file, and refuses to record a modified copy',()=>{
 const dir=mkdtempSync(join(tmpdir(),'atlas-defects-')),modules=join(dir,'modules');
 try{cpSync(resolve(root,'client-runtime-adapters/modules'),modules,{recursive:true});
  // PHP registers a command that Node and the contract do not have.
  edit(join(modules,'change-requests/php/Pack.php'),"return Queue::pack($contract['queue'],","$pack=Queue::pack($contract['queue'],");
  writeFileSync(join(modules,'change-requests/php/Pack.php'),readFileSync(join(modules,'change-requests/php/Pack.php'),'utf8').trimEnd()+"\n$pack['commands']['extra']=fn()=>[];return $pack;\n");
  // Node reads a host setting that no connection provides.
  edit(join(modules,'messaging/api.ts'),'TWILIO_STATUS_CALLBACK?:string;','TWILIO_STATUS_CALLBACK?:string;UNLISTED_SECRET?:string;');
  // PHP reads another pack's view without the integration() guard.
  edit(join(modules,'accounting/php/Pack.php'),"integration('invoicing','growth_invoicing_journal_v1')","true");
  // A scheduled care check loses the scheduler; a pack with public actions stops being public.
  edit(join(modules,'cash-flow/module.json'),'"connections": ["automation.scheduler", "engine.bridge"]','"connections": ["engine.bridge"]');
  edit(join(modules,'esign/module.json'),'  "public": true,\n','');
  const run=spawnSync(process.execPath,[resolve(root,'scripts/build-module-atlas.mjs')],{cwd:root,encoding:'utf8',timeout:300000,env:{...process.env,GROWTH_ATLAS_MODULES_DIR:modules}});
  assert.equal(run.status,1);
  const out=run.stdout;
  assert.match(out,/FAIL C3 /);assert.match(out,/change-requests: PHP registers commands extra, which the contract \(from Node api\.ts\) does not have\. \[.*change-requests\/php\/Pack\.php\]/);
  assert.match(out,/FAIL C8 /);assert.match(out,/messaging: Reads UNLISTED_SECRET, which no connection in lib\/kit-connections\.ts provides\. \[.*messaging\/api\.ts:\d+\]/);
  assert.match(out,/messaging: Node reads UNLISTED_SECRET; PHP does not\./);
  assert.match(out,/FAIL C5 /);assert.match(out,/accounting: Node reads invoicing\/growth_invoicing_journal_v1; PHP does not\./);
  assert.match(out,/FAIL C9 /);assert.match(out,/cash-flow: Schedules commands but does not declare automation\.scheduler\./);
  assert.match(out,/FAIL C4 /);assert.match(out,/esign: Contract has public actions, but module\.json does not make the pack public/);
  assert.match(out,/FAIL C13 /);assert.match(out,/cash-flow: module\.json connections differs from the generated metadata/);
  const write=spawnSync(process.execPath,[resolve(root,'scripts/build-module-atlas.mjs'),'--write'],{cwd:root,encoding:'utf8',timeout:300000,env:{...process.env,GROWTH_ATLAS_MODULES_DIR:modules}});
  assert.notEqual(write.status,0);assert.match(write.stderr,/Refusing to write the atlas from a modified copy/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('client-facing connection text names no setting, path or secret, and plans carry setting names only',()=>{
 for(const c of kitConnections){
  assert.doesNotMatch(c.clientLabel,/[A-Z]{2,}_[A-Z_]+|\/|\.(ts|php|json)\b|token|secret/i,c.id);
  for(const name of [...c.settings.node,...c.settings.php])assert.match(name,/^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/);
 }
 assert.equal(kitConnection('payments.unknown'),undefined);
 const plan=compileClientBackbone({schemaVersion:1,clientId:'atlas-boundary',displayName:'Boundary',runtime:'node',vertical:'general',origin:'https://example.com',designId:'calm-local',market:{city:'Kaunas',country:'LT',locale:'lt-LT',timeZone:'Europe/Vilnius',currency:'EUR'},modules:['business','admin','content','media','seo','payment-requests','messaging']});
 for(const row of plan.connections){assert.equal(row.state,'not-verified');assert.ok(!('value' in row)&&!('secret' in row));for(const name of row.settings)assert.match(name,/^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/);}
 assert.ok(!JSON.stringify(plan.connections).match(/sk_live|sk_test|whsec_/));
});

test('a pack without host needs declares none, and connections never come from unselected packs',()=>{
 const plan=compileClientBackbone({schemaVersion:1,clientId:'atlas-boundary',displayName:'Boundary',runtime:'php',vertical:'general',origin:'https://example.com',designId:'calm-local',market:{city:'Kaunas',country:'LT',locale:'lt-LT',timeZone:'Europe/Vilnius',currency:'EUR'},modules:['business','admin','content','media','seo','quotes']});
 const ids=plan.connections.map(c=>c.id);
 for(const id of ['automation.scheduler','engine.bridge','provider.twilio','payments.checkoutReturn'])assert.ok(!ids.includes(id),id);
 assert.ok(clientModulePackIds.includes('quotes'));
});

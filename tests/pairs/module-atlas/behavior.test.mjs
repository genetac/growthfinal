import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {atlas,atlasPack,atlasConnection,atlasFindingsFor} from '../../../lib/module-atlas.ts';
import {kitConnections} from '../../../lib/kit-connections.ts';
import {compileClientBackbone} from '../../../lib/client-backbone.ts';
import {clientModulePackMeta} from '../../../lib/client-module-packs-meta.generated.ts';
import {clientModulePackSources} from '../../../lib/client-module-packs.generated.ts';
import {moduleConnections,recommendedModuleConnections} from '../../../lib/module-connections.ts';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const profile={schemaVersion:1,clientId:'atlas-test',displayName:'Atlas test',origin:'https://example.com',designId:'calm-local',market:{city:'Kaunas',country:'LT',locale:'lt-LT',timeZone:'Europe/Vilnius',currency:'EUR'}};

test('the generated atlas is current and every layer corresponds; open questions are decisions, not failures',()=>{
 const run=spawnSync(process.execPath,[resolve(root,'scripts/build-module-atlas.mjs')],{cwd:root,encoding:'utf8',timeout:300000});
 assert.equal(run.status,0,run.stdout+run.stderr);
 assert.match(run.stdout,/Atlas: 61 areas, 60 packs/);
 assert.equal(atlas.summary.checks.fail,0);
 assert.deepEqual(atlas.checks.map(c=>c.id),['C1','C2','C3','C4','C5','C6','C7','C8','C9','C10','C11','C12','C13','C14']);
 for(const c of atlas.checks)assert.ok(c.checked>0,`${c.id} compared nothing`);
 assert.deepEqual(atlas.decisions.map(d=>d.id).sort(),['automations:dispatch','automations:run-due','messaging:dispatch']);
 assert.equal(atlas.checks.find(c=>c.id==='C7').status,'needs-decision');
});

test('every pack declares its connections, and each setting it reads is named with file and line on both runtimes',()=>{
 assert.equal(atlas.packs.length,clientModulePackMeta.length);
 const pay=atlasPack('payment-requests');
 assert.deepEqual(pay.connections,['payments.selectedProvider','payments.webhookVerification','payments.checkoutReturn','automation.scheduler']);
 const stripe=pay.settings.find(s=>s.name==='STRIPE_SECRET_KEY');
 assert.equal(stripe.connection,'payments.selectedProvider');
 assert.ok(stripe.node.length&&stripe.php.length);
 for(const at of [...stripe.node,...stripe.php])assert.match(at,/^client-runtime-adapters\/modules\/payment-requests\/(api\.ts|store\.ts|php\/Pack\.php):\d+$/);
 assert.ok(pay.settings.some(s=>s.name==='GROWTH_CHECKOUT_SUCCESS_URL'&&s.connection==='payments.checkoutReturn'));
 for(const p of atlas.packs)for(const s of p.settings){assert.ok(p.connections.includes(s.connection),`${p.id} reads ${s.name}`);assert.ok(s.node.length&&s.php.length,`${p.id} ${s.name} on both runtimes`);}
 const care=atlas.packs.filter(p=>p.events.length);
 assert.equal(care.length,22);
 for(const p of care)assert.deepEqual(p.connections,['automation.scheduler','engine.bridge']);
 assert.deepEqual(atlasPack('messaging').connections,['provider.twilio','messaging.whatsapp','messaging.callbackUrl']);
 assert.deepEqual(atlasConnection('engine.bridge').settings.node,['GROWTH_UE_MODE','GROWTH_UE_URL','GROWTH_UE_TOKEN','GROWTH_UE_BUSINESS','GROWTH_UE_INSTALLATION']);
 assert.ok(atlasConnection('storage.database').usedBy.kernel);
});

test('PHP queue packs register the public submit only when public requests are enabled, as Node does',()=>{
 const dir=mkdtempSync(join(tmpdir(),'atlas-probe-'));
 try{const contracts={};for(const id of ['change-requests','privacy-requests'])contracts[id]=JSON.parse(clientModulePackSources[id].phpFiles[`almachaab-app/growth-modules/${id}/contract.json`]);
  writeFileSync(join(dir,'c.json'),JSON.stringify(contracts));
  const run=spawnSync('php',['-f',resolve(root,'scripts/atlas/php-pack-probe.php'),resolve(root,'client-runtime-adapters/modules'),join(dir,'c.json')],{encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);const probe=JSON.parse(run.stdout);
  assert.ok(!contracts['change-requests'].queue.publicCreate);assert.ok(contracts['privacy-requests'].queue.publicCreate);
  assert.deepEqual(probe['change-requests'].publicCommands,[]);
  assert.deepEqual(probe['privacy-requests'].publicCommands,Object.keys(contracts['privacy-requests'].publicCommands));
 }finally{rmSync(dir,{recursive:true,force:true});}
 assert.ok(atlas.packs.every(p=>p.phpHandlersMatch));
});

test('plans list each connection with this runtime’s settings and the modules that need it',()=>{
 const plan=compileClientBackbone({...profile,runtime:'php',vertical:'general',modules:['business','admin','content','media','seo','payment-requests','cash-flow']});
 const ids=plan.connections.map(c=>c.id);
 for(const id of ['payments.selectedProvider','payments.webhookVerification','payments.checkoutReturn','automation.scheduler','engine.bridge'])assert.ok(ids.includes(id),id);
 const verify=plan.connections.find(c=>c.id==='payments.webhookVerification');
 assert.deepEqual(verify.settings,['STRIPE_WEBHOOK_SECRET','PAYPAL_WEBHOOK_ID']);assert.equal(verify.inbound,true);assert.equal(verify.state,'not-verified');
 assert.deepEqual([...plan.connections.find(c=>c.id==='automation.scheduler').modules].sort(),['cash-flow','payment-requests']);
 assert.equal(plan.connections.find(c=>c.id==='engine.bridge').optional,true);
 const node=compileClientBackbone({...profile,runtime:'node',vertical:'general',modules:['business','admin','content','media','seo']});
 assert.deepEqual(node.connections.find(c=>c.id==='storage.database').settings,['DATABASE_URL','CLIENT_DATA_DIR','ENGAGEMENT_DB']);
});

test('generated kits contain the selected packs, schedule, routes and connections on both runtimes',()=>{
 assert.deepEqual(atlas.builds.map(b=>b.id),['alma-reference-node','alma-reference-php','restaurant-growth-node','restaurant-growth-php','all-packs-node','all-packs-php']);
 for(const b of atlas.builds)assert.deepEqual(b.problems,[],b.id);
 const all=atlas.builds.find(b=>b.id==='all-packs-php');
 assert.equal(all.packs,60);
 assert.equal(all.scheduled.length,clientModulePackMeta.reduce((n,p)=>n+p.scheduled.length,0));
 assert.ok(all.connections.includes('engine.bridge')&&all.connections.includes('provider.twilio'));
 assert.equal(atlas.builds.find(b=>b.id==='alma-reference-php').packs,0);
});

test('public actions are routable, homepage links lead to a page and conditional relations are offered, not forced',()=>{
 for(const id of ['esign','site-analytics','translations']){const m=clientModulePackMeta.find(p=>p.id===id);assert.equal(m.public,true,id);assert.equal(m.publicLabel,null,id);assert.ok(`src/app/api/${id}/route.ts` in clientModulePackSources[id].files);}
 assert.equal(clientModulePackMeta.find(p=>p.id==='quotes').publicLabel,null);
 const scoped=moduleConnections.find(c=>c.from==='advertising'&&c.to==='analytics');
 assert.equal(scoped.relation,'required');assert.equal(scoped.prerequisite,false);
 assert.ok(recommendedModuleConnections(['advertising']).some(c=>c.id===scoped.id));
 const catalog=moduleConnections.find(c=>c.prerequisite);assert.ok(catalog);
 assert.equal(atlasFindingsFor('order-operations').some(f=>f.level==='info'&&/under the online-store guard/.test(f.message)),true);
 assert.equal(kitConnections.length,atlas.connections.length);
});

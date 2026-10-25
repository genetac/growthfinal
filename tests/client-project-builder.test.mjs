import './helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {buildClientProject} from '../lib/client-project-builder.ts';import {readClientZip} from '../lib/client-project-zip.ts';
const registry=JSON.parse(readFileSync(new URL('../public/client-kits/registry.json',import.meta.url),'utf8'));
const templateFor=runtime=>readFileSync(new URL('../public/client-kits/'+registry.packages.find(row=>row.runtime===runtime).file,import.meta.url));
const profile={schemaVersion:1,clientId:'synthetic-client',displayName:'Synthetic & Co',runtime:'node',vertical:'general',origin:'https://synthetic.example',designId:'calm-local',market:{city:'Vilnius',country:'Lithuania',locale:'lt-LT',timeZone:'Europe/Vilnius',currency:'EUR'},modules:['content','media','seo']};
for(const [runtime,file] of [['node','Node'],['php','Getspace']])test(`${runtime}: generates actual source, clears source-client data and gates disabled modules`,()=>{
 const template=templateFor(runtime);
 const result=buildClientProject(template,{profile:{...profile,runtime},identity:{phone:'+37060000000',address:'Synthetic Road'},evidenceHash:'controlled-evidence',pageBriefs:[]}),files=readClientZip(result.bytes),text=name=>new TextDecoder().decode(files.get(name));
 assert.equal(result.manifest.profile.displayName,profile.displayName);assert.equal(result.manifest.providersVerified,false);assert.equal(result.manifest.launchApproved,false);assert.match(text(runtime==='node'?'src/app/page.tsx':'public_html/index.html'),/Synthetic &amp; Co/);assert.match(text(runtime==='node'?'db/seed.sql':'almachaab-app/data/seed.sql'),/DELETE FROM MenuItem/);assert.ok(files.has('CLIENT-ACCEPTANCE.md'));
 if(runtime==='node'){assert.match(text('src/app/api/orders/route.ts'),/requireClientModule/);assert.match(text('src/app/api/health/route.ts'),new RegExp(result.manifestHash));assert.match(text('src/app/robots.ts'),/disallow/);}
 else{assert.match(text('almachaab-app/src/Router.php'),/GrowthModules::guard/);assert.match(text('almachaab-app/src/Api/PublicApi.php'),new RegExp(result.manifestHash));}
});
test('unsupported runtime features and missing build inputs fail closed',()=>{const template=templateFor('php');assert.throws(()=>buildClientProject(template,{profile:{...profile,runtime:'php',vertical:'restaurant',modules:['payments']},identity:{phone:'',address:''},evidenceHash:'x',pageBriefs:[]}),/no checkout/i);assert.throws(()=>buildClientProject(template,{profile:{...profile,runtime:'php',market:{...profile.market,locale:''}},identity:{phone:'',address:''},evidenceHash:'x',pageBriefs:[]}),/Complete/);});

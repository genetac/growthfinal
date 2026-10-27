const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const BASELINE='tests/completed/baseline-2026-10-27.json',REGISTRY='tests/pairs/registry.json';
const ignored=new Set(['helpers','fixtures','support','browser','artifacts','node_modules']);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function discoverTests(root,directory='tests'){
 return fs.readdirSync(path.join(root,directory),{withFileTypes:true}).flatMap(entry=>{const name=directory+'/'+entry.name;if(entry.isDirectory())return ignored.has(entry.name)?[]:discoverTests(root,name);return entry.isFile()&&/\.test\.(js|mjs|cjs)$/.test(name)?[name]:[];}).sort();
}
function testPath(value){if(typeof value!=='string'||!/^tests\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+\.test\.(js|mjs|cjs)$/.test(value)||value.split('/').some(p=>p==='.'||p==='..'))throw Error('Use a repository-relative test path without traversal.');return value;}
function resultIsCompleted(r){return r&&['total','passed','failed','skipped','cancelled'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)&&r.total>0&&r.passed>0&&r.failed===0&&r.cancelled===0&&r.total===r.passed+r.skipped;}
function validateInventory(baseline,registry,discovered){
 if(baseline.schemaVersion!==1||!/^completed/.test(baseline.status)||!resultIsCompleted(baseline.result)||!Array.isArray(baseline.files)||!baseline.files.length)throw Error('A completed baseline with its original results is required.');
 if(registry.schemaVersion!==1||!Array.isArray(registry.pairs))throw Error('A paired-test registry is required.');
 const used=new Set(),ids=new Set();const add=file=>{testPath(file);if(used.has(file))throw Error('Test registered twice: '+file);used.add(file);};
 for(const row of baseline.files){add(row.path);if(row.path.startsWith('tests/pairs/')||!/^[a-f0-9]{64}$/.test(row.sha256))throw Error('Invalid preserved baseline entry.');}
 for(const pair of registry.pairs){
  if(typeof pair.id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pair.id)||pair.id.length>70||ids.has(pair.id))throw Error('Use unique stable pair identifiers.');ids.add(pair.id);
  if(!['active','completed'].includes(pair.status)||typeof pair.purpose!=='string'||!pair.purpose.trim())throw Error('A pair needs a purpose and active/completed state.');
  if(!Array.isArray(pair.tests)||pair.tests.length!==2||new Set(pair.tests.map(t=>t.role)).size!==2||pair.tests.some(t=>!['behavior','boundaries'].includes(t.role)))throw Error('Each change needs exactly two test files: behavior and boundaries.');
  for(const row of pair.tests){add(row.path);if(!row.path.startsWith('tests/pairs/'+pair.id+'/'))throw Error('Keep each pair inside its named folder.');}
  if(pair.status==='completed'&&(typeof pair.receipt!=='string'||!/^tests\/completed\/[a-z0-9.-]+\.json$/.test(pair.receipt)))throw Error('A completed pair needs a preserved run receipt.');
 }
 const actual=new Set(discovered);for(const file of used)if(!actual.has(file))throw Error('Registered test is missing: '+file);for(const file of actual)if(!used.has(file))throw Error('Unregistered test: '+file+'. Add it as a behavior/boundaries pair.');
 return {baselineFiles:baseline.files.map(row=>row.path),pairs:registry.pairs};
}
function readRegular(root,relative){const file=path.resolve(root,relative),prefix=path.resolve(root)+path.sep;if(!file.startsWith(prefix)||!fs.lstatSync(file).isFile()||!fs.realpathSync(file).startsWith(prefix))throw Error('Test inputs must be regular repository files.');return fs.readFileSync(file);}
function loadTestPlan(root){
 root=path.resolve(root);const baseline=JSON.parse(readRegular(root,BASELINE)),registry=JSON.parse(readRegular(root,REGISTRY)),plan=validateInventory(baseline,registry,discoverTests(root));
 for(const row of baseline.files)if(digest(readRegular(root,row.path))!==row.sha256)throw Error('Completed baseline test changed: '+row.path+'. Preserve it and add a new pair, or explicitly review/reopen the baseline.');
 for(const pair of plan.pairs)if(pair.status==='completed'){
  const receipt=JSON.parse(readRegular(root,pair.receipt));if(receipt.pairId!==pair.id||receipt.status!=='completed'||!resultIsCompleted(receipt.result)||!Array.isArray(receipt.testFiles)||receipt.testFiles.length!==2)throw Error('Invalid completed-pair evidence: '+pair.id);
  for(const row of pair.tests){const saved=receipt.testFiles.find(f=>f.path===row.path);if(!saved||digest(readRegular(root,row.path))!==saved.sha256)throw Error('Completed pair changed: '+pair.id+'. Create a new pair for new behavior.');}
 }
 return {root,baseline,...plan};
}
function selectTestFiles(plan,mode='all',id){if(mode==='pair'){const pair=plan.pairs.find(p=>p.id===id);if(!pair)throw Error('Unknown test pair: '+id);return pair.tests.map(t=>t.path);}if(!['active','completed','all'].includes(mode))throw Error('Unknown test selection.');const pairs=plan.pairs.filter(p=>mode==='all'||p.status===mode).flatMap(p=>p.tests.map(t=>t.path));return [...(mode==='active'?[]:plan.baselineFiles),...pairs].sort();}
module.exports={BASELINE,REGISTRY,digest,discoverTests,validateInventory,resultIsCompleted,loadTestPlan,selectTestFiles};

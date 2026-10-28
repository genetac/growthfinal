// Test stages.
//
// Every stage of implementation starts counting from 1. When a stage is finished, its tests are run (with the kept tests of
// earlier stages) and recorded in an archive ledger (tests/archive/stage-N.json) with their hashes and that result. The
// files are KEPT and rerun as regression tests (decision D2, 28 October 2026). Rows marked "deleted" were removed on
// 28 October 2026 before D2; the runner refuses a new file at such a path or with such content: restore the original
// from Git history and mark it "run" instead. A kept test that changes needs a recorded revision in its ledger.
// The current stage lives in tests/pairs/registry.json: one behavior + one boundaries file per change.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const ARCHIVE_DIR='tests/archive',REGISTRY='tests/pairs/registry.json';
const ignored=new Set(['helpers','fixtures','support','browser','artifacts','node_modules','archive','completed']);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function discoverTests(root,directory='tests'){
 return fs.readdirSync(path.join(root,directory),{withFileTypes:true}).flatMap(entry=>{const name=directory+'/'+entry.name;if(entry.isDirectory())return ignored.has(entry.name)?[]:discoverTests(root,name);return entry.isFile()&&/\.test\.(js|mjs|cjs)$/.test(name)?[name]:[];}).sort();
}
function testPath(value){if(typeof value!=='string'||!/^tests\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+\.test\.(js|mjs|cjs)$/.test(value)||value.split('/').some(p=>p==='.'||p==='..'))throw Error('Use a repository-relative test path without traversal.');return value;}
function resultIsCompleted(r){return r&&['total','passed','failed','skipped','cancelled'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)&&r.total>0&&r.passed>0&&r.failed===0&&r.cancelled===0&&r.total===r.passed+r.skipped;}
function validateArchive(stage){
 if(stage.schemaVersion!==1||stage.status!=='archived'||!Number.isSafeInteger(stage.stage)||stage.stage<1||!resultIsCompleted(stage.lastRun)||!Array.isArray(stage.files)||!stage.files.length)throw Error('An archived stage needs its number, its last passing run and its files.');
 for(const row of stage.files){testPath(row.path);if(!/^[a-f0-9]{64}$/.test(row.sha256)||!['run','retired','deleted'].includes(row.state))throw Error('Invalid archived test entry: '+row.path);if(row.state==='retired'&&!(typeof row.why==='string'&&row.why.trim()))throw Error('A retired test needs the reason: '+row.path);}
}
function validateInventory(archives,registry,discovered){
 if(!Array.isArray(archives))throw Error('Archived stages are required.');
 if(registry.schemaVersion!==1||!Number.isSafeInteger(registry.stage)||!Array.isArray(registry.pairs))throw Error('A current-stage registry with its stage number is required.');
 const used=new Set(),ids=new Set();const add=file=>{testPath(file);if(used.has(file))throw Error('Test registered twice: '+file);used.add(file);};
 const gone=new Map(),goneHash=new Map();
 for(const stage of archives){validateArchive(stage);if(stage.stage>=registry.stage)throw Error('The current stage must come after every archived stage.');for(const row of stage.files){if(row.state==='deleted'){gone.set(row.path,stage.stage);goneHash.set(row.sha256,row.path);}else add(row.path);}}
 for(const file of discovered)if(gone.has(file))throw Error('Test '+file+' was finished in stage '+gone.get(file)+' and deleted. It can be restored from Git history (commit 24c3cb5^) and marked "run" in the stage ledger, or new behaviour gets a new test in the current stage.');
 for(const pair of registry.pairs){
  if(typeof pair.id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pair.id)||pair.id.length>70||ids.has(pair.id))throw Error('Use unique stable pair identifiers.');ids.add(pair.id);
  if(!['active','completed'].includes(pair.status)||typeof pair.purpose!=='string'||!pair.purpose.trim())throw Error('A pair needs a purpose and active/completed state.');
  if(!Array.isArray(pair.tests)||pair.tests.length!==2||new Set(pair.tests.map(t=>t.role)).size!==2||pair.tests.some(t=>!['behavior','boundaries'].includes(t.role)))throw Error('Each change needs exactly two test files: behavior and boundaries.');
  for(const row of pair.tests){add(row.path);if(!row.path.startsWith('tests/pairs/'+pair.id+'/'))throw Error('Keep each pair inside its named folder.');}
  if(pair.status==='completed'&&(typeof pair.receipt!=='string'||!/^tests\/completed\/[a-z0-9.-]+\.json$/.test(pair.receipt)))throw Error('A completed pair needs a preserved run receipt.');
 }
 const actual=new Set(discovered);for(const file of used)if(!actual.has(file))throw Error('Registered test is missing: '+file);for(const file of actual)if(!used.has(file))throw Error('Unregistered test: '+file+'. Add it as a behavior/boundaries pair.');
 return {archives,stage:registry.stage,pairs:registry.pairs};
}
function readRegular(root,relative){const file=path.resolve(root,relative),prefix=path.resolve(root)+path.sep;if(!file.startsWith(prefix)||!fs.lstatSync(file).isFile()||!fs.realpathSync(file).startsWith(prefix))throw Error('Test inputs must be regular repository files.');return fs.readFileSync(file);}
function readArchives(root){
 const dir=path.join(root,ARCHIVE_DIR);if(!fs.existsSync(dir))return [];
 return fs.readdirSync(dir).filter(n=>/^stage-\d+\.json$/.test(n)).sort((a,b)=>parseInt(a.slice(6))-parseInt(b.slice(6))).map(n=>JSON.parse(readRegular(root,ARCHIVE_DIR+'/'+n)));
}
function loadTestPlan(root){
 root=path.resolve(root);const archives=readArchives(root),registry=JSON.parse(readRegular(root,REGISTRY)),discovered=discoverTests(root),plan=validateInventory(archives,registry,discovered);
 const deletedHashes=new Map(archives.flatMap(s=>s.files.filter(f=>f.state==='deleted').map(f=>[f.sha256,f.path])));
 for(const file of discovered){const h=digest(readRegular(root,file));if(deletedHashes.has(h))throw Error('Test '+file+' is a copy of '+deletedHashes.get(h)+', which was deleted on 28 October 2026. Restore the original and mark it "run" in the stage ledger instead of copying it.');}
 for(const stage of archives)for(const row of stage.files)if(row.state!=='deleted'&&digest(readRegular(root,row.path))!==row.sha256)throw Error('Archived test changed: '+row.path+' (stage '+stage.stage+'). Archived tests are records; put new behavior in a current-stage pair, or record an explicit revision in the stage ledger.');
 for(const pair of plan.pairs)if(pair.status==='completed'){
  const receipt=JSON.parse(readRegular(root,pair.receipt));if(receipt.pairId!==pair.id||receipt.status!=='completed'||!resultIsCompleted(receipt.result)||!Array.isArray(receipt.testFiles)||receipt.testFiles.length!==2)throw Error('Invalid completed-pair evidence: '+pair.id);
  for(const row of pair.tests){const saved=receipt.testFiles.find(f=>f.path===row.path);if(!saved||digest(readRegular(root,row.path))!==saved.sha256)throw Error('Completed pair changed: '+pair.id+'. Create a new pair for new behavior.');}
 }
 return {root,...plan,archivedFiles:archives.flatMap(s=>s.files.filter(f=>f.state==='run').map(f=>f.path)),retiredFiles:archives.flatMap(s=>s.files.filter(f=>f.state==='retired').map(f=>f.path))};
}
/** current = this stage's pairs; active/completed = by status; pair = one; archive = archived tests still run; all = archive + current. */
function selectTestFiles(plan,mode='current',id){
 if(mode==='pair'){const pair=plan.pairs.find(p=>p.id===id);if(!pair)throw Error('Unknown test pair: '+id);return pair.tests.map(t=>t.path);}
 if(!['current','active','completed','archive','all'].includes(mode))throw Error('Unknown test selection.');
 const pairs=plan.pairs.filter(p=>mode==='current'||mode==='all'||p.status===mode).flatMap(p=>p.tests.map(t=>t.path));
 if(mode==='archive')return [...plan.archivedFiles].sort();
 return [...(mode==='all'?plan.archivedFiles:[]),...pairs].sort();
}
module.exports={ARCHIVE_DIR,REGISTRY,digest,discoverTests,validateInventory,validateArchive,resultIsCompleted,loadTestPlan,selectTestFiles};

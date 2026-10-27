import {readFileSync,writeFileSync,renameSync,rmSync,readdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync,execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{loadTestPlan,selectTestFiles,digest,resultIsCompleted,REGISTRY}=require('../tests/test-workflow.cjs');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
try{
 const [id,...extra]=process.argv.slice(2);if(!id||extra.length)throw Error('Use: node scripts/complete-test-pair.mjs <pair-id>');
 const before=readFileSync(resolve(root,REGISTRY),'utf8'),plan=loadTestPlan(root),files=selectTestFiles(plan,'pair',id);
 const sourceHashes=files.map(path=>({path,sha256:digest(readFileSync(resolve(root,path)))}));
 const args=['--test','--test-reporter=tap','--test-concurrency=2','--test-timeout=120000',...files],childEnv={...process.env};delete childEnv.NODE_TEST_CONTEXT;const run=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',maxBuffer:32*1024*1024,env:childEnv});
 process.stdout.write(run.stdout||'');process.stderr.write(run.stderr||'');
 const counts={};for(const [key,name]of [['total','tests'],['passed','pass'],['failed','fail'],['skipped','skipped'],['cancelled','cancelled']]){const matches=[...(run.stdout||'').matchAll(new RegExp('^# '+name+' (\\d+)$','gm'))];counts[key]=matches.length?Number(matches.at(-1)[1]):NaN;}
 if(run.status!==0||run.error||!resultIsCompleted(counts))throw Error('Pair did not complete successfully. Its active state and prior receipts are preserved.');
 if(readFileSync(resolve(root,REGISTRY),'utf8')!==before)throw Error('Registry changed during the run. Review it before recording completion.');if(sourceHashes.some(row=>digest(readFileSync(resolve(root,row.path)))!==row.sha256))throw Error('Test files changed during the run. Review and run the pair again.');
 const completedAt=new Date().toISOString(),receiptPath='tests/completed/'+id+'-'+completedAt.replace(/[^0-9]/g,'')+'.json';
 let sourceBaseCommit=null;try{sourceBaseCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{}
 const receipt={schemaVersion:1,pairId:id,status:'completed',completedAt,sourceBaseCommit,scope:'Controlled run against the working tree; test-file hashes pin this pair. This is not live-provider acceptance.',node:process.version,command:['node',...args].join(' '),result:counts,runLogSha256:digest((run.stdout||'')+(run.stderr||'')),testFiles:sourceHashes};
 const registry=JSON.parse(before),pair=registry.pairs.find(p=>p.id===id);pair.status='completed';pair.receipt=receiptPath;
 writeFileSync(resolve(root,receiptPath),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});const temporary=resolve(root,REGISTRY+'.pending-'+crypto.randomUUID());writeFileSync(temporary,JSON.stringify(registry,null,2)+'\n',{flag:'wx'});renameSync(temporary,resolve(root,REGISTRY));
 // Retire: completed tests are not kept or re-run. The receipt pins their hashes; Git keeps the files.
 for(const file of files)rmSync(resolve(root,file));const folder=resolve(root,'tests/pairs',id);try{if(!readdirSync(folder).length)rmSync(folder,{recursive:true});}catch{}
 console.log('Completed and retired '+id+'; receipt: '+receiptPath+' (test files recoverable from Git at '+(sourceBaseCommit||'the current commit')+').');
}catch(error){console.error(error.message);process.exitCode=1;}

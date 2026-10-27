const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {parseArgs}=require('node:util');
const {loadTestPlan,selectTestFiles}=require('./test-workflow.cjs');

function main(args=process.argv.slice(2)) {
 const {values}=parseArgs({args,options:{active:{type:'boolean'},completed:{type:'boolean'},all:{type:'boolean'},pair:{type:'string'},list:{type:'boolean'},summary:{type:'boolean'}}});
 const modes=['active','completed','all','pair'].filter(key=>values[key]);
 if(modes.length>1)throw Error('Choose one of --active, --completed, --all or --pair <id>.');
 // Default: active work only. --list enumerates every test file still present.
 const plan=loadTestPlan(path.resolve(__dirname,'..')),mode=modes[0]||(values.list?'all':'active'),files=selectTestFiles(plan,mode,values.pair);
 if(values.summary){console.log(JSON.stringify({mode,selectedFiles:files.length,retainedFiles:plan.baselineFiles,retiredBaselineFiles:plan.retiredBaselineFiles,activePairs:plan.pairs.filter(p=>p.status==='active').map(p=>p.id),completedPairs:plan.pairs.filter(p=>p.status==='completed').map(p=>p.id),historicalResult:plan.baseline.result,boundary:'Historical results are not a new run.'},null,2));return 0;}
 if(values.list){if(files.length)process.stdout.write(files.join('\n')+'\n');return 0;}
 if(!files.length){console.log('No active test pairs. No tests were executed. Completed pairs are retired: their receipts are in tests/completed/.');return 0;}
 const result=spawnSync(process.execPath,['--test','--test-concurrency=4','--test-timeout=120000',...files],{cwd:plan.root,stdio:'inherit',env:process.env});
 if(result.error)console.error(result.error.message);
 return result.status??1;
}
if(require.main===module){try{process.exitCode=main();}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={main};

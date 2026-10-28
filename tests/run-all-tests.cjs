const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {parseArgs}=require('node:util');
const {loadTestPlan,selectTestFiles}=require('./test-workflow.cjs');

// Default: the current stage only, so counting starts from 1 at every stage.
//   --active / --completed   current-stage pairs by status     --pair <id>   one pair
//   --archive                 tests of finished stages           --all         archive + current stage (release checks)
//   --list                    list files (without a mode: every runnable file, for inventories)
function main(args=process.argv.slice(2)) {
 const {values}=parseArgs({args,options:{active:{type:'boolean'},completed:{type:'boolean'},archive:{type:'boolean'},all:{type:'boolean'},pair:{type:'string'},list:{type:'boolean'},summary:{type:'boolean'}}});
 const modes=['active','completed','archive','all','pair'].filter(key=>values[key]);
 if(modes.length>1)throw Error('Choose one of --active, --completed, --archive, --all or --pair <id>.');
 const plan=loadTestPlan(path.resolve(__dirname,'..')),mode=modes[0]||(values.list?'all':'current'),files=selectTestFiles(plan,mode,values.pair);
 if(values.summary){console.log(JSON.stringify({stage:plan.stage,mode,selectedFiles:files.length,currentPairs:plan.pairs.map(p=>({id:p.id,status:p.status})),archivedStages:plan.archives.map(s=>({stage:s.stage,files:s.files.length,deleted:s.files.filter(f=>f.state==='deleted').length,lastRun:s.lastRun})),rule:'Finished tests are deleted and never run again; their recorded result is evidence of that run only.'},null,2));return 0;}
 if(values.list){if(files.length)process.stdout.write(files.join('\n')+'\n');return 0;}
 if(!files.length){console.log(`Stage ${plan.stage} has no tests yet. Nothing was run. Finished stages are deleted and are not run again.`);return 0;}
 const result=spawnSync(process.execPath,['--test','--test-concurrency=4','--test-timeout=120000',...files],{cwd:plan.root,stdio:'inherit',env:process.env});
 if(result.error)console.error(result.error.message);
 return result.status??1;
}
if(require.main===module){try{process.exitCode=main();}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={main};

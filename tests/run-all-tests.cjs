const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {parseArgs}=require('node:util');
const {loadTestPlan,selectTestFiles}=require('./test-workflow.cjs');
const {inspectPhpRuntime,needsPhp}=require('../scripts/check-php-runtime.cjs');

// Default: the current stage only, so counting starts from 1 at every stage.
//   --active / --completed   current-stage pairs by status     --pair <id>   one pair
//   --archive (--regression)  kept tests of finished stages      --all         regression + current stage (release checks)
//   --list                    list files (without a mode: every runnable file, for inventories)
function main(args=process.argv.slice(2)) {
 const {values}=parseArgs({args,options:{active:{type:'boolean'},completed:{type:'boolean'},archive:{type:'boolean'},regression:{type:'boolean'},all:{type:'boolean'},pair:{type:'string'},list:{type:'boolean'},summary:{type:'boolean'}}});
 if(values.regression)values.archive=true;
 const modes=['active','completed','archive','all','pair'].filter(key=>values[key]);
 if(modes.length>1)throw Error('Choose one of --active, --completed, --archive, --all or --pair <id>.');
 const plan=loadTestPlan(path.resolve(__dirname,'..')),mode=modes[0]||(values.list?'all':'current'),files=selectTestFiles(plan,mode,values.pair);
 if(values.summary){console.log(JSON.stringify({stage:plan.stage,mode,selectedFiles:files.length,currentPairs:plan.pairs.map(p=>({id:p.id,status:p.status})),archivedStages:plan.archives.map(s=>({stage:s.stage,files:s.files.length,kept:s.files.filter(f=>f.state==='run').length,deleted:s.files.filter(f=>f.state==='deleted').length,lastRun:s.lastRun})),rule:'Stages count from 1. Finished stages are recorded and their tests are kept and rerun as regression tests (--regression, --all). Tests deleted on 28 October 2026 stay deleted unless restored from Git history.'},null,2));return 0;}
 if(values.list){if(files.length)process.stdout.write(files.join('\n')+'\n');return 0;}
 if(!files.length){console.log(`Stage ${plan.stage} has no tests yet. Nothing was run. Kept tests of finished stages run with --regression.`);return 0;}
 if(needsPhp(files)){const php=inspectPhpRuntime();if(!php.ok){console.error('Test prerequisites are incomplete. No selected tests were run.\n'+php.message);return 1;}console.log(php.message);}
 const env={...process.env};delete env.NODE_TEST_CONTEXT;
 const result=spawnSync(process.execPath,['--test','--test-concurrency=4','--test-timeout=120000',...files],{cwd:plan.root,stdio:'inherit',env});
 if(result.error)console.error(result.error.message);
 return result.status??1;
}
if(require.main===module){try{process.exitCode=main();}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={main};

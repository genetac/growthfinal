import {spawnSync} from 'node:child_process';
import {cpSync,existsSync} from 'node:fs';
if(!existsSync('.env.local'))throw Error('Run node scripts/runtime-setup.mjs before building.');
process.loadEnvFile('.env.local');
function run(args){const result=spawnSync(process.execPath,args,{stdio:'inherit',env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'}});if(result.status!==0)process.exit(result.status||1);}
run(['node_modules/prisma/build/index.js','generate']);
run(['node_modules/next/dist/bin/next','build']);
cpSync('.next/static','.next/standalone/.next/static',{recursive:true});
cpSync('public','.next/standalone/public',{recursive:true});

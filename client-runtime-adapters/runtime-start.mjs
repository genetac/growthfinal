import {existsSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
if(!existsSync(join(root,'.env.local'))||!existsSync(join(root,'.next/standalone/server.js'))){console.error('Run node scripts/runtime-setup.mjs, install dependencies and npm run build first.');process.exitCode=1;}
else {process.loadEnvFile(join(root,'.env.local'));const child=spawn(process.execPath,['.next/standalone/server.js'],{cwd:root,stdio:'inherit',env:{...process.env,NODE_ENV:'production',HOSTNAME:process.env.CLIENT_BIND_HOST||'0.0.0.0',PORT:process.env.PORT||'3000'}});child.on('exit',code=>process.exitCode=code??1);child.on('error',()=>{console.error('The Node runtime could not start.');process.exitCode=1;});}

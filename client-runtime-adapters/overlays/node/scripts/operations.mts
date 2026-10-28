#!/usr/bin/env node
// Client operations from the installed kit folder (plan Phase 11), with the installation's own .env.local:
//   npm run backup [-- DIR]                       consistent copies of both databases into db/backups (or DIR)
//   npm run restore:check -- APP.db ENGAGEMENT.db  checks backup files can be restored (opens only those files)
//   npm run integrity                             read-only ledger check (after a restore, an update, or when in doubt)
import {existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');process.chdir(root);
if(existsSync(resolve(root,'.env.local')))process.loadEnvFile(resolve(root,'.env.local'));
const [cmd,...args]=process.argv.slice(2);
const ops=await import('../src/lib/engagement-operations');
const {db}=await import('../src/lib/db');
try{
 if(cmd==='backup')console.log(JSON.stringify(await ops.backup(args[0])));
 else if(cmd==='restore-check'){if(args.length<2)throw Error('Give the site database backup and the engagement backup.');const r=ops.restoreCheck(resolve(args[0]),resolve(args[1]));console.log(JSON.stringify(r));if(!r.ok)process.exitCode=1;}
 else if(cmd==='integrity'){const r=await ops.integrity();console.log(JSON.stringify(r));if(!r.ok)process.exitCode=1;}
 else{console.error('usage: operations.mts backup [dir] | restore-check APP.db ENGAGEMENT.db | integrity');process.exitCode=2;}
}catch(e){console.error(e instanceof Error?e.message:String(e));process.exitCode=1;}
finally{await db.$disconnect();}

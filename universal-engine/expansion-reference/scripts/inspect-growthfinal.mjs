/** Read-only compatibility inspection. This script never changes the checkout. */
import {readFileSync,existsSync,statSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=process.argv[2];
if(!root){console.error('Usage: node scripts/inspect-growthfinal.mjs /path/to/growthfinal');process.exitCode=2;}
else {
 const dir=resolve(root);if(!existsSync(dir)||!statSync(dir).isDirectory())throw new Error('checkout directory unavailable');
 const refs=[
  ['AGENTS.md','b1bee9b6cc34cd868c28090c9cc7e7b65e1a7a68'],
  ['lib/solution-catalog.ts','0953c5f47e408d41ce7f06447c5ec013774c5a14'],
  ['client-runtime-adapters/kernel/node/runtime.ts','721c038531c6cf9b59f0aa94f476594cecb96962'],
  ['client-runtime-adapters/modules/inventory/module.json','91cf055fa6ef07f66eacc9a9bee6542e92b1b1c8'],
  ['client-runtime-adapters/modules/operations/module.json','c2d57a65005955a858e67ed688462b55a3d76cbe'],
  ['scripts/generate-client-module-packs.mjs','a5e0f4498e3aed0c0de0621f09b941aea423b426']
 ];
 const files=refs.map(([path,referenceGitBlob])=>{const file=join(dir,path);if(!existsSync(file))return {path,status:'missing',referenceGitBlob};const bytes=readFileSync(file);const header=Buffer.from(`blob ${bytes.length}\0`);const localGitBlob=createHash('sha1').update(header).update(bytes).digest('hex');return {path,status:localGitBlob===referenceGitBlob?'matches-reference':'changed-review-required',referenceGitBlob,localGitBlob};});
 const commit=spawnSync('git',['-C',dir,'rev-parse','HEAD'],{encoding:'utf8',timeout:5000});
 process.stdout.write(JSON.stringify({readOnly:true,checkout:dir,head:commit.status===0?commit.stdout.trim():null,referenceCommit:'51de89019245b27addf8a016a237dc6b162d8978',files,
  interpretation:'A match is source identity only, not functional compatibility; changes or CRLF can change file hashes. Review current uncommitted work and all release gates.'},null,2)+'\n');
 if(files.some(f=>f.status==='missing'))process.exitCode=1;
}

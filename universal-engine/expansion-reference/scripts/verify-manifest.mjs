import {readFileSync,lstatSync,readdirSync} from 'node:fs';
import {resolve,relative,sep,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=resolve(fileURLToPath(new URL('..',import.meta.url))),manifest=readFileSync(join(root,'MANIFEST.sha256'),'utf8');
const entries=new Map();
for(const line of manifest.trimEnd().split('\n')){
 const m=line.match(/^([a-f0-9]{64})  ([^\r\n]+)$/);if(!m||entries.has(m[2])||m[2].includes('\\')||m[2].split('/').some(p=>p==='..'||p==='.'||!p))throw new Error('invalid manifest');
 const path=resolve(root,m[2]);if(!path.startsWith(root+sep)||lstatSync(path).isSymbolicLink())throw new Error('unsafe manifest path');
 if(createHash('sha256').update(readFileSync(path)).digest('hex')!==m[1])throw new Error(`hash mismatch: ${m[2]}`);entries.set(m[2],true);
}
function walk(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){if(['.git','node_modules','__pycache__'].includes(entry.name))continue;const path=join(dir,entry.name);if(entry.isSymbolicLink())throw new Error('symlink in package');if(entry.isDirectory())walk(path);else if(entry.isFile()){const name=relative(root,path).split(sep).join('/');if(name!=='MANIFEST.sha256'&&!entries.has(name))throw new Error(`unmanifested file: ${name}`);}}}
walk(root);process.stdout.write(`Manifest verified: ${entries.size} files.\n`);

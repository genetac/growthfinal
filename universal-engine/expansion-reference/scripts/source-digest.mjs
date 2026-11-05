import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,lstatSync} from 'node:fs';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
export function sourceDigest(){const files=[];function walk(path){if(lstatSync(path).isSymbolicLink())throw new Error('source symlink refused');if(lstatSync(path).isDirectory())for(const entry of readdirSync(path).sort())walk(join(path,entry));else files.push(path);}
 for(const directory of ['src','bin','capabilities','frameworks','adapters','data','integration','deploy','scripts'])walk(join(root,directory));files.push(join(root,'package.json'));const h=createHash('sha256');for(const path of files.sort()){h.update(relative(root,path).replaceAll('\\','/')+'\0');h.update(readFileSync(path));h.update('\0');}return {algorithm:'sha256',sourceSha256:h.digest('hex'),files:files.length,scope:'src, bin, capabilities, frameworks, adapters, data, integration, deploy, scripts and package.json; docs, fixtures, tests and distribution manifest are independently covered by MANIFEST.sha256'};}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])process.stdout.write(JSON.stringify(sourceDigest())+'\n');

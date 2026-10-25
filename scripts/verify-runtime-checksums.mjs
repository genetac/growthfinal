import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const root=process.cwd();
const manifestPath=resolve(root,'manifest.json'), gatePath=resolve(root,'release-safety-manifest-v9584.json');
if(!existsSync(manifestPath)||!existsSync(gatePath)) throw new Error('Unified root is missing its manifest or release-safety manifest.');
const manifest=JSON.parse(readFileSync(manifestPath,'utf8')), gate=JSON.parse(readFileSync(gatePath,'utf8'));
if(gate.version!==manifest.version) throw new Error(`Release-safety version ${gate.version} does not match manifest ${manifest.version}.`);
const checksumPath=resolve(root,gate.checksumsFile||'runtime-file-checksums-v9660.sha256'); if(!existsSync(checksumPath)) throw new Error(`Missing ${gate.checksumsFile}.`);
const expected=new Map(readFileSync(checksumPath,'utf8').split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(line=>{const m=line.match(/^([a-f0-9]{64})\s+\*?(.+)$/i);if(!m)throw new Error(`Invalid checksum line: ${line}`);return [m[2],m[1].toLowerCase()];}));
for(const file of gate.requiredRuntimeFiles||[]){const p=resolve(root,file);if(!existsSync(p))throw new Error(`Missing required runtime file ${file}.`);const wanted=expected.get(file);if(!wanted)throw new Error(`No checksum for ${file}.`);const actual=createHash('sha256').update(readFileSync(p)).digest('hex');if(actual!==wanted)throw new Error(`${file} checksum mismatch.`);}
if(existsSync(resolve(root,'chrome-extension'))||existsSync(resolve(root,'growth-os-core/apps/extension'))) throw new Error('Duplicate Scout tree detected.');
console.log('Verified runtime checksums for the one canonical unified Scout root.');

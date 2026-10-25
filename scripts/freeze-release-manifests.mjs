#!/usr/bin/env node
/** Explicit release operation; CI only verifies these manifests. */
import {readFileSync,writeFileSync,lstatSync,existsSync} from 'node:fs';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import {parseArgs} from 'node:util';
const {values}=parseArgs({options:{operation:{type:'string'},reason:{type:'string'}}});
const operation=values.operation?.trim()||'engine-integrity release';
const reason=values.reason?.trim()||'Current source inventory; immutable SQL preserved; current behavioral regression and artifact checks.';
const excluded=new Set(['SHA256SUMS.txt','SHA256SUMS-COMMERCIAL.txt','COMMERCIAL-CLEAN-MANIFEST.json']);
const names=[...new Set(execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8',maxBuffer:16*1024*1024}).split('\0').filter(Boolean))].filter(name=>!excluded.has(name)&&!name.startsWith('public/downloads/')&&!name.startsWith('scout/dist/')&&existsSync(name)&&lstatSync(name).isFile()).sort();
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');const files=names.map(path=>{const bytes=readFileSync(path);return {path,size:bytes.length,sha256:digest(bytes)};});
const manifest={schemaVersion:2,product:'Growth OS Commercial',release:JSON.parse(readFileSync('product.config.json','utf8')).unifiedVersion,generatedAt:new Date().toISOString(),fileCount:files.length+1,platformCertification:'See docs/current/VALIDATION.md and scoped verification records; controlled tests do not certify live providers or production.',reFreeze:{operation,reason},files};
writeFileSync('COMMERCIAL-CLEAN-MANIFEST.json',JSON.stringify(manifest,null,2)+'\n');files.push({path:'COMMERCIAL-CLEAN-MANIFEST.json',sha256:digest(readFileSync('COMMERCIAL-CLEAN-MANIFEST.json'))});const text=files.sort((a,b)=>a.path.localeCompare(b.path,'en')).map(row=>row.sha256+'  '+row.path).join('\n')+'\n';for(const path of ['SHA256SUMS.txt','SHA256SUMS-COMMERCIAL.txt'])writeFileSync(path,text);console.log(JSON.stringify({status:'FROZEN',files:files.length}));

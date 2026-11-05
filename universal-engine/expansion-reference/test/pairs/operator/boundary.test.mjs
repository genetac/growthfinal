import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
// Repair 2026-11-05 (Windows audit): script paths use fileURLToPath; POSIX mode and signal assertions run where those exist.
import {createKeyfile,loadCodec} from '../../../src/operator-config.mjs';
test('operator secrets cannot be overwritten and insecure secret file permissions fail',()=>{const dir=mkdtempSync(join(tmpdir(),'gf-operator-bound-')),key=join(dir,'keys.json');try{createKeyfile(key);const before=readFileSync(key);assert.throws(()=>createKeyfile(key),/EEXIST/);assert.deepEqual(readFileSync(key),before);chmodSync(key,0o644);if(process.platform!=='win32')assert.throws(()=>loadCodec(key),/permissions/);assert.throws(()=>execFileSync(process.execPath,[fileURLToPath(new URL('../../../bin/operator.mjs',import.meta.url)),'init','--db','relative.db'],{stdio:'pipe'}));}finally{rmSync(dir,{recursive:true,force:true});}});

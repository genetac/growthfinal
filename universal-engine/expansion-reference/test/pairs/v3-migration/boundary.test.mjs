import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
test('a changed version-2 migration checksum blocks version-3 DDL and preserves its old version',()=>{const dir=mkdtempSync(join(tmpdir(),'gf-upgrade-reject-')),path=join(dir,'legacy.sqlite');try{const db=new DatabaseSync(path);db.exec(readFileSync(new URL('../../../fixtures/schema-v2.sql',import.meta.url),'utf8'));db.prepare('UPDATE mw_migrations SET checksum=? WHERE version=2').run('changed');db.close();assert.throws(()=>new ModuleWorkspace(path),/checksum/);const check=new DatabaseSync(path);try{assert.equal(check.prepare('SELECT version FROM mw_schema').get().version,2);assert.equal(check.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='mw_amendments'").get().n,0);}finally{check.close();}}finally{rmSync(dir,{recursive:true,force:true});}});

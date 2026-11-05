import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
test('unversioned or newer workspace schema is refused without automatic migration',()=>{
 const dir=mkdtempSync(join(tmpdir(),'growth-schema-'));try{
  for(const [name,ddl,err] of [['old','CREATE TABLE mw_installations(id TEXT)',/unversioned/],['future','CREATE TABLE mw_schema(id INTEGER PRIMARY KEY,version INTEGER); INSERT INTO mw_schema VALUES(1,99)',/unsupported/]]){
   const path=join(dir,`${name}.sqlite`),db=new DatabaseSync(path);db.exec(ddl);db.close();assert.throws(()=>new ModuleWorkspace(path),err);
   const inspect=new DatabaseSync(path);try{assert.equal(inspect.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='mw_records'").get().n,0);}finally{inspect.close();}
  }
 }finally{rmSync(dir,{recursive:true,force:true});}
});

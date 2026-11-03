import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {SqliteEngagement} from '../../../engagement/adapters/sqlite/store.ts';
import {ContactStore} from '../../../engagement/adapters/sqlite/contacts.ts';

export function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'contact-export-')),path=join(dir,'db.sqlite');
 const db=new DatabaseSync(path);db.exec('PRAGMA journal_mode=WAL');
 const other=new DatabaseSync(path);other.exec('PRAGMA busy_timeout=0');
 const engine=new SqliteEngagement(db,'a');engine.migrate();
 const contact=new ContactStore(engine).ensure({name:'Original',email:'original@example.test',createdFrom:'staff',now:'2026-11-02T12:00:00Z'}).contact;
 t.after(()=>{db.close();other.close();rmSync(dir,{recursive:true,force:true});});
 return {db,other,engine,id:contact.id};
}

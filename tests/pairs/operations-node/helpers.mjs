import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {adminHandlers,publicHandlers} from '../../../client-runtime-adapters/kernel/node/http.ts';
import {OperationsStore} from '../../../client-runtime-adapters/modules/operations/store.ts';
import {api} from '../../../client-runtime-adapters/modules/operations/api.ts';
/** An operations store on a real database file, so backups and drills touch the filesystem. */
export function opsFixture(t,clock){
 const dir=mkdtempSync(join(tmpdir(),'ops-')),dbFile=join(dir,'engagement.db'),db=new DatabaseSync(dbFile);db.exec('PRAGMA journal_mode=WAL');
 const store=new OperationsStore(db,'local',{dbFile,backupDir:join(dir,'backups')});store.migrate();t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
 const deps=owner=>({store:()=>store,requireClientModule:()=>null,can:async()=>true,isAdmin:async()=>owner,cmsActor:async()=>'owner',clock,limit:()=>({limited:false,retryAfterSec:1})});
 const call=async(body,owner=true)=>{const r=await adminHandlers(api,deps(owner)).POST(new Request('https://c.test/x',{method:'POST',headers:{'content-type':'application/json',origin:'https://c.test'},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};};
 const query=async(q,owner=true)=>(await (await adminHandlers(api,deps(owner)).GET(new Request('https://c.test/x?query='+q))).json());
 const status=async()=>(await (await publicHandlers(api,deps(false)).GET(new Request('https://c.test/x?query=status'))).json());
 return {dir,db,store,call,query,status};
}

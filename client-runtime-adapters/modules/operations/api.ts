import path from 'node:path';
import {moduleStore,moduleDatabaseFile} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {OperationsStore} from './store.ts';

const env=()=>(globalThis as {process?:{env:Record<string,string|undefined>}}).process?.env??{};
export const store=()=>moduleStore('operations',(db,tenant)=>{const file=moduleDatabaseFile();return new OperationsStore(db,tenant,{dbFile:file,backupDir:env().GROWTH_BACKUP_DIR?path.resolve(String(env().GROWTH_BACKUP_DIR)):path.join(path.dirname(file),'backups')});});
type B=Record<string,unknown>;
export const api:ModuleApi<OperationsStore>={
 module:'operations',permission:'settings',publicLimit:120,
 queries:{health:{run:({store,now})=>store.health(now)},backups:{run:({store})=>({backups:store.backups(),settings:store.settings()})}},
 commands:{
  backup:{owner:true,fields:[],run:({store,actor,now})=>store.backup(actor,now)},
  drill:{owner:true,fields:['id'],run:({store,actor,now},b:B)=>store.drill(String(b.id),actor,now)},
  configure:{owner:true,fields:['keep','maxAgeHours'],run:({store},b:B)=>store.configure(b.keep as number,b.maxAgeHours as number)},
 },
 /** Uptime monitors get only ok/warn/fail, never details. */
 publicQueries:{status:{run:({store,now})=>({status:store.health(now).status})}},
 ui:{title:'Operations',intro:'Take a consistent backup of the module database while the site runs, keep a fixed number of copies, and run a restore drill on a copy to prove a backup can be restored. Copy backups off this server (for example to encrypted cloud storage) as part of your hosting routine. Health warns about stale backups and items that need a person. This covers only the module database, not a whole-client restore: the main site database, uploaded files, secrets and offsite copies follow the backup routine of the host.',
  views:[{query:'health',title:'Health',columns:[{key:'name',label:'Check'},{key:'status',label:'Status'},{key:'detail',label:'Detail'}]},
   {query:'backups',title:'Backups',columns:[{key:'createdAt',label:'Taken'},{key:'file',label:'File'},{key:'bytes',label:'Bytes'},{key:'sha256',label:'SHA-256'},{key:'removed',label:'Removed'},{key:'lastDrill.ok',label:'Drill ok'},{key:'lastDrill.at',label:'Drilled'}],
    rowActions:[{command:'drill',label:'Restore drill',owner:true,map:{id:'id'}}]}],
  forms:[{command:'backup',owner:true,title:'Back up now (owner)',fields:[],submit:'Back up'},{command:'configure',owner:true,title:'Backup policy (owner)',fields:[{name:'keep',label:'Copies to keep',kind:'number',required:true},{name:'maxAgeHours',label:'Alert when older than (hours)',kind:'number',required:true}]}]},
};

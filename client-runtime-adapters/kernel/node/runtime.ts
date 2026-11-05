import path from 'node:path';
import {chmodSync,mkdirSync} from 'node:fs';
import type {DatabaseSync} from 'node:sqlite';

type Holder={db:DatabaseSync;stores:Map<string,unknown>};
const state=globalThis as typeof globalThis & {__growthModules?:Map<string,Holder>};

/** Resolves the client's engagement SQLite file, shared with other selected modules for operations and backup. */
export function moduleDatabaseFile():string{
 const url=process.env.DATABASE_URL||'';
 const dir=process.env.CLIENT_DATA_DIR?path.resolve(process.env.CLIENT_DATA_DIR):url.startsWith('file:')?path.dirname(path.resolve(url.slice(5))):path.resolve(process.cwd(),'db');
 return process.env.ENGAGEMENT_DB?path.resolve(process.env.ENGAGEMENT_DB):path.join(dir,'engagement.db');
}

/** The client's module database connection, shared with every pack (for the UE bridge delivery and operations). */
export function moduleDatabase():DatabaseSync{
 moduleStore('__kernel',(db,_tenant)=>({migrate(){},db}));
 return (state.__growthModules!.get(moduleDatabaseFile())!).db;
}

/** One connection per file, one migrated store per module. */
export function moduleStore<S extends {migrate():void}>(name:string,create:(db:DatabaseSync,tenant:string)=>S):S{
 const file=moduleDatabaseFile(),cache=state.__growthModules??=new Map<string,Holder>();
 let holder=cache.get(file);
 if(!holder){
  mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
  const builtin=(process as unknown as {getBuiltinModule:(id:string)=>typeof import('node:sqlite')}).getBuiltinModule('node:sqlite');
  if(!builtin?.DatabaseSync)throw Error('Node SQLite is unavailable.');
  const db=new builtin.DatabaseSync(file);
  try{db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');chmodSync(file,0o600);}catch(e){db.close();throw e;}
  holder={db,stores:new Map()};cache.set(file,holder);
 }
 const existing=holder.stores.get(name);if(existing)return existing as S;
 const store=create(holder.db,'local');store.migrate();holder.stores.set(name,store);return store;
}

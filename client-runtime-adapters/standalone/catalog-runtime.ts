import path from 'node:path';
import {chmodSync,mkdirSync} from 'node:fs';
import type {DatabaseSync} from 'node:sqlite';
import {SqliteCatalog} from './catalog-node.ts';

type Holder={db:DatabaseSync;store:SqliteCatalog};
const state=globalThis as typeof globalThis & {__growthCatalog?:Map<string,Holder>};
/** Catalog storage is independent of CRM, payments and inventory. Back up this SQLite file with its WAL. */
export function catalogRuntime():SqliteCatalog{
 const url=process.env.DATABASE_URL||'';
 const dir=process.env.CLIENT_DATA_DIR?path.resolve(process.env.CLIENT_DATA_DIR):url.startsWith('file:')?path.dirname(path.resolve(url.slice(5))):path.resolve(process.cwd(),'db');
 const file=process.env.ENGAGEMENT_DB?path.resolve(process.env.ENGAGEMENT_DB):path.join(dir,'engagement.db');
 const cache=state.__growthCatalog??=new Map<string,Holder>(),previous=cache.get(file);if(previous)return previous.store;
 mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
 const builtin=(process as unknown as {getBuiltinModule:(id:string)=>typeof import('node:sqlite')}).getBuiltinModule('node:sqlite');
 if(!builtin?.DatabaseSync)throw Error('Node SQLite is unavailable.');
 const db=new builtin.DatabaseSync(file);
 try{db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');chmodSync(file,0o600);const store=new SqliteCatalog(db,'local');store.migrate();cache.set(file,{db,store});return store;}
 catch(e){db.close();throw e;}
}

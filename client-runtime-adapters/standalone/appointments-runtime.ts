import path from 'node:path';
import {chmodSync,mkdirSync} from 'node:fs';
import type {DatabaseSync} from 'node:sqlite';
import {SqliteAppointments} from './appointments-node.ts';

type Holder={db:DatabaseSync;store:SqliteAppointments};
const state=globalThis as typeof globalThis & {__growthAppointments?:Map<string,Holder>};

/** Shares the client's engagement SQLite file for operations and backup, without starting CRM, loyalty or payments. */
export function appointmentsRuntime():SqliteAppointments{
 const url=process.env.DATABASE_URL||'';
 const dir=process.env.CLIENT_DATA_DIR?path.resolve(process.env.CLIENT_DATA_DIR):url.startsWith('file:')?path.dirname(path.resolve(url.slice(5))):path.resolve(process.cwd(),'db');
 const file=process.env.ENGAGEMENT_DB?path.resolve(process.env.ENGAGEMENT_DB):path.join(dir,'engagement.db');
 const cache=state.__growthAppointments??=new Map<string,Holder>();const previous=cache.get(file);if(previous)return previous.store;
 mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
 const builtin=(process as unknown as {getBuiltinModule:(id:string)=>typeof import('node:sqlite')}).getBuiltinModule('node:sqlite');
 if(!builtin?.DatabaseSync)throw Error('Node SQLite is unavailable.');
 const db=new builtin.DatabaseSync(file);
 try{db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');chmodSync(file,0o600);const store=new SqliteAppointments(db,'local');store.migrate();cache.set(file,{db,store});return store;}
 catch(e){db.close();throw e;}
}

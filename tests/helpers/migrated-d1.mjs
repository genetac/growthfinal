/** A fresh D1 shim with the full drizzle migration chain applied, wired as env.DB. */
import './alias-loader.mjs';
import {readFileSync,readdirSync} from 'node:fs';
import {createD1Shim} from './d1-shim.mjs';
import {configureTestDb} from './stub-db.mjs';
import {testBindings} from './stub-workers-env.mjs';

export function migratedD1(){
  const shim=createD1Shim({enforceD1Limits:true});
  const dir=new URL('../../drizzle/',import.meta.url);
  for(const file of readdirSync(dir).filter(name=>name.endsWith('.sql')).sort())
    shim.exec(readFileSync(new URL(file,dir),'utf8').replaceAll('--> statement-breakpoint',''));
  configureTestDb(shim);testBindings.DB=shim;
  return shim;
}
export {testBindings};

import test from 'node:test';import assert from 'node:assert/strict';import {existsSync,statSync} from 'node:fs';import {join} from 'node:path';import {DatabaseSync} from 'node:sqlite';import {catalogRuntime} from '../../../client-runtime-adapters/standalone/catalog-runtime.ts';import {SqliteCatalog} from '../../../client-runtime-adapters/standalone/catalog-node.ts';import {draft,now} from '../standalone-catalog-store/helpers.mjs';import {environment} from './helpers.mjs';
test('catalog survives reopening and a consistent SQLite backup of the client file',t=>{
 const dir=environment(t);process.env.CLIENT_DATA_DIR=dir;const store=catalogRuntime(),file=join(dir,'engagement.db');assert.ok(existsSync(file));assert.equal(statSync(file).mode&0o077,0);
 store.save('service',draft(),0,'catalog-save-0001','owner',now);store.change('service','publish',1,'catalog-publish-001','owner',now);
 const active=globalThis.__growthCatalog.get(file),backup=join(dir,'backup.db');active.db.exec("VACUUM INTO '"+backup.replaceAll("'","''")+"'");
 const copy=new DatabaseSync(backup),restored=new SqliteCatalog(copy,'local');assert.equal(restored.getPublic('service').variants[0].priceMinor,1299);assert.equal(restored.history('service').length,2);copy.close();
 active.db.close();globalThis.__growthCatalog.delete(file);assert.equal(catalogRuntime().getPublic('service').title,'Consultation');
});

import test from 'node:test';import assert from 'node:assert/strict';import {join} from 'node:path';import {catalogRuntime} from '../../../client-runtime-adapters/standalone/catalog-runtime.ts';import {draft,now} from '../standalone-catalog-store/helpers.mjs';import {environment} from './helpers.mjs';
test('separate client files do not share catalogs and an unusable path fails closed',t=>{
 const dir=environment(t);process.env.CLIENT_DATA_DIR=join(dir,'one');const first=catalogRuntime();first.save('service',draft(),0,'catalog-save-0001','owner',now);
 process.env.CLIENT_DATA_DIR=join(dir,'two');const second=catalogRuntime();assert.equal(second.getAdmin('service'),null);assert.equal(first.getAdmin('service').draft.title,'Consultation');
 process.env.ENGAGEMENT_DB=dir;assert.throws(()=>catalogRuntime());delete process.env.ENGAGEMENT_DB;assert.equal(catalogRuntime(),second);
});

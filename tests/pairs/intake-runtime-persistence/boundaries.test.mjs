import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {intakeRuntime} from '../../../client-runtime-adapters/standalone/intake-runtime.ts';
import {definition,now} from '../standalone-intake-store/helpers.mjs';
import {environment} from './helpers.mjs';
test('different client files do not share forms and an unusable database path fails closed',t=>{
 const dir=environment(t);process.env.CLIENT_DATA_DIR=join(dir,'one');const first=intakeRuntime();first.saveForm('request',definition,0,'owner',now);
 process.env.CLIENT_DATA_DIR=join(dir,'two');const second=intakeRuntime();assert.equal(second.getForm('request'),null);assert.equal(first.getForm('request').title,definition.title);
 process.env.ENGAGEMENT_DB=dir;assert.throws(()=>intakeRuntime());delete process.env.ENGAGEMENT_DB;
 assert.equal(intakeRuntime(),second);
});

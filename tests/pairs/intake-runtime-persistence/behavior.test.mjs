import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {intakeRuntime} from '../../../client-runtime-adapters/standalone/intake-runtime.ts';
import {SqliteIntake} from '../../../client-runtime-adapters/standalone/intake-node.ts';
import {definition,answers,now} from '../standalone-intake-store/helpers.mjs';
import {environment} from './helpers.mjs';
test('intake survives reopening and a consistent SQLite backup in the shared client data file',t=>{
 const dir=environment(t);process.env.CLIENT_DATA_DIR=dir;
 const store=intakeRuntime(),file=join(dir,'engagement.db');assert.ok(existsSync(file));
 store.saveForm('request',definition,0,'owner',now);const {id}=store.submit('request','request-token-001',answers,now);
 const active=globalThis.__growthIntake.get(file),backup=join(dir,'backup.db');active.db.exec("VACUUM INTO '"+backup.replaceAll("'","''")+"'");
 const copy=new DatabaseSync(backup),restored=new SqliteIntake(copy,'local');assert.equal(restored.getSubmission(id).answers.email,answers.email);copy.close();
 active.db.close();globalThis.__growthIntake.delete(file);assert.equal(intakeRuntime().getSubmission(id).answers.name,'Ada');
});

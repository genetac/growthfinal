// The standalone intake and appointments stores run on the Node module kernel: they are ScopedStores whose errors are
// ModuleErrors with unchanged codes, and Node kits that select them ship the kernel the store imports.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {ScopedStore,ModuleError} from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import {SqliteIntake,IntakeError} from '../../../client-runtime-adapters/standalone/intake-node.ts';
import {SqliteAppointments,AppointmentError} from '../../../client-runtime-adapters/standalone/appointments-node.ts';
import {clientModuleKernelFiles} from '../../../lib/client-module-packs.generated.ts';
import {build} from '../../helpers/standalone-crm.mjs';

test('both standalone stores are kernel stores, and their errors are module errors with the same codes',()=>{
 const db=new DatabaseSync(':memory:'),intake=new SqliteIntake(db,'local'),appointments=new SqliteAppointments(db,'local');intake.migrate();appointments.migrate();
 assert.ok(intake instanceof ScopedStore&&appointments instanceof ScopedStore);
 try{intake.submit('missing','token-0001',{},'2026-11-04T10:00:00.000Z');assert.fail('expected an error');}catch(e){assert.ok(e instanceof IntakeError&&e instanceof ModuleError);assert.deepEqual([e.name,e.code],['IntakeError','form_unavailable']);}
 try{appointments.findByToken('short');assert.fail('expected an error');}catch(e){assert.ok(e instanceof AppointmentError&&e instanceof ModuleError);assert.deepEqual([e.name,e.code],['AppointmentError','invalid_request']);}
 assert.throws(()=>new SqliteIntake(db,' '),e=>e instanceof IntakeError&&e.code==='invalid_tenant','the tenant check still raises the intake error');
});

test('a Node kit with intake or appointments ships the kernel its store imports',()=>{
 for(const id of ['intake','appointments']){
  const kit=build('node',[id]),store=kit.text(`src/lib/growth-${id}-store.ts`);
  assert.match(store,/from '\.\/growth-kernel';/,id);assert.doesNotMatch(store,/kernel\/node\/kernel\.ts/,id);
  for(const [path,source] of Object.entries(clientModuleKernelFiles))assert.equal(kit.text(path),source,id+' '+path);
 }
});

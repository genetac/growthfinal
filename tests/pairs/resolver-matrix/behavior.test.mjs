// Delivery plan W1-c: the resolver matrix. Each standalone module resolves alone with only the core added (CRM-only,
// loyalty-only with its accounts prerequisite, intake-only, appointments-only), none gives the core alone, all four
// together resolve without blockers on Node and on PHP, and every selection builds a kit carrying exactly its modules.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compileClientBackbone,backboneCoreModules} from '../../../lib/client-backbone.ts';
import {build} from '../../helpers/standalone-crm.mjs';

import {profile} from './helpers.mjs';
const core=['business','admin','content','media','seo'];
const ids=r=>r.modules.map(m=>m.id);

test('each standalone module resolves alone, none gives the core, and all four resolve together on both runtimes',()=>{
 assert.deepEqual([...backboneCoreModules].sort(),[...core].sort(),'the core is the shared site base');
 for(const runtime of ['node','php']){
  const cases=[[[],[]],[['crm'],['crm']],[['loyalty'],['accounts','loyalty']],[['intake'],['intake']],[['appointments'],['appointments']],[['crm','loyalty','intake','appointments'],['crm','accounts','loyalty','intake','appointments']]];
  for(const [chosen,added] of cases){
   const r=compileClientBackbone(profile(runtime,chosen));
   assert.deepEqual(ids(r).filter(id=>!core.includes(id)).sort(),[...added].sort(),runtime+' '+(chosen.join('+')||'none'));
   assert.deepEqual(r.blockers,[],runtime+' '+(chosen.join('+')||'none')+' has no blockers');
  }
 }
});

test('every matrix selection builds a kit with exactly its module sources',()=>{
 const marker={intake:'src/lib/growth-intake-store.ts',appointments:'src/lib/growth-appointments-store.ts'},phpMarker={intake:'almachaab-app/src/Growth/Intake.php',appointments:'almachaab-app/src/Growth/Appointments.php'};
 for(const chosen of [[],['intake'],['appointments'],['intake','appointments']]){
  const node=build('node',chosen),php=build('php',chosen);
  for(const id of ['intake','appointments']){
   assert.equal(node.output.has(marker[id]),chosen.includes(id),'node '+id+' for '+(chosen.join('+')||'none'));
   assert.equal(php.output.has(phpMarker[id]),chosen.includes(id),'php '+id+' for '+(chosen.join('+')||'none'));
  }
 }
});

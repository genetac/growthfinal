import test from 'node:test';
import assert from 'node:assert/strict';
import {WorkshopStore,normalizeProject,calculate,ENGINE} from '../../../client-runtime-adapters/modules/workshop/store.ts';
import {api} from '../../../client-runtime-adapters/modules/workshop/api.ts';
import {packFixture,key} from '../../helpers/module-pack.mjs';
import {chestFile,kitchenFile,randomProject,planProblems} from '../../helpers/workshop-fixtures.mjs';
const make=(db,t)=>new WorkshopStore(db,t);

test('the calibration chest imports as revision 1 and reproduces the configurator cut list, hardware, sheets and estimate',async t=>{
 const f=packFixture(t,make,api),staff=f.admin({owner:false});
 const first=await f.ok(staff,{action:'import-project',file:chestFile,currency:'EUR',requestKey:key()});
 assert.deepEqual([first.project,first.revision,first.engine,first.ready,first.boardSheets,first.hdfSheets,first.total],[1,1,ENGINE,true,1,1,'400.74 EUR']);
 assert.deepEqual(first.notStored,['exportedAt','mat.colBody','mat.colFront','meta.clientName'],'customer details and display colours are reported, not stored');
 const calibration=(await f.query(staff,'calibration',{project:'1'})).body;
 assert.equal(calibration.passed,true);assert.equal(calibration.checks.length,8);assert.ok(calibration.checks.every(c=>c.ok&&c.actual===c.expected));
 assert.deepEqual((await f.query(staff,'hardware',{project:'1'})).body.hardware.map(h=>[h.item,h.size,h.quantity]),[['Legs','',8],['Drawer runners (pairs)','350 mm',4],['Handles','',4]]);
 const sheets=(await f.query(staff,'sheets',{project:'1'})).body;
 assert.deepEqual(sheets.plans.map(p=>[p.material,p.sheets,p.pieces,p.tried,p.unplaced.length]),[['board',1,29,72,0],['hdf',1,8,72,0]]);
 const estimate=(await f.query(staff,'estimate',{project:'1'})).body;
 assert.deepEqual([estimate.cost,estimate.markup,estimate.net,estimate.vat,estimate.total,estimate.totalMinor],['275.99 EUR','55.20 EUR (20 %)','331.19 EUR','69.55 EUR (21 %)','400.74 EUR',40074]);
 assert.deepEqual(estimate.lines.slice(0,2).map(l=>l.quantity),['1 sheet','1 sheet']);
 assert.doesNotMatch(String(f.db.prepare('SELECT input_json FROM workshop_revisions').get().input_json),/clientName|colBody|#a7aeb0/);
});

test('a re-import and a size change each save the next revision, and earlier revisions keep their hashes',async t=>{
 const f=packFixture(t,make,api),staff=f.admin({owner:false});
 const one=await f.ok(staff,{action:'import-project',file:chestFile,currency:'EUR',requestKey:key()});
 const two=await f.ok(staff,{action:'import-project',file:kitchenFile,currency:'EUR',project:1,revision:1,requestKey:key()});
 assert.deepEqual([two.project,two.revision,two.boardSheets,two.hdfSheets,two.total],[1,2,5,2,'686.00 EUR']);
 const resize={action:'resize-module',project:1,revision:2,module:'m3',width:650,shift:true,requestKey:key()};
 const three=await f.ok(staff,resize);
 assert.equal(three.revision,3);
 assert.deepEqual(three.change,{module:'m3',from:{width:600,height:630,depth:360},to:{width:650,height:630,depth:360},shifted:['m4','m5']});
 assert.equal((await f.ok(staff,resize)).replayed,true,'a retried size change is saved once');
 const modules=(await f.query(staff,'modules',{project:'1'})).body;
 assert.equal(modules.revision,3);
 assert.deepEqual(modules.modules.map(m=>[m.module,m.width,m.x]),[['m1',600,0],['m2',50,600],['m3',650,650],['m4',350,1300],['m5',600,1650],['m6',1520,650]],'only the modules to its right in the same row move');
 const four=await f.ok(staff,{action:'resize-module',project:1,revision:3,module:'m6',height:1600.5,depth:580,requestKey:key()});
 assert.deepEqual([four.revision,four.change.to],[4,{width:1520,height:1600.5,depth:580}]);
 assert.deepEqual((await f.query(staff,'revisions',{project:'1'})).body.revisions.map(r=>[r.revision,r.source,r.change]),
  [[4,'resize','m6: height 1610 → 1600.5 mm, depth 560 → 580 mm'],[3,'resize','m3: width 600 → 650 mm; moved m4, m5'],[2,'import',''],[1,'import','']]);
 for(const [revision,saved] of [[1,one],[2,two],[3,three],[4,four]]){
  const exported=(await f.query(staff,'export',{project:'1',revision:String(revision)})).body;
  assert.deepEqual([exported.revision,exported.inputSha256,exported.resultSha256],[revision,saved.inputSha256,saved.resultSha256]);
  assert.deepEqual(exported.validation,{inputSha256Matches:true,resultSha256Matches:true,recalculated:true,currentEngine:ENGINE});
 }
 assert.deepEqual((await f.query(staff,'projects')).body.projects.map(p=>[p.project,p.revision]),[[1,4]]);
});

test('120 seeded random projects and both fixtures give valid, repeatable sheet plans',()=>{
 let pieces=0,turnedAgainstGrain=0;
 const files=[['chest',chestFile],['kitchen',kitchenFile],...Array.from({length:120},(_,i)=>['seed '+(i+1),randomProject(i+1)])];
 for(const [name,file] of files){
  const {input}=normalizeProject(file,'EUR'),result=calculate(input);
  assert.deepEqual(planProblems(input,result),[],name);
  for(const plan of result.plans){pieces+=plan.pieces;if(plan.material==='board'&&input.material.grain==='yes')for(const sheet of plan.sheets)turnedAgainstGrain+=sheet.placements.filter(p=>p.rotated).length;}
 }
 assert.ok(pieces>10000,'the sample covers more than 10,000 pieces');assert.equal(turnedAgainstGrain,0);
 for(const seed of [3,42,99]){const a=normalizeProject(randomProject(seed),'EUR').input,b=normalizeProject(randomProject(seed),'EUR').input;assert.equal(JSON.stringify(calculate(a)),JSON.stringify(calculate(b)),'seed '+seed);}
});

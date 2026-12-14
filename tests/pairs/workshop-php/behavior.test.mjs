import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {chestFile,kitchenFile,randomProject} from '../../helpers/workshop-fixtures.mjs';

const k=n=>'workshop-key-'+String(n).padStart(8,'0');
test('PHP imports, plans, prices, resizes and exports workshop revisions exactly like Node, including the stored hashes',async()=>{
 const steps=[
  {as:'staff',body:{action:'import-project',file:chestFile,currency:'EUR',requestKey:k(1)}},
  {as:'staff',body:{action:'import-project',file:chestFile,currency:'EUR',requestKey:k(1)}},
  {as:'staff',query:{query:'cut-list',project:'1'}},
  {as:'staff',query:{query:'sheets',project:'1'}},
  {as:'staff',query:{query:'hardware',project:'1'}},
  {as:'staff',query:{query:'estimate',project:'1'}},
  {as:'staff',query:{query:'calibration',project:'1'}},
  {as:'staff',query:{query:'calibration'}},
  {as:'staff',body:{action:'import-project',file:kitchenFile,currency:'EUR',project:1,revision:1,requestKey:k(2)}},
  {as:'staff',query:{query:'modules',project:'1'}},
  {as:'staff',body:{action:'resize-module',project:1,revision:2,module:'m3',width:650,shift:true,requestKey:k(3)}},
  {as:'staff',body:{action:'resize-module',project:1,revision:2,module:'m3',width:650,shift:true,requestKey:k(3)}},
  {as:'staff',body:{action:'resize-module',project:1,revision:3,module:'m6',height:1600.5,depth:580,requestKey:k(4)}},
  {as:'staff',query:{query:'modules',project:'1'}},
  {as:'staff',query:{query:'sheets',project:'1'}},
  {as:'staff',query:{query:'revisions',project:'1'}},
  {as:'staff',query:{query:'export',project:'1',revision:'2'}},
  {as:'staff',query:{query:'export',project:'1'}},
  ...[5,17,58].map((seed,i)=>({as:'staff',body:{action:'import-project',file:randomProject(seed),currency:'EUR',requestKey:k(10+i)}})),
  ...[73,74].map((seed,i)=>({as:'staff',body:{action:'import-project',file:randomProject(seed,30),currency:'EUR',requestKey:k(20+i)}})),
  {as:'staff',query:{query:'sheets',project:'5'}},
  {as:'staff',query:{query:'cut-list',project:'6'}},
  {as:'staff',query:{query:'projects'}},
 ];
 const {node,php}=await parity('workshop',steps,['SELECT project_number,revision,source,engine,result_sha256,total_minor,board_sheets,hdf_sheets FROM workshop_revisions ORDER BY project_number,revision']);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[1].body.replayed,true);assert.deepEqual([node[6].body.passed,node[7].body.passed],[true,true]);
 assert.deepEqual([node[8].body.revision,node[10].body.revision,node[11].body.replayed,node[12].body.revision],[2,3,true,4]);
 assert.deepEqual(node[10].body.change.shifted,['m4','m5']);
 assert.deepEqual(node[17].body.validation,{inputSha256Matches:true,resultSha256Matches:true,recalculated:true,currentEngine:'growth-workshop/1.0.0'});
 assert.deepEqual(node[23].body.plans.map(p=>[p.material,p.pieces]),[['board',427],['hdf',75]],'a 30-module project is planned the same way in both runtimes');
 const rows=node[steps.length].sql;assert.equal(rows.length,9);assert.deepEqual(rows.slice(0,4).map(r=>[r.revision,r.source]),[[1,'import'],[2,'import'],[3,'resize'],[4,'resize']]);
});

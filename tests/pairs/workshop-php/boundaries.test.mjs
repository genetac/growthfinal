import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {chestFile,kitchenFile} from '../../helpers/workshop-fixtures.mjs';

const k=n=>'workshop-key-'+String(n).padStart(8,'0'),chest=chestFile.mods[0],bell=String.fromCharCode(7);
const importing=(file,n,extra={})=>({as:'staff',body:{action:'import-project',file,currency:'EUR',requestKey:k(n),...extra}});
const resizing=(n,extra)=>({as:'staff',body:{action:'resize-module',project:1,revision:2,module:'m1',requestKey:k(n),...extra}});
test('PHP refuses invalid files, stale revisions, invalid size changes and foreign access like Node, and keeps revisions append-only',async()=>{
 const steps=[
  importing({...chestFile,format:'Other'},1),
  importing({...chestFile,schemaVersion:2},2),
  importing({...chestFile,surprise:true},3),
  importing({...chestFile,mods:[{...chest,w:500.25}]},4),
  importing({...chestFile,name:'Bad'+bell+'name'},5),
  importing({...chestFile,mods:Array.from({length:10},()=>({...chest,qty:99}))},6),
  importing(chestFile,7,{currency:'XXX'}),
  {as:'staff',body:{action:'import-project',file:chestFile,currency:'EUR'}},
  importing(kitchenFile,8),
  importing(chestFile,8),
  importing(chestFile,9,{project:1,revision:1}),
  importing(kitchenFile,10,{project:1,revision:1}),
  resizing(11,{module:'m9',width:600}),
  resizing(12,{width:500}),
  resizing(13,{width:500.55}),
  resizing(14,{}),
  resizing(15,{width:450,shift:'yes'}),
  resizing(16,{width:450,revision:1}),
  resizing(17,{width:450,revision:9}),
  {as:'anon',body:{action:'import-project',file:chestFile,currency:'EUR',requestKey:k(18)}},
  {as:'disabled',query:{query:'projects'}},
  {as:'staff',tenant:'second',query:{query:'cut-list',project:'1'}},
  {as:'staff',tenant:'second',query:{query:'projects'}},
  {as:'staff',raw:JSON.stringify({action:'import-project',file:{...chestFile,extras:Array.from({length:900},(_,i)=>({name:'X'+i,mat:'HDF',a:100,b:100,q:1}))},currency:'EUR',requestKey:k(19)})},
  {as:'staff',query:{query:'export',project:'1',revision:'0'}},
 ];
 const {node,php}=await parity('workshop',steps,['SELECT COUNT(*) AS n FROM workshop_revisions','UPDATE workshop_revisions SET ready=0','DELETE FROM workshop_revisions']);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.slice(0,8).map(r=>r.body.code),['invalid_project','invalid_project','invalid_project','invalid_project','invalid_project','invalid_project','invalid_currency','invalid_request']);
 assert.deepEqual([node[9].status,node[9].body.code,node[11].status,node[11].body.code],[409,'request_conflict',409,'stale_revision']);
 assert.deepEqual(node.slice(12,19).map(r=>[r.status,r.body.code]),[[404,'not_found'],[400,'invalid_request'],[400,'invalid_project'],[400,'invalid_request'],[400,'invalid_request'],[409,'stale_revision'],[404,'not_found']]);
 assert.deepEqual([node[19].status,node[20].status,node[21].status,Object.keys(node[22].body.projects).length,node[23].status,node[24].status],[401,404,404,0,413,400],'the parity helper writes an empty list as {}');
 assert.deepEqual(node[steps.length].sql,[{n:2}],'only the two accepted imports were saved');
 assert.match(String(php[steps.length+1].sqlError),/append_only/);assert.match(String(php[steps.length+2].sqlError),/append_only/);
});

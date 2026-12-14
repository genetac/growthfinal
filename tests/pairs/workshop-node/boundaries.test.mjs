import test from 'node:test';
import assert from 'node:assert/strict';
import {WorkshopStore,normalizeProject,calculate} from '../../../client-runtime-adapters/modules/workshop/store.ts';
import {api} from '../../../client-runtime-adapters/modules/workshop/api.ts';
import {packFixture,key} from '../../helpers/module-pack.mjs';
import {chestFile,kitchenFile,planProblems} from '../../helpers/workshop-fixtures.mjs';
const make=(db,t)=>new WorkshopStore(db,t);
const chest=chestFile.mods[0],bell=String.fromCharCode(7);

test('invalid files, currencies and requests are refused before anything is stored',async t=>{
 const f=packFixture(t,make,api),staff=f.admin({owner:false});
 const refused=[
  [{...chestFile,format:'Other'},'EUR','invalid_project'],
  [{...chestFile,schemaVersion:2},'EUR','invalid_project'],
  [{...chestFile,surprise:true},'EUR','invalid_project'],
  [{...chestFile,name:'Bad'+bell+'name'},'EUR','invalid_project'],
  [{...chestFile,mods:[{...chest,w:500.25}]},'EUR','invalid_project'],
  [{...chestFile,mods:[{...chest,w:-5}]},'EUR','invalid_project'],
  [{...chestFile,mods:Array.from({length:10},()=>({...chest,qty:99}))},'EUR','invalid_project'],
  [{...chestFile,extras:Array.from({length:1001},()=>({mat:'HDF',a:1,b:1,q:1}))},'EUR','invalid_project'],
  [chestFile,'XXX','invalid_currency'],
 ];
 for(const [file,currency,code] of refused){const r=await f.call(staff,{action:'import-project',file,currency,requestKey:key()});assert.equal(r.status,400,code);assert.equal(r.body.code,code);}
 assert.equal((await f.call(staff,{action:'import-project',file:chestFile,currency:'EUR'})).body.code,'invalid_request','a request key is required');
 assert.equal((await f.call(staff,{action:'import-project',file:chestFile,currency:'EUR',project:1,requestKey:key()})).body.code,'invalid_request','a project needs its current revision');
 const big=await f.call(staff,{action:'import-project',file:{...chestFile,extras:Array.from({length:900},(_,i)=>({name:'X'+i,mat:'HDF',a:100,b:100,q:1}))},currency:'EUR',requestKey:key()});
 assert.deepEqual([big.status,big.body.code],[413,'body_too_large']);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM workshop_revisions').get().n,0);
 assert.deepEqual((await f.query(staff,'projects')).body.projects,[]);
});

test('stale revisions, changed retries and invalid size changes are refused; stored revisions cannot be edited',async t=>{
 const f=packFixture(t,make,api),staff=f.admin({owner:false}),k=key();
 await f.ok(staff,{action:'import-project',file:kitchenFile,currency:'EUR',requestKey:k});
 assert.equal((await f.call(staff,{action:'import-project',file:chestFile,currency:'EUR',requestKey:k})).body.code,'request_conflict');
 await f.ok(staff,{action:'import-project',file:chestFile,currency:'EUR',project:1,revision:1,requestKey:key()});
 const stale=await f.call(staff,{action:'import-project',file:kitchenFile,currency:'EUR',project:1,revision:1,requestKey:key()});
 assert.deepEqual([stale.status,stale.body.code],[409,'stale_revision']);
 const size=(extra)=>f.call(staff,{action:'resize-module',project:1,revision:1,module:'m3',requestKey:key(),...extra});
 for(const [extra,status,code] of [
  [{module:'m9',width:600},404,'not_found'],[{module:'M1',width:600},400,'invalid_request'],[{revision:9,width:650},404,'not_found'],
  [{},400,'invalid_request'],[{width:600},400,'invalid_request'],[{width:650.55},400,'invalid_project'],[{width:0},400,'invalid_project'],
  [{width:30001},400,'invalid_project'],[{width:650,shift:'yes'},400,'invalid_request'],[{width:650},409,'stale_revision'],
 ]){const r=await size(extra);assert.deepEqual([r.status,r.body.code],[status,code],JSON.stringify(extra));}
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM workshop_revisions').get().n,2,'refusals save nothing');
 assert.throws(()=>f.db.exec('UPDATE workshop_revisions SET ready=0'),/append_only/);
 assert.throws(()=>f.db.exec('DELETE FROM workshop_revisions'),/append_only/);
});

test('anonymous callers, disabled modules and other businesses get no access to a project',async t=>{
 const f=packFixture(t,make,api),staff=f.admin({owner:false});
 await f.ok(staff,{action:'import-project',file:chestFile,currency:'EUR',requestKey:key()});
 assert.equal((await f.call(f.admin({authorized:false}),{action:'import-project',file:chestFile,currency:'EUR',requestKey:key()})).status,401);
 assert.equal((await f.query(f.admin({authorized:false}),'projects')).status,401);
 assert.equal((await f.query(f.admin({enabled:false}),'projects')).status,404);
 const other=f.other('second');
 assert.deepEqual(other.projects(new URLSearchParams()),[]);
 assert.throws(()=>other.cutList(new URLSearchParams({project:'1'})),{code:'not_found'});
});

test('the sheet plan validator reports missing, duplicated, turned, misplaced and too-close pieces',()=>{
 const {input}=normalizeProject(kitchenFile,'EUR'),good=calculate(input);
 assert.deepEqual(planProblems(input,good),[]);
 const broken=change=>{const copy=structuredClone(good);change(copy.plans.find(p=>p.material==='board').sheets[0].placements);return planProblems(input,copy);};
 assert.match(broken(list=>list.pop()).join('\n'),/needs \d+ pieces, the plan has \d+/);
 assert.match(broken(list=>list.push({...list[0]})).join('\n'),/overlaps placement 0/);
 assert.match(broken(list=>{const p=list[0];Object.assign(p,{w:p.h,h:p.w,rotated:true});}).join('\n'),/turned although rotation is not allowed/);
 assert.match(broken(list=>{list[0].x=-1;}).join('\n'),/outside the usable sheet/);
 const kerf=input.material.kerf,piece=x=>({group:0,x,y:0,w:1000,h:500,rotated:false});
 const pair={cutList:[{material:'board',a:1000,b:500,total:2}],plans:[{material:'board',usable:{w:28000,h:20680},rotation:false,summary:{sheets:1},unplaced:[],sheets:[{placements:[piece(0),piece(1000+kerf)]}]}]};
 assert.deepEqual(planProblems(input,pair),[],'exactly one kerf apart is allowed');
 pair.plans[0].sheets[0].placements[1].x-=1;
 assert.deepEqual(planProblems(input,pair),['board sheet 1 placement 1: overlaps placement 0 or is closer than the kerf'],'0.1 mm closer is not');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP keyword research keeps every number with its method and source, prefers measurements and shows unknown, not zero',async()=>{
 const kw=(phrase,cluster,intent='local')=>({phrase,locale:'lt-LT',intent,cluster,priority:2,targetPage:'/brunch'});
 const steps=[
  {as:'staff',body:{action:'save-keyword',id:'brunch',keyword:kw('Brunch Vilnius','food'),revision:0}},
  {as:'staff',body:{action:'save-keyword',id:'coffee',keyword:kw('kava išsinešti','food','transactional'),revision:0}},
  {as:'staff',body:{action:'save-keyword',id:'jobs',keyword:{phrase:'darbas kavinėje',locale:'lt-LT',intent:'informational'},revision:0}},
  {as:'staff',body:{action:'observe',keywordId:'brunch',metric:'monthly-volume',value:880,method:'estimated',source:'Tool export',observedOn:'2026-10-01'}},
  {as:'staff',body:{action:'observe',keywordId:'brunch',metric:'monthly-volume',value:610,method:'measured',source:'Search Console',region:'LT',observedOn:'2026-09-30'}},
  {as:'staff',body:{action:'observe',keywordId:'brunch',metric:'monthly-volume',value:900,method:'estimated',source:'Tool export',observedOn:'2026-10-15'}},
  {as:'staff',body:{action:'observe',keywordId:'brunch',metric:'position',value:7,method:'measured',source:'Search Console',observedOn:'2026-10-15'}},
  {as:'staff',body:{action:'observe',keywordId:'coffee',metric:'clicks',value:0,method:'manual',source:'Owner note',observedOn:'2026-10-20'}},
  {as:'staff',body:{action:'save-keyword',id:'brunch',keyword:{...kw('Brunch Vilnius','food'),priority:3},revision:1}},
  {as:'staff',query:{query:'report'}},
  {as:'staff',query:{query:'clusters'}},
  {as:'staff',query:{query:'history',keywordId:'brunch'}},
 ];
 const {node,php}=await parity('keyword-research',steps,["UPDATE kw_observations SET value=1","DELETE FROM kw_observations"]);
 assert.equal(firstDifference(node,php),null);
 const brunch=node[9].body.keywords.find(k=>k.id==='brunch');assert.equal(brunch.phrase,'brunch vilnius');
 assert.deepEqual([brunch['monthly-volume'].value,brunch['monthly-volume'].label,brunch['monthly-volume:measured']],[900,'estimate',610]);
 assert.deepEqual(brunch.difficulty,{value:null,label:'unknown'},'no data is unknown, not zero');
 assert.equal(node[9].body.keywords.find(k=>k.id==='coffee').clicks.label,'manual note');
 assert.match(String(php[php.length-1].sqlError),/append_only/);assert.match(String(php[php.length-2].sqlError),/append_only/);
});

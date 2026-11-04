import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP keyword research refuses duplicates, stale saves, future or method-less observations and unknown keywords as Node does',async()=>{
 const kw={phrase:'Brunch',locale:'lt-LT',intent:'local'};
 const obs={action:'observe',keywordId:'brunch',metric:'clicks',value:3,method:'measured',source:'Search Console',observedOn:'2026-10-01'};
 const steps=[
  {as:'staff',body:{action:'save-keyword',id:'brunch',keyword:kw,revision:0}},
  {as:'staff',body:{action:'save-keyword',id:'brunch-2',keyword:{...kw,phrase:'BRUNCH'},revision:0}},
  {as:'staff',body:{action:'save-keyword',id:'brunch-2',keyword:{...kw,locale:'en-GB'},revision:0}},
  {as:'staff',body:{action:'save-keyword',id:'brunch',keyword:kw,revision:0}},
  {as:'staff',body:{action:'save-keyword',id:'Bad ID',keyword:kw,revision:0}},
  {as:'staff',body:{action:'save-keyword',id:'x',keyword:{...kw,intent:'curious'},revision:0}},
  {as:'staff',body:{action:'save-keyword',id:'x',keyword:{...kw,priority:4},revision:0}},
  {as:'staff',body:{action:'save-keyword',id:'x',keyword:{...kw,volume:5},revision:0}},
  {as:'staff',body:{action:'save-keyword',id:'x',keyword:'brunch',revision:0}},
  {as:'staff',body:{...obs,method:undefined}},
  {as:'staff',body:{...obs,method:'guessed'}},
  {as:'staff',body:{...obs,metric:'revenue'}},
  {as:'staff',body:{...obs,source:''}},
  {as:'staff',body:{...obs,value:-1}},
  {as:'staff',body:{...obs,value:2.5}},
  {as:'staff',body:{...obs,observedOn:'2026-12-01'}},
  {as:'staff',body:{...obs,observedOn:'yesterday'}},
  {as:'staff',body:{...obs,keywordId:'missing'}},
  {as:'staff',body:{...obs,keywordId:'Bad ID'}},
  {as:'staff',body:obs},
  {as:'staff',query:{query:'history',keywordId:'Bad ID'}},
  {as:'staff',tenant:'other',query:{query:'report'}},
  {as:'anon',query:{query:'report'}},
 ];
 const {node,php}=await parity('keyword-research',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[200,409,200,409,400,400,400,400,400,400,400,400,400,400,400,400,400,404,400,200,400,200,401]);
});

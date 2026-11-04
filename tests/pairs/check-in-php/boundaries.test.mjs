import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP check-in refuses what Node refuses: missing person or location, bad email, window and zone, staff export or erasure',async()=>{
 const steps=[
  {as:'staff',body:{action:'check-in',name:'x'}},
  {as:'staff',body:{action:'check-in',location:'Desk'}},
  {as:'staff',body:{action:'check-in',location:'Desk',email:'not-an-email'}},
  {as:'staff',body:{action:'check-in',location:'Desk',name:'x',windowMinutes:-1}},
  {as:'staff',body:{action:'check-in',location:'Desk',name:'x',windowMinutes:1441}},
  {as:'staff',body:{action:'check-in',location:'Desk',name:'x',member:true}},
  {as:'staff',body:{action:'check-in',location:'D'.repeat(81),name:'x'}},
  {as:'staff',body:{action:'check-in',location:'Desk',name:'x',override:'o'.repeat(301)}},
  {as:'staff',body:{action:'check-in',location:'Desk',name:'x',badge:'123'}},
  {as:'staff',query:{query:'today',zone:'Mars/Base'}},
  {as:'staff',query:{query:'today',date:'2026-02-30'}},
  {as:'staff',query:{query:'export',email:'a@example.test'}},
  {as:'staff',body:{action:'erase-person',email:'a@example.test'}},
  {as:'owner',body:{action:'erase-person'}},
  {as:'owner',body:{action:'erase-person',email:''}},
  {as:'anon',body:{action:'check-in',location:'Desk',name:'x'}},
  {as:'disabled',query:{query:'today'}},
 ];
 const {node,php}=await parity('check-in',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[400,400,400,400,400,400,400,400,400,400,400,403,403,200,400,401,404]);
});

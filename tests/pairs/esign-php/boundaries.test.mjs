import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const doc={title:'Agreement',body:'Text',signers:[{name:'Ada',email:'ada@example.test'}]};
test('PHP e-signatures refuse bad drafts, staff sending, stale or expired sends, guessed links and double handling as Node does',async()=>{
 const steps=[
  {as:'staff',body:{action:'draft',document:{...doc,signers:[]}}},
  {as:'staff',body:{action:'draft',document:{...doc,signers:Array.from({length:11},(_,i)=>({name:'S'+i,email:`s${i}@example.test`}))}}},
  {as:'staff',body:{action:'draft',document:{...doc,signers:[{name:'A',email:'a@example.test'},{name:'B',email:'A@example.test'}]}}},
  {as:'staff',body:{action:'draft',document:{...doc,signers:[{name:'A',email:'nope'}]}}},
  {as:'staff',body:{action:'draft',document:{...doc,signers:[{name:'A',email:'a@example.test',phone:'1'}]}}},
  {as:'staff',body:{action:'draft',document:{...doc,expiresOn:'next week'}}},
  {as:'staff',body:{action:'draft',document:{...doc,title:''}}},
  {as:'staff',body:{action:'draft',document:{...doc,witness:'x'}}},
  {as:'staff',body:{action:'draft',document:{...doc,expiresOn:'2026-11-01'}}},
  {as:'staff',body:{action:'send',id:'$8.id',revision:1}},
  {as:'owner',body:{action:'send',id:'$8.id',revision:1}},
  {as:'staff',body:{action:'draft',document:doc}},
  {as:'owner',body:{action:'send',id:'$11.id',revision:2}},
  {as:'owner',body:{action:'send',id:'missing',revision:1}},
  {as:'owner',body:{action:'send',id:'$11.id',revision:1}},
  {as:'owner',body:{action:'send',id:'$11.id',revision:2}},
  {public:true,body:{action:'view',key:'short'}},
  {public:true,body:{action:'view',key:'A'.repeat(32)}},
  {public:true,body:{action:'decline',key:'$14.links.0.link',reason:''}},
  {public:true,body:{action:'sign',key:'$14.links.0.link',typedName:'',consent:true,documentSha256:'$14.documentSha256'}},
  {public:true,body:{action:'sign',key:'$14.links.0.link',typedName:'Ada',consent:'yes',documentSha256:'$14.documentSha256'}},
  {public:true,body:{action:'sign',key:'$14.links.0.link',typedName:'Ada',consent:true,documentSha256:'$14.documentSha256',ip:'1.2.3.4'}},
  {as:'owner',body:{action:'cancel',id:'$11.id',reason:'',revision:2}},
  {as:'owner',body:{action:'cancel',id:'$11.id',reason:'x',revision:1}},
  {public:true,body:{action:'sign',key:'$14.links.0.link',typedName:'Ada',consent:true,documentSha256:'$14.documentSha256'}},
  {as:'owner',body:{action:'cancel',id:'$11.id',reason:'x',revision:3}},
  {as:'staff',query:{query:'evidence',id:'missing'}},
  {as:'anon',query:{query:'list'}},
 ];
 const {node,php}=await parity('esign',steps,[],{mask:['link','hash']});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[400,400,400,400,400,400,400,400,200,403,400,200,409,404,200,409,404,404,400,400,400,400,400,409,200,409,404,401]);
});

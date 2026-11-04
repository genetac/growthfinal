import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const doc={title:'Service agreement',body:'The studio provides 10 sessions for 450 EUR.',signers:[{name:'Ada Kaunas',email:'Ada@Example.test'},{name:'Bo Lee',email:'bo@example.test'}],expiresOn:'2026-12-31'};
const sha=s=>createHash('sha256').update(s).digest('hex');
test('PHP e-signatures freeze the text, check name, consent and hash, complete when all sign, and keep a chain Node can verify',async()=>{
 const steps=[
  {as:'staff',body:{action:'draft',document:doc}},
  {as:'owner',body:{action:'send',id:'$0.id',revision:1}},
  {public:true,body:{action:'view',key:'$1.links.0.link'}},
  {public:true,body:{action:'sign',key:'$1.links.0.link',typedName:'ada kaunas',consent:false,documentSha256:'$2.documentSha256'}},
  {public:true,body:{action:'sign',key:'$1.links.0.link',typedName:'Ada K.',consent:true,documentSha256:'$2.documentSha256'}},
  {public:true,body:{action:'sign',key:'$1.links.0.link',typedName:'ada kaunas',consent:true,documentSha256:'0000'}},
  {public:true,body:{action:'sign',key:'$1.links.0.link',typedName:'  ADA   kaunas ',consent:true,documentSha256:'$2.documentSha256'}},
  {public:true,body:{action:'sign',key:'$1.links.0.link',typedName:'Ada Kaunas',consent:true,documentSha256:'$2.documentSha256'}},
  {as:'staff',query:{query:'list'}},
  {public:true,body:{action:'sign',key:'$1.links.1.link',typedName:'Bo Lee',consent:true,documentSha256:'$2.documentSha256'}},
  {as:'staff',query:{query:'evidence',id:'$0.id'}},
  {as:'staff',body:{action:'draft',document:{...doc,title:'Second',signers:[{name:'Cy',email:'cy@example.test'}],expiresOn:''}}},
  {as:'owner',body:{action:'send',id:'$11.id',revision:1}},
  {public:true,body:{action:'decline',key:'$12.links.0.link',reason:'Wrong price'}},
  {public:true,body:{action:'sign',key:'$12.links.0.link',typedName:'Cy',consent:true,documentSha256:'$12.documentSha256'}},
  {as:'staff',body:{action:'draft',document:{...doc,title:'Third',signers:[{name:'Di',email:'di@example.test'}]}}},
  {as:'owner',body:{action:'send',id:'$15.id',revision:1}},
  {as:'owner',body:{action:'cancel',id:'$15.id',reason:'Replaced',revision:2}},
  {public:true,body:{action:'view',key:'$16.links.0.link'}},
  {as:'staff',query:{query:'list'}},
 ];
 const sql=["SELECT packet_id,seq,event,detail_json,at,prev_hash,hash FROM esign_events ORDER BY packet_id,seq","UPDATE esign_packets SET body='Changed' WHERE state<>'draft'","DELETE FROM esign_events"];
 const {node,php}=await parity('esign',steps,sql.slice(1),{mask:['link','hash']});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual([3,4,5].map(i=>node[i].body.code),['invalid_signature','invalid_signature','conflict']);assert.equal(node[6].body.changed,true,'case and spacing of the typed name do not matter');
 assert.equal(node[7].body.changed,false);assert.equal(node[9].body.completed,true);
 const ev=node[10].body;assert.equal(ev.state,'completed');assert.equal(ev.chainIntact,true);assert.equal(ev.currentTextMatches,true);assert.equal(ev.documentSha256,sha(doc.body));
 assert.deepEqual(ev.events.map(e=>e.event),['drafted','sent','signed','signed','completed']);assert.equal(ev.signers[0].email,'ada@example.test');
 assert.equal(node[14].body.code,'invalid_state');assert.equal(node[18].body.code,'not_found','a cancelled document link stops working');
 // The chain the PHP twin wrote verifies with Node's hashing, so evidence survives moving the database between runtimes.
 const {runPhp}=await import('../../helpers/php-parity.mjs');const raw=await runPhp('esign',steps,sql);const rows=raw[steps.length].sql;let prev={};
 for(const e of rows){const p=prev[e.packet_id]??'genesis';assert.equal(e.prev_hash,p);assert.equal(e.hash,sha([p,e.packet_id,e.seq,e.event,e.detail_json,e.at].join('|')));prev[e.packet_id]=e.hash;}
 assert.match(String(raw[steps.length+1].sqlError),/append_only/,'the sent text is frozen');assert.match(String(raw[steps.length+2].sqlError),/append_only/);
 assert.match(String(node[steps.length].sqlError),/append_only/);
});

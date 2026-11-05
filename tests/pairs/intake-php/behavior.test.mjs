// Standalone intake on PHP: the PHP twin (client-runtime-adapters/standalone/php/Intake.php) answers the same request
// script as the generated Node routes, request by request: forms, publishing rules, public submit with replay, inbox,
// owner-only reading, state changes and erasure with a tombstone.
import test from 'node:test';
import assert from 'node:assert/strict';
import {standaloneParity,firstDifference} from '../../helpers/standalone-parity.mjs';

const form={title:'Contact us',notice:'We use this information to respond.',published:true,fields:[
 {key:'name',label:'Name',kind:'text',required:true},{key:'email',label:'Email',kind:'email',required:true},
 {key:'topic',label:'Topic',kind:'select',required:false,options:[' Booking ','Other']},{key:'consent',label:'I agree',kind:'checkbox',required:true},
 {key:'note',label:'Note',kind:'textarea',required:false,maxLength:20}]};
export const answers={name:'  Ada  ',email:'ada@example.test',topic:'Booking',consent:true};

test('PHP intake matches Node for forms, submissions, the inbox, states and erasure',async()=>{
 const steps=[
  {route:'adminGet',as:'staff'},
  {route:'adminPost',as:'staff',body:{action:'save-form',id:'contact',form,revision:0}},
  {route:'adminPost',as:'owner',body:{action:'save-form',id:'contact',form:{...form,published:false},revision:0}},
  {route:'form',query:{id:'contact'}},
  {route:'adminPost',as:'owner',body:{action:'save-form',id:'contact',form,revision:1}},
  {route:'adminPost',as:'owner',body:{action:'save-form',id:'contact',form,revision:1}},
  {route:'form',query:{id:'contact'}},{route:'form',query:{id:'Bad id'}},{route:'form',query:{id:'missing'}},
  {route:'submit',as:'anon',body:{formId:'contact',requestKey:'token-0001',answers}},
  {route:'submit',as:'anon',body:{formId:'contact',requestKey:'token-0001',answers}},
  {route:'submit',as:'anon',body:{formId:'contact',requestKey:'token-0001',answers:{...answers,name:'Bo'}}},
  {route:'submit',as:'anon',body:{formId:'contact',requestKey:'token-0002',answers:{...answers,consent:false}}},
  {route:'submit',as:'anon',body:{formId:'contact',requestKey:'token-0003',answers:{...answers,email:'not-an-email'}}},
  {route:'submit',as:'anon',body:{formId:'contact',requestKey:'token-0004',answers:{...answers,topic:'Nope'}}},
  {route:'submit',as:'anon',body:{formId:'contact',requestKey:'token-0005',answers:{...answers,note:'x'.repeat(21)}}},
  {route:'submit',as:'anon',body:{formId:'contact',requestKey:'token-0006',answers:{...answers,extra:'x'}}},
  {route:'submit',as:'anon',body:{formId:'contact',requestKey:'token-0007',answers:{...answers,note:'Hello'},website:''}},
  {route:'adminGet',as:'staff'},
  {route:'adminGet',as:'staff',query:{submission:'$9.id'}},
  {route:'adminGet',as:'owner',query:{submission:'$9.id'}},
  {route:'adminGet',as:'owner',query:{form:'contact'}},
 ];
 const {node,php}=await standaloneParity('intake',steps,['SELECT form_id,state,revision,answers_json,notice_snapshot FROM intake_submissions ORDER BY created_at']);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.slice(0,10).map(r=>r.status),[200,403,200,404,200,409,200,404,404,200]);
 assert.equal(node[10].body.created,false,'a replay returns the first submission');
 assert.deepEqual(node.slice(11,17).map(r=>[r.status,r.body.code]),[[409,'request_conflict'],[400,'required_field'],[400,'invalid_answers'],[400,'invalid_answers'],[400,'invalid_answers'],[400,'invalid_answers']]);
 assert.equal(Object.keys(node[18].body.submissions).length,2);assert.equal(node[19].status,403,'staff cannot read a request');
 assert.deepEqual(node[node.length-1].sql.map(r=>JSON.parse(r.answers_json).name),['Ada','Ada']);
});

test('PHP intake matches Node for state changes, erasure tombstones and owner rules',async()=>{
 const steps=[
  {route:'adminPost',as:'owner',body:{action:'save-form',id:'contact',form,revision:0}},
  {route:'submit',as:'anon',body:{formId:'contact',requestKey:'token-0001',answers}},
  {route:'adminGet',as:'staff'},
 ];
 // "$1.id" is the submission ID each runtime generated itself.
 const more=id=>[
  {route:'adminPost',as:'staff',body:{action:'move',id,state:'in_progress',revision:1}},
  {route:'adminPost',as:'staff',body:{action:'move',id,state:'in_progress',revision:1}},
  {route:'adminPost',as:'staff',body:{action:'move',id,state:'closed',revision:2}},
  {route:'adminPost',as:'staff',body:{action:'erase',id}},
  {route:'adminPost',as:'owner',body:{action:'erase',id}},
  {route:'adminPost',as:'owner',body:{action:'erase',id}},
  {route:'submit',as:'anon',body:{formId:'contact',requestKey:'token-0001',answers}},
  {route:'adminGet',as:'owner',query:{submission:id}},
  {route:'adminPost',as:'staff',body:{action:'move',id,state:'new',revision:4}},
 ];
 const run=await standaloneParity('intake',[...steps,...more('$1.id')],['SELECT state,revision,answers_json,request_hash FROM intake_submissions']);
 const {node,php}=run;assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.slice(3,12).map(r=>r.status),[200,409,200,403,200,200,409,404,404]);
 assert.deepEqual([node[3].body.changed,node[7].body.erased,node[8].body.erased],[true,true,false]);
 assert.equal(node[9].body.code,'erased_request','a replay after erasure is refused');
 assert.deepEqual(node[12].sql,[{state:'erased',revision:4,answers_json:null,request_hash:null}]);
});

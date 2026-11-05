import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {publicBurst} from '../../helpers/queue-parity-steps.mjs';

const settings={greeting:'Hi',disclosure:'Approved answers only.',noAnswer:'Not sure.',enabled:true,retentionDays:30};
test('PHP web chat refuses bad settings, entries, questions and escalations, staff edits and public floods as Node does',async()=>{
 const steps=[
  {as:'staff',body:{action:'save-settings',settings}},
  {as:'owner',body:{action:'save-settings',settings:{...settings,enabled:'yes'}}},
  {as:'owner',body:{action:'save-settings',settings:{...settings,disclosure:''}}},
  {as:'owner',body:{action:'save-settings',settings:{...settings,retentionDays:0}}},
  {as:'owner',body:{action:'save-settings',settings:{...settings,model:'gpt'}}},
  {as:'owner',body:{action:'save-settings',settings}},
  {as:'owner',body:{action:'save-entry',id:'Bad ID',entry:{question:'q',answer:'a',keywords:[],language:'en',published:true},revision:0}},
  {as:'owner',body:{action:'save-entry',id:'x',entry:{question:'q',answer:'',keywords:[],language:'en',published:true},revision:0}},
  {as:'owner',body:{action:'save-entry',id:'x',entry:{question:'q',answer:'a',keywords:[''],language:'en',published:true},revision:0}},
  {as:'owner',body:{action:'save-entry',id:'x',entry:{question:'q',answer:'a',keywords:[],language:'en',published:1},revision:0}},
  {as:'owner',body:{action:'save-entry',id:'x',entry:{question:'q',answer:'a',keywords:[],language:'en',published:true},revision:2}},
  {as:'staff',body:{action:'save-entry',id:'x',entry:{question:'q',answer:'a',keywords:[],language:'en',published:true},revision:0}},
  {public:true,body:{action:'ask',question:''}},
  {public:true,body:{action:'ask',question:'q'.repeat(501)}},
  {public:true,body:{action:'ask',question:'hours',model:'x'}},
  {public:true,body:{action:'escalate',question:'Help',email:'nope',key:'chat-escalate-0000002'}},
  {public:true,body:{action:'escalate',question:'Help',email:'a@example.test'}},
  {public:true,body:{action:'escalate',question:'',email:'a@example.test',key:'chat-escalate-0000003'}},
  {public:true,body:{action:'submit',data:{question:'x',email:'a@example.test'},requestKey:'chat-submit-000000001'}},
  {public:true,body:{action:'ask',question:'hours',website:'spam'}},
  {as:'staff',body:{action:'prune'}},
  {as:'anon',query:{query:'gaps'}},
 ];
 const {node,php}=await parity('web-chat',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[403,400,400,400,400,200,400,400,400,400,409,403,400,400,400,400,400,400,400,400,403,401]);
 const flood=await parity('web-chat',[{as:'owner',body:{action:'save-settings',settings}},...publicBurst({},62).map(s=>({...s,body:{action:'ask',question:'hours?'}}))]);
 assert.equal(firstDifference(flood.node,flood.php),null);assert.equal(flood.node.filter(r=>r.status===429).length,2,'60 public requests a minute');
});

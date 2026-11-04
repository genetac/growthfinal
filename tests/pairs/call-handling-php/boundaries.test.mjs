import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {call} from './helpers.mjs';

const env={TWILIO_AUTH_TOKEN:'tw_voice_secret'};
const settings={greeting:'Hi',hoursMessage:'Hours',language:'en-GB',zone:'Europe/Vilnius',weekly:{mon:[['09:00','17:00']]},forwardTo:null,maxForwardsPerDay:0,recording:false,closingMessage:'Bye',enabled:true};
test('PHP call handling refuses bad settings, forged or unconfigured calls and unknown steps, and staff configuration, as Node does',async()=>{
 const steps=[
  call(null,{CallSid:'CA'+'0'.repeat(32),From:'+1'}),
  {as:'staff',body:{action:'configure',settings}},
  {as:'owner',body:{action:'configure',settings:{...settings,weekly:{funday:[['09:00','17:00']]}}}},
  {as:'owner',body:{action:'configure',settings:{...settings,weekly:{mon:[['17:00','09:00']]}}}},
  {as:'owner',body:{action:'configure',settings:{...settings,zone:'Mars/Base'}}},
  {as:'owner',body:{action:'configure',settings:{...settings,forwardTo:'0600'}}},
  {as:'owner',body:{action:'configure',settings:{...settings,recording:true}}},
  {as:'owner',body:{action:'configure',settings:{...settings,maxForwardsPerDay:501}}},
  {as:'owner',body:{action:'configure',settings:{...settings,ai:true}}},
  {as:'owner',body:{action:'configure',settings}},
  {...call(null,{CallSid:'CA'+'1'.repeat(32),From:'+37060000001'}),headers:{'x-twilio-signature':'forged'}},
  call(null,{CallSid:'not-a-call'}),
  call('teleport',{CallSid:'CA'+'2'.repeat(32)}),
  call(null,{CallSid:'CA'+'3'.repeat(32),From:'+37060000003'}),
  {webhook:'POST',raw:'x'.repeat(65537)},
  {as:'owner',body:{action:'erase-caller',caller:''}},
  {as:'staff',body:{action:'erase-caller',caller:'+37060000003'}},
  {as:'owner',body:{action:'erase-caller',caller:'+37060000003'}},
 ];
 const {node,php}=await parity('call-handling',steps,[],{env});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[200,403,400,400,400,400,400,400,400,200,403,200,200,200,413,400,403,200]);
 assert.match(node[0].body.text,/<Hangup\/>/,'an unconfigured line hangs up');assert.match(node[10].body.text,/<Reject\/>/);assert.match(node[12].body.text,/<Hangup\/>/,'an unknown step hangs up');
 assert.equal(node[17].body.calls,1);
});

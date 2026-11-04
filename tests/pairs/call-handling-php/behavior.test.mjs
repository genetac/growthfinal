import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {call,env,sid} from './helpers.mjs';

const settings={greeting:'Welcome to Alma. Press 1 for opening hours, 0 to speak to us.',hoursMessage:'We are open Tuesday to Saturday, 9 to 17.',language:'en-GB',zone:'Europe/Vilnius',weekly:{tue:[['09:00','17:00']],sat:[['10:00','14:00']]},
 forwardTo:'+370 600 00099',maxForwardsPerDay:1,recording:true,recordingDisclosure:'This message is recorded so we can call you back.',closingMessage:'Thank you, goodbye & see you <soon>.',enabled:true};
const open=Date.parse('2026-11-03T10:00:00.000Z'),closed=Date.parse('2026-11-03T20:00:00.000Z');
test('PHP call handling answers each verified Twilio step with the same TwiML, caps forwards and turns recordings into one callback each, like Node',async()=>{
 const steps=[
  {as:'owner',body:{action:'configure',settings}},
  call(null,{CallSid:sid(1),From:'+37060000001'},open),
  call('menu',{CallSid:sid(1),Digits:'1'},open),
  call(null,{CallSid:sid(2),From:'+37060000002'},open),
  call('menu',{CallSid:sid(2),Digits:'0'},open),
  call('dialed',{CallSid:sid(2),DialCallStatus:'no-answer'},open),
  call('recorded',{CallSid:sid(2),RecordingUrl:'https://api.twilio.com/rec/RE2',RecordingDuration:'14'},open),
  call('recorded',{CallSid:sid(2),RecordingUrl:'https://api.twilio.com/rec/RE2',RecordingDuration:'14'},open),
  call(null,{CallSid:sid(3),From:'+37060000003'},open),
  call('menu',{CallSid:sid(3),Digits:'0'},open),
  call(null,{CallSid:sid(4),From:'+37060000004'},closed),
  call('menu',{CallSid:sid(4),Digits:'0'},closed),
  call('recorded',{CallSid:sid(4),RecordingUrl:'https://api.twilio.com/rec/RE4',RecordingDuration:'7.9'},closed),
  call('recorded',{CallSid:sid(3),RecordingUrl:'https://evil.example/rec',RecordingDuration:'30'},open),
  {as:'staff',query:{query:'calls',day:'2026-11-03'}},
  {as:'staff',query:{query:'list'}},
  {as:'owner',query:{query:'settings'}},
  {as:'owner',body:{action:'configure',settings:{...settings,enabled:false,recording:false}}},
  call(null,{CallSid:sid(5),From:'+37060000005'},open),
 ];
 const {node,php}=await parity('call-handling',steps,['SELECT caller,day,path,forwarded,callback_id IS NOT NULL cb FROM call_log ORDER BY started_at,call_sid','SELECT settings_json FROM call_settings'],{env});
 assert.equal(firstDifference(node,php),null);
 assert.match(node[1].body.text,/<Gather numDigits="1" timeout="6" action="https:\/\/client.test\/api\/call-handling\/webhook\?step=menu">/);
 assert.match(node[2].body.text,/opening hours|open Tuesday/);assert.match(node[4].body.text,/<Dial timeout="20"/);assert.doesNotMatch(node[9].body.text,/<Dial/,'the daily forward cap applies');
 assert.match(node[1].body.text,/goodbye &amp; see you &lt;soon&gt;/,'spoken text is escaped');assert.match(node[18].body.text,/<Hangup\/>/);
 const items=node[15].body.items;assert.equal(items.length,2,'one callback per recorded call; foreign recording links are ignored');
 assert.deepEqual(items.map(i=>i.data.reason).sort(),['after-hours','missed-forward']);
 assert.equal(JSON.stringify(node[steps.length+1]),JSON.stringify(php[steps.length+1]),'settings JSON is byte-identical');
});

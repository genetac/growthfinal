import test from 'node:test';
import assert from 'node:assert/strict';
import {webhook} from '../../../client-runtime-adapters/modules/call-handling/api.ts';
import {env,settings,sid,fresh,twilio} from './helpers.mjs';
const monday10=Date.parse('2026-11-09T08:00:00.000Z'),sunday=Date.parse('2026-11-08T12:00:00.000Z');

test('a caller hears the menu, gets hours, is forwarded during opening hours, and a missed forward becomes a callback',async()=>{
 const s=fresh();s.configure(settings);
 const greet=await (await webhook(twilio('',{CallSid:sid(1),From:'+37060000099'}),s,env,monday10)).text();
 assert.match(greet,/<Gather numDigits="1"[^>]*action="https:\/\/client.test\/api\/call-handling\/webhook\?step=menu"><Say language="en-GB">Thanks for calling/);
 assert.match(await (await webhook(twilio('menu',{CallSid:sid(1),Digits:'1'}),s,env,monday10)).text(),/open 9 to 5.*<Hangup\/>/);
 await webhook(twilio('',{CallSid:sid(2),From:'+37060000098'}),s,env,monday10);
 assert.match(await (await webhook(twilio('menu',{CallSid:sid(2),Digits:'0'}),s,env,monday10)).text(),/<Dial timeout="20" action="[^"]*step=dialed">\+37060000001<\/Dial>/);
 const missed=await (await webhook(twilio('dialed',{CallSid:sid(2),DialCallStatus:'no-answer'}),s,env,monday10)).text();
 assert.match(missed,/will be recorded.*<Record maxLength="120"/,'the disclosure comes before recording');
 await webhook(twilio('recorded',{CallSid:sid(2),RecordingUrl:'https://api.twilio.com/2010-04-01/Accounts/AC1/Recordings/RE1',RecordingDuration:'14'}),s,env,monday10);
 await webhook(twilio('recorded',{CallSid:sid(2),RecordingUrl:'https://api.twilio.com/2010-04-01/Accounts/AC1/Recordings/RE1',RecordingDuration:'14'}),s,env,monday10);
 const cb=s.list({});assert.equal(cb.length,1,'a retried callback creates one item');assert.deepEqual([cb[0].data.caller,cb[0].data.reason,cb[0].data.seconds],['+37060000098','missed-forward',14]);
 assert.deepEqual(s.calls('2026-11-09').map(c=>c.forwarded),[true,false]);
});

test('outside opening hours and above the daily cap callers go to voicemail; recording off means no recording at all',async()=>{
 const s=fresh();s.configure(settings);
 await webhook(twilio('',{CallSid:sid(3),From:'+37060000097'}),s,env,sunday);
 assert.doesNotMatch(await (await webhook(twilio('menu',{CallSid:sid(3),Digits:'0'}),s,env,sunday)).text(),/<Dial/,'closed on Sunday');
 for(const n of [4,5]){await webhook(twilio('',{CallSid:sid(n),From:'+3706000009'+n}),s,env,monday10);}
 assert.match(await (await webhook(twilio('menu',{CallSid:sid(4),Digits:'0'}),s,env,monday10)).text(),/<Dial/);
 assert.doesNotMatch(await (await webhook(twilio('menu',{CallSid:sid(5),Digits:'0'}),s,env,monday10)).text(),/<Dial/,'the daily forward cap is 1');
 s.configure({...settings,recording:false,recordingDisclosure:''});
 assert.doesNotMatch(await (await webhook(twilio('menu',{CallSid:sid(5),Digits:'2'}),s,env,monday10)).text(),/<Record/);
});

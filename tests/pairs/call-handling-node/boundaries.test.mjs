import test from 'node:test';
import assert from 'node:assert/strict';
import {webhook} from '../../../client-runtime-adapters/modules/call-handling/api.ts';
import {env,settings,sid,fresh,twilio} from './helpers.mjs';
const now=Date.parse('2026-11-09T08:00:00.000Z');

test('forged callbacks, bad settings, foreign recording URLs and injected text are refused or escaped',async()=>{
 const s=fresh();
 assert.throws(()=>s.configure({...settings,recordingDisclosure:''}),{code:'invalid_settings'},'recording needs a disclosure');
 assert.throws(()=>s.configure({...settings,forwardTo:'060000001'}),{code:'invalid_settings'});
 assert.throws(()=>s.configure({...settings,weekly:{mon:[['17:00','09:00']]}}),{code:'invalid_settings'});
 s.configure({...settings,greeting:'Hello <Dial>+1999</Dial> & welcome'});
 const forged=await webhook(twilio('',{CallSid:sid(1),From:'+37060000099'},'wrong-token'),s,env,now);assert.equal(forged.status,403);assert.match(await forged.text(),/<Reject\/>/);
 assert.deepEqual(s.calls('2026-11-09'),[],'nothing from a forged request is stored');
 const ok=await (await webhook(twilio('',{CallSid:sid(1),From:'+37060000099'}),s,env,now)).text();assert.match(ok,/Hello &lt;Dial&gt;\+1999&lt;\/Dial&gt; &amp; welcome/);assert.doesNotMatch(ok,/<Dial>\+1999/);
 await webhook(twilio('recorded',{CallSid:sid(1),RecordingUrl:'https://evil.test/r.mp3',RecordingDuration:'5'}),s,env,now);assert.deepEqual(s.list({}),[],'only Twilio-hosted recordings are accepted');
 assert.match(await (await webhook(twilio('',{CallSid:'bad',From:'x'}),s,env,now)).text(),/<Hangup\/>/,'a malformed call ends safely');
 s.configure({...settings,enabled:false});assert.doesNotMatch(await (await webhook(twilio('',{CallSid:sid(2),From:'+37060000099'}),s,env,now)).text(),/<Gather/);
 assert.equal((await webhook(twilio('',{CallSid:sid(3)}),s,{},now)).status,403,'no auth token configured means no call is handled');
});

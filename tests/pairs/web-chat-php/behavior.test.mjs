import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const settings={greeting:'Hi! Ask about opening hours or bookings.',disclosure:'Answers come from information the owner approved.',noAnswer:'I am not sure. Leave your email and a person will reply.',enabled:true,retentionDays:30};
const entry=(question,answer,keywords,language='en',published=true)=>({question,answer,keywords,language,published});
test('PHP web chat answers only from published approved entries with the source, refuses unclear matches and escalates to a person',async()=>{
 const steps=[
  {public:true,query:{query:'intro'}},
  {as:'owner',body:{action:'save-settings',settings}},
  {public:true,query:{query:'intro'}},
  {as:'owner',body:{action:'save-entry',id:'hours',entry:entry('When are you open?','Mon–Fri 8–18, weekends 9–15.',['opening hours','open','weekend']),revision:0}},
  {as:'owner',body:{action:'save-entry',id:'parking',entry:entry('Where can I park?','Free parking behind the building.',['parking','car']),revision:0}},
  {as:'owner',body:{action:'save-entry',id:'darbo-laikas',entry:entry('Kada dirbate?','I–V 8–18 val.',['darbo laikas','dirbate'],'lt'),revision:0}},
  {as:'owner',body:{action:'save-entry',id:'draft',entry:entry('Do you cater weddings?','Yes, from 50 guests.',['wedding','catering'],'en',false),revision:0}},
  {public:true,body:{action:'ask',question:'What are your opening hours on the weekend?'}},
  {public:true,body:{action:'ask',question:'Is there parking for my car?',language:'en'}},
  {public:true,body:{action:'ask',question:'Kada dirbate šeštadienį?',language:'lt'}},
  {public:true,body:{action:'ask',question:'Do you cater a wedding?'}},
  {public:true,body:{action:'ask',question:'open parking'}},
  {public:true,body:{action:'ask',question:'Kada dirbate?',language:'en'}},
  {public:true,body:{action:'escalate',question:'Do you cater a wedding for 80 people?',name:'Ada',email:'ada@example.test',key:'chat-escalate-0000001'}},
  {public:true,body:{action:'escalate',question:'Do you cater a wedding for 80 people?',name:'Ada',email:'ada@example.test',key:'chat-escalate-0000001'}},
  {as:'staff',query:{query:'list'}},
  {as:'staff',query:{query:'gaps'}},
  {as:'staff',query:{query:'entries'}},
  {as:'owner',now:'2026-12-20T10:00:00.000Z',body:{action:'prune'}},
  {as:'staff',now:'2026-12-20T10:00:00.000Z',query:{query:'gaps'}},
  {as:'owner',body:{action:'save-settings',settings:{...settings,enabled:false}}},
  {public:true,query:{query:'intro'}},
  {public:true,body:{action:'ask',question:'When are you open?'}},
 ];
 const {node,php}=await parity('web-chat',steps,['SELECT matched,score,question IS NULL pruned FROM chat_questions ORDER BY at']);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[0].body.code,'unavailable');assert.equal(node[2].body.enabled,true);
 assert.deepEqual([node[7].body.answered,node[7].body.source.id],[true,'hours']);assert.equal(node[8].body.source.id,'parking');assert.equal(node[9].body.source.id,'darbo-laikas');
 assert.equal(node[10].body.answered,false,'an unpublished entry is never used');assert.equal(node[10].body.offerHuman,true);
 assert.equal(node[11].body.answered,false,'a tie between two entries is not a clear answer');assert.equal(node[12].body.answered,false,'the language filter applies');
 assert.equal(node[14].body.replayed,true);assert.equal(node[15].body.items[0].title.startsWith('Chat: Do you cater'),true);
 assert.deepEqual(node[16].body.stats,{questions:6,answered:3,unanswered:3});assert.equal(node[18].body.pruned,6,'all question text is past the 30-day retention');assert.equal(Object.keys(node[19].body.questions).length,0,'no question text remains');
 assert.deepEqual(node[21].body,{enabled:false});assert.equal(node[22].body.code,'unavailable');
});

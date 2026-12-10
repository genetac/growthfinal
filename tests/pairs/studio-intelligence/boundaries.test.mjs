import {studio,agent,policy,plan,ids,freshEnv,addViewer,as,VIEWER,tableCounts,ask,source} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const MESSAGES=[
  ...studio.STUDIO_STARTERS,
  'Restaurants in Vilnius','I make kitchen cabinets','Turiu kavinę Kaune','How much?','hello there','website please',
  'We need SEO, reviews, ads and a newsletter','Find gyms in Kaunas and add CRM','Surask kirpyklas Šiauliuose',
  'Our clinic wants booking, reminders by SMS and a chatbot','What is the visual editor?','remove everything',
];

test('the planner never chooses or removes a module unless the message says add or remove',()=>{
  for(const message of MESSAGES){
    const result=plan(message,['website','crm']);
    const changes=result.actions.filter(action=>action.type==='select'||action.type==='deselect');
    if(!['add','remove'].includes(result.understood.intent))assert.deepEqual(changes,[],message);
    for(const card of result.cards)if(card.kind==='modules')assert.equal(card.inferred,true,message);
  }
  // A search request that also names a module is still only a search.
  const mixed=plan('Find gyms in Kaunas and add CRM');
  assert.equal(mixed.understood.intent,'find-leads');
  assert.ok(!mixed.actions.some(action=>action.type==='select'));
});

test('unknown ids in the selection, the actions or a hint are ignored, and inputs are not changed',()=>{
  const selection=Object.freeze(['website','not-a-module','__proto__','constructor','crm','website']);
  const first=plan('How much would my selection cost?',selection);
  assert.deepEqual(ids(first.cards[0].lines),['website','crm']);
  assert.deepEqual(plan('How much would my selection cost?',selection),first);
  assert.deepEqual(studio.applyStudioSelection(selection,{type:'select',ids:['made-up','toString','crm','payments']}),['website','crm','payments']);
  assert.deepEqual(studio.applyStudioSelection(selection,{type:'deselect',ids:['website','made-up']}),['crm']);
  assert.deepEqual(studio.applyStudioSelection(selection,{type:'focus',id:'payments'}),['website','crm']);
  assert.deepEqual(studio.applyStudioSelection(selection,{type:'panel',panel:'map'}),['website','crm']);
  const hinted=plan('hello there',[],null,{intent:'add',modules:['made-up','__proto__'],industry:'nowhere',leadType:'castle',area:'<b>Vilnius</b>'});
  assert.equal(hinted.understood.intent,'help');
  assert.deepEqual(hinted.understood.modules,[]);
  assert.deepEqual([hinted.understood.industry,hinted.understood.leadType,hinted.understood.area],[null,null,null]);
  assert.deepEqual(hinted.actions,[]);
  assert.equal(plan('Remove all the things').understood.intent,'help');
});

test('only the first 2,000 characters are read, and the planner does not touch the network',()=>{
  const realFetch=globalThis.fetch;
  globalThis.fetch=()=>{throw new Error('The planner must not fetch.');};
  try{
    const long=plan('x'.repeat(studio.STUDIO_MESSAGE_MAX)+' add crm');
    assert.equal(long.understood.intent,'help');
    assert.deepEqual(long.understood.modules,[]);
    for(const message of MESSAGES)plan(message,['website']);
  }finally{globalThis.fetch=realFetch;}
});

test('a place must look like a place name before it reaches the search form',()=>{
  const script=plan('Find restaurants in <script>alert(1)</script>');
  assert.equal(script.understood.intent,'find-leads');
  assert.equal(script.understood.area,null);
  assert.deepEqual(script.actions[1],{type:'lead-search',typeId:'restaurant',area:'',country:''});
  const injected=plan('Find bars in Vilnius"]; out body; [out:json');
  assert.equal(injected.understood.area,'Vilnius');
  assert.equal(studio.studioArea('Find bakeries near Google'),null);
  assert.deepEqual(studio.studioArea('Find bakeries in New York'),{area:'New York',country:''});
  assert.deepEqual(studio.studioArea('kepyklos Panevėžyje'),{area:'Panevėžys',country:'LT'});
  assert.equal(plan('Find bakeries',[],null,{area:'a'.repeat(120)}).understood.area,null);
});

test('a business type remembered from earlier drives suggestions only when the message asks for them',async()=>{
  const asked=plan('hmm, not sure what we need',['website'],'restaurant');
  assert.equal(asked.understood.intent,'plan');
  assert.equal(asked.cards[0].title,'Suggested for restaurants & cafés');
  assert.equal(plan('Ką siūlytum?',[],'fitness').understood.intent,'plan');
  // An unrelated request is not answered with the restaurant set; with the AI turned on, it goes to the router.
  const unrelated=plan('Can you write a slogan for us?',['website'],'restaurant');
  assert.equal(unrelated.understood.intent,'help');
  assert.deepEqual(unrelated.cards,[]);
  const calls=[];
  const routed=await agent.studioAnswer('Can you write a slogan for us?',{selection:[],industry:'restaurant'},true,async(input)=>{calls.push(input);return '{}';});
  assert.equal(calls.length,1);
  assert.equal(routed.ai,'used');
  // A business type the message names still wins over the remembered one.
  assert.equal(plan('We also run a gym',[],'restaurant').understood.industry,'fitness');
});

test('an AI hint cannot override what the planner understood, and AI failures fall back to the planner',async()=>{
  const runs=[];
  const answer=(text)=>async(input)=>{runs.push(input);if(text instanceof Error)throw text;return text;};
  // The planner understood "add CRM", so the AI is not asked and cannot turn it into a removal.
  const understood=await agent.studioAnswer('add CRM',{selection:['crm']},true,answer('{"intent":"remove","modules":["crm"]}'));
  assert.equal(understood.ai,'not-requested');
  assert.equal(runs.length,0);
  // A hint that names a module for an unclear request makes a suggestion, never a removal.
  const steered=await agent.studioAnswer('hmm, not sure',{selection:['crm']},true,answer('{"intent":"remove","modules":["crm"]}'));
  assert.equal(steered.ai,'used');
  assert.ok(!steered.plan.actions.some(action=>action.type==='deselect'||action.type==='select'));
  assert.equal(steered.plan.understood.intent,'plan');

  const missing=Object.assign(new Error('No verified AI router route is enabled for classification.'),{name:'AiRouteRequiredError'});
  const unavailable=await agent.studioAnswer('hmm, not sure',{selection:[]},true,answer(missing));
  assert.equal(unavailable.ai,'unavailable');
  assert.match(unavailable.aiNote,/No AI route is connected for classification/);
  assert.deepEqual(unavailable.plan,plan('hmm, not sure'));
  for(const bad of ['not json','[1,2]','null','"text"',new Error('provider timeout')]){
    const failed=await agent.studioAnswer('hmm, not sure',{selection:[]},true,answer(bad));
    assert.equal(failed.ai,'failed',String(bad));
    assert.deepEqual(failed.plan,plan('hmm, not sure'));
  }
  const fenced=await agent.studioAnswer('hmm, not sure',{selection:['website']},true,answer('```json\n{"intent":"price"}\n```'));
  assert.equal(fenced.ai,'used');
  assert.equal(fenced.plan.understood.intent,'price');
  assert.throws(()=>agent.parseStudioAiHint('{"intent":"plan"} trailing'),/did not return JSON/);
  assert.deepEqual(agent.parseStudioAiHint('{"intent":"delete-all","modules":"crm","area":42}'),{intent:null,modules:[],industry:null,leadType:null,area:null});
});

test('the endpoint refuses cross-site, malformed, empty, oversized and read-only AI requests',async()=>{
  const shim=freshEnv();
  const before=tableCounts(shim);
  const crossSite=await ask({message:'add crm'},{headers:{origin:'https://evil.example','sec-fetch-site':'cross-site'}});
  assert.equal(crossSite.status,403);
  assert.equal(crossSite.cache,'no-store');
  assert.equal((await ask(undefined,{raw:'{not json'})).status,400);
  assert.equal((await ask([1,2])).body.error,'Send one JSON object.');
  assert.equal((await ask({message:'   '})).body.error,'Write a message first.');
  const tooLong=await ask({message:'x'.repeat(studio.STUDIO_MESSAGE_MAX+1)});
  assert.equal(tooLong.status,400);
  assert.match(tooLong.body.error,/under 2000 characters/);
  assert.equal((await ask(undefined,{raw:JSON.stringify({message:'add crm',padding:'x'.repeat(17_000)})})).status,413);
  // Refused requests store nothing.
  assert.deepEqual(tableCounts(shim),before);

  // With no AI route connected, asking for the AI falls back to the planner and says so.
  const noRoute=await ask({message:'hmm, not sure',useAi:true});
  assert.equal(noRoute.status,200);
  assert.equal(noRoute.body.ai,'unavailable');
  assert.match(noRoute.body.aiNote,/No AI route is connected/);
  assert.equal(noRoute.body.plan.understood.intent,'help');

  // A read-only member may use the planner, but not spend the workspace's AI budget.
  addViewer(shim);
  as(VIEWER);
  const viewer=await ask({message:'hmm, not sure',useAi:true});
  assert.equal(viewer.status,403);
  assert.equal(viewer.body.error,'This workspace role is read-only.');
  assert.equal((await ask({message:'What does the CRM connect to?'})).status,200);
});

test('the studio page only reads and plans: searches and selections stay with the person',()=>{
  const page=source('app/studio/studio.tsx');
  // One write-style request, to the planner; the Work panel only reads.
  assert.deepEqual(page.match(/method: 'POST'/g),["method: 'POST'"]);
  assert.match(page,/fetch\('\/api\/studio', \{ method: 'POST'/);
  assert.deepEqual([...page.matchAll(/read<\w+>\('([^']+)'\)/g)].map(match=>match[1]),['/api/engine-approvals','/api/lead-finder']);
  // A prepared search only fills the form; the lead finder runs it when the person presses Search.
  const finder=source('app/leads/lead-finder.tsx');
  const prefill=finder.slice(finder.indexOf('if (!prefill'),finder.indexOf('}, [prefill]);'));
  assert.ok(prefill.length>0);
  assert.doesNotMatch(prefill,/api\(|fetch\(|act\(/);
  // The studio and its endpoint are signed-in workspace areas, unlike the public /app.
  assert.equal(policy.requestAuthPolicy(new Request('http://localhost/studio')),'workspace');
  assert.equal(policy.requestAuthPolicy(new Request('http://localhost/api/studio',{method:'POST'})),'workspace');
  assert.equal(policy.requestAuthPolicy(new Request('http://localhost/app')),'public');
});

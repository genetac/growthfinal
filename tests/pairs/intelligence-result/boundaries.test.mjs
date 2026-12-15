import {format,voice,job,CALLS,STAMP,OWNER,reading,claim,voiceResult,studioResult,draft,resealed,qaReceipt,QA_OUTPUT,source} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const build=(overrides)=>format.buildIntelligenceResult(draft(overrides));
/** The builder refuses, listing a problem that matches. */
async function refused(overrides,pattern){
  await assert.rejects(build(overrides),error=>error instanceof format.IntelligenceResultError&&error.problems.some(problem=>pattern.test(problem)),String(pattern));
}
/** The check lists a problem that matches. */
async function flagged(result,pattern){
  const problems=await format.checkIntelligenceResult(result);
  assert.ok(problems.some(problem=>pattern.test(problem)),`${pattern} in ${JSON.stringify(problems)}`);
}

test('an AI route can suggest but never observe or confirm: the builder settles it, the check refuses it',async()=>{
  const result=await build({claims:[
    {id:'a',label:'Read by AI',value:'x',certainty:'confirmed',by:'ai',evidence:[{kind:'record',ref:'r:1',label:'Record'}]},
    {id:'b',label:'Read by AI',value:'y',certainty:'observed',by:'ai',evidence:[{kind:'record',ref:'r:2',label:'Record'}]},
  ]});
  assert.deepEqual(result.claims.map(item=>[item.certainty,item.by]),[['suggested','ai'],['suggested','ai']]);
  assert.ok(result.claims.every(item=>/stays a suggestion until a person confirms it/.test(item.note)));
  await flagged(await resealed(result,copy=>{copy.claims[0].certainty='confirmed';}),/an AI route can suggest; it cannot confirm/);
  await flagged(await resealed(result,copy=>{copy.claims[1].certainty='observed';}),/an AI route can suggest; it cannot observe/);
  await flagged(await resealed(result,copy=>{copy.claims[0].confirmation={by:OWNER,at:STAMP};}),/only a person's claim carries a confirmation/);
});

test('only a named person confirms: rules cannot, and a person\'s claim must say who and when',async()=>{
  const settled=await build({claims:[
    {id:'with-words',label:'Words',value:'x',certainty:'confirmed',by:'rules',evidence:[{kind:'quote',source:'message',text:'x'}]},
    {id:'without',label:'Nothing',value:'y',certainty:'confirmed',by:'rules',note:'Inferred.'},
  ]});
  assert.deepEqual(settled.claims.map(item=>item.certainty),['observed','suggested']);
  assert.ok(settled.claims.every(item=>/No person has confirmed it/.test(item.note)));
  await flagged(await resealed(settled,copy=>{copy.claims[0].certainty='confirmed';}),/only a person can confirm/);
  await refused({claims:[{id:'p',label:'Owner said',value:'z',certainty:'confirmed',by:'person'}]},/records who made it and when/);
  await refused({claims:[{id:'p',label:'Owner said',value:'z',certainty:'confirmed',by:'person',confirmation:{by:'',at:STAMP}}]},/without who and when/);
  await refused({claims:[{id:'p',label:'Owner said',value:'z',certainty:'confirmed',by:'person',confirmation:{by:OWNER,at:'yesterday'}}]},/without who and when/);
  await refused({claims:[{id:'p',label:'Owner said',value:'z',certainty:'suggested',by:'person',note:'Maybe.',confirmation:{by:OWNER,at:STAMP}}]},/confirmed or missing/);
});

test('a number without evidence becomes missing and its value is not kept; a person or an example may state one',async()=>{
  const result=await build({claims:[
    {id:'visits',label:'Monthly visits',value:1200,unit:'visits',certainty:'observed',by:'rules'},
    {id:'price',label:'Starting price',value:'€490',unit:'EUR',certainty:'suggested',by:'ai',note:'The AI said so.'},
    {id:'said',label:'Party size',value:5,unit:'people',certainty:'confirmed',by:'person',confirmation:{by:OWNER,at:STAMP}},
    {id:'sample',label:'Sample price',value:99,unit:'EUR',certainty:'example',by:'rules'},
    {id:'backed',label:'Measured visits',value:1200,unit:'visits',certainty:'observed',by:'rules',evidence:[{kind:'record',ref:'analytics:2026-11',label:'Analytics export'}]},
  ]});
  const [visits,price,said,sample,backed]=result.claims;
  for(const item of [visits,price]){
    assert.deepEqual([item.certainty,item.value,item.display],['missing',null,'']);
    assert.match(item.needed,/^Evidence for /);
    assert.match(item.note,/A number came without evidence, so it is not shown/);
  }
  assert.doesNotMatch(JSON.stringify([visits,price]),/1200|490/,'the unsupported number is gone');
  assert.deepEqual([said.certainty,said.value,sample.certainty,sample.value,backed.certainty,backed.value],['confirmed',5,'example',99,'observed',1200]);
  await flagged(await resealed(result,copy=>{Object.assign(copy.claims[0],{certainty:'suggested',value:1200,display:'1200',note:'Guessed.'});}),/a number needs evidence/);
  await flagged(await resealed(result,copy=>{copy.claims[0].value='1200';}),/a missing claim has no value/);
});

test('a skill can only propose: it cannot report an action run, approved or done, nor bypass the engine host',async()=>{
  const action={id:'go',label:'Publish the post',command:'gbp.publish',input:{},risk:'publishes',decidedBy:'engine-host'};
  const result=await build({actions:[action,{id:'look',label:'Open the map',command:'studio.panel',input:{panel:'map'},risk:'read-only',decidedBy:'person'}]});
  assert.deepEqual(result.actions.map(item=>item.status),['proposed','proposed']);
  for(const status of ['done','approved','running'])await refused({actions:[{...action,status}]},/can only propose it/);
  await refused({actions:[{...action,decidedBy:'person'}]},/goes through the engine host's approvals and budgets/);
  await refused({actions:[{...action,risk:'free'}]},/risk classes/);
  await refused({actions:[{...action,command:'publish'}]},/namespaced command/);
  await refused({actions:[{...action,executedAt:STAMP}]},/does not record running them/);
  await refused({actions:[action,action]},/Two actions share the id "go"/);
  await flagged(await resealed(result,copy=>{copy.actions[0].status='done';}),/a skill can only propose an action/);
  await flagged(await resealed(result,copy=>{copy.actions[1].receipt='rcpt_1';}),/unknown member "receipt"/);
});

test('a sealed result shows any later change, and an unknown member is refused',async()=>{
  const result=await build();
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  const upgraded=structuredClone(result);
  upgraded.claims[0].certainty='confirmed';
  await flagged(upgraded,/the result changed after it was sealed/);
  const extra=structuredClone(result);
  extra.claims[0].value='other words';
  await flagged(extra,/the result changed after it was sealed/);
  await flagged(await resealed(result,copy=>{copy.approved=true;}),/unknown member "approved"/);
  await flagged(await resealed(result,copy=>{copy.claims[0].trusted=true;}),/unknown member "trusted"/);
  await flagged({...result,sha256:'not a digest'},/must seal the result/);
  assert.deepEqual(await format.checkIntelligenceResult(null),['A result is one JSON object.']);
});

test('claims need their grounds: exact quotes, a record name, a reason for a suggestion, what settles a gap, unique ids',async()=>{
  await refused({claims:[{id:'q',label:'Quote',value:'x',certainty:'observed',by:'rules',evidence:[{kind:'quote',source:'message',text:'words',start:0,end:3}]}]},/does not span the quoted words/);
  await refused({claims:[{id:'q',label:'Quote',value:'x',certainty:'observed',by:'rules',evidence:[{kind:'quote',source:'message',text:''}]}]},/quotes nothing/);
  await refused({claims:[{id:'q',label:'Record',value:'x',certainty:'observed',by:'rules',evidence:[{kind:'record',ref:'',label:'Nothing'}]}]},/names no record/);
  await refused({claims:[{id:'q',label:'Guess',value:'x',certainty:'suggested',by:'rules'}]},/a suggestion needs evidence or a note/);
  await refused({claims:[{id:'q',label:'Gap',value:null,certainty:'missing',by:'rules'}]},/says what would settle it/);
  await refused({claims:[{id:'q',label:'Odd',value:'x',certainty:'likely',by:'rules',note:'?'}]},/unknown certainty/);
  await refused({claims:[{id:'q',label:'Odd',value:'x',certainty:'suggested',by:'model',note:'?'}]},/rules, ai or person/);
  const one={id:'same',label:'Same',value:'x',certainty:'suggested',by:'rules',note:'One.'};
  await refused({claims:[one,one]},/Two claims share the id "same"/);
  await refused({inputSha256:'abc'},/inputSha256/);
  await refused({scope:{workspaceId:null,businessId:null,subject:''}},/scope needs/);
  await refused({routes:[{task:'extraction',routeId:'r',provider:'p',model:'m'}],cost:{state:'none'}},/the cost is not none/);
  const observedRules=await build({claims:[{id:'bare',label:'Bare',value:'x',certainty:'observed',by:'rules',note:'From somewhere.'}]});
  assert.deepEqual([observedRules.claims[0].certainty,/What it was read from is not recorded/.test(observedRules.claims[0].note)],['suggested',true]);
});

test('voice: words that are not in the transcript are not evidence, and a person\'s ruling stands over the AI reading',async()=>{
  const text=CALLS.ltReservation;
  const tampered=structuredClone(reading(text));
  const name=tampered.fields.find(field=>field.key==='name');
  name.evidence='Ona Onaitė';
  const result=await voice.voiceReadingResult({reading:tampered,transcript:text,heardBy:'staff',createdAt:STAMP});
  const nameClaim=claim(result,'field:name');
  assert.deepEqual([nameClaim.certainty,nameClaim.evidence],['suggested',[]],'a quote the transcript does not have proves nothing');
  assert.match(nameClaim.note,/Inferred from the rest of the call/);

  const ai={state:'used',reading:{intent:'reservation',fields:[{key:'partySize',value:'5',quote:'keturiems žmonėms'}]},note:'Read again.'};
  const ruled=await voiceResult(text,{ai,reviews:{partySize:{verdict:'correct',corrected:'',extracted:'4',reviewedBy:OWNER,createdAt:STAMP}}});
  assert.equal(claim(ruled,'ai:partySize'),undefined);
  assert.deepEqual([claim(ruled,'field:partySize').certainty,claim(ruled,'field:partySize').value],['confirmed',4]);
  const unruled=await voiceResult(text,{ai});
  assert.equal(claim(unruled,'ai:partySize').by,'ai');
  assert.deepEqual(unruled.routes,[{task:'extraction',routeId:'',provider:'',model:''}],'an AI route with no recorded name is still listed');

  const wrongNoValue=await voiceResult(text,{reviews:{time:{verdict:'wrong',corrected:'',extracted:'19:30',reviewedBy:OWNER,createdAt:STAMP}}});
  const time=claim(wrongNoValue,'field:time');
  assert.deepEqual([time.certainty,time.by,time.value,time.confirmation.by],['missing','person',null,OWNER]);
  assert.match(time.needed,/from the caller/);
});

test('studio: an answer the AI route helped with is never observed, and it names the route',async()=>{
  const route={task:'classification',routeId:'route-studio',provider:'custom',model:'studio-test'};
  const result=await studioResult('Something for my guests',{hint:{intent:'plan',modules:['table-reservations'],industry:'restaurant'},ai:'used',aiNote:'Interpreted with your AI router.',route});
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  const understood=result.claims.filter(item=>item.id.startsWith('understood:'));
  assert.ok(understood.length&&understood.every(item=>item.by==='ai'&&item.certainty==='suggested'));
  const fromHint=claim(result,'suggest:table-reservations');
  assert.deepEqual([fromHint.by,fromHint.certainty],['ai','suggested']);
  assert.deepEqual([result.routes,result.cost.state,result.notes],[[route],'unavailable',['Interpreted with your AI router.']]);
  assert.ok(result.actions.every(action=>action.risk==='read-only'||action.command==='lead-finder.find'));
});

test('AI jobs: an unmapped recipe is refused, a failed job is missing its answer, references it was not given are left out',async()=>{
  await assert.rejects(job.internalAIJobResult(qaReceipt({recipeId:'content_gap'})),/content_gap recipe is not mapped/);
  const failed=await job.internalAIJobResult(qaReceipt({status:'failed',output:null,error:'The AI route returned no JSON.'}));
  assert.deepEqual(await format.checkIntelligenceResult(failed),[]);
  assert.deepEqual(failed.claims.map(item=>[item.id,item.certainty,item.note]),[['answer','missing','The AI route returned no JSON.']]);
  assert.deepEqual([failed.actions,failed.routes.length,failed.cost.state],[[],1,'unavailable']);

  const invented=await job.internalAIJobResult(qaReceipt({output:{...QA_OUTPUT,confirmedIssues:[{issue:'Made up',evidenceRefs:['claim:not-given']}],severity:{}}}));
  const made=claim(invented,'issue:1');
  assert.deepEqual([made.certainty,made.evidence],['suggested',[]]);
  assert.match(made.note,/not given \(claim:not-given\); those are left out/);
  assert.equal(invented.claims.some(item=>item.id.startsWith('severity:')),false);
  const tampered=await resealed(invented,copy=>{copy.claims[0].certainty='confirmed';});
  await flagged(tampered,/an AI route can suggest; it cannot confirm/);
});

test('the result builders read and describe only: no network, database, AI route or stored state',()=>{
  for(const path of ['lib/intelligence-result.ts','lib/voice-desk-result.ts','lib/studio-result.ts','lib/internal-ai-job-result.ts']){
    const code=source(path);
    assert.doesNotMatch(code,/\bfetch\(|\.prepare\(|runAITaskText|INSERT |UPDATE |localStorage|sessionStorage/,path);
  }
  assert.match(source('app/api/studio/route.ts'),/studioPlanResult\([\s\S]*?\)\s*\.catch\(\(\) => null\)/,'a result that cannot be built never takes the answer down');
  assert.match(source('lib/voice-desk.ts'),/catch \{\s*return \{ \.\.\.view, result: null \};/);
  assert.match(source('app/api/internal-ai-jobs/route.ts'),/internalAIJobResult\(receipt\)\.catch\(\(\) => null\)/);
});

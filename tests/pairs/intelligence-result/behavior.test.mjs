import {format,host,extract,planner,CALLS,STAMP,OWNER,PROFILE,sha256,reading,claim,quotes,voiceResult,studioResult,qaReceipt,REQUEST_HASH,job,freshEnv,askStudio,voiceAct,voiceDesk,seedAiJobs,aiJobs,tableCounts,source} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

/** Every quote with a position is the exact text at that position. */
function quotesAreExact(text,result,from){
  for(const item of result.claims)for(const ref of quotes(item))if(ref.source===from&&ref.start!==undefined)assert.equal(text.slice(ref.start,ref.end),ref.text,`${item.id}: quote`);
}

test('the five certainties are the design system\'s five line styles, and a result seals itself',async()=>{
  assert.deepEqual([...format.CERTAINTIES],['observed','confirmed','suggested','example','missing']);
  const tokens=source('app/design-tokens.css');
  for(const certainty of format.CERTAINTIES)assert.match(tokens,new RegExp(`${format.certaintyLine(certainty)}:`),certainty);
  const result=await format.buildIntelligenceResult({
    skill:{id:'example.skill',version:'example/1'},scope:{workspaceId:null,businessId:null,subject:'example'},inputSha256:sha256('read'),
    summary:'Five kinds of claim.',createdAt:STAMP,
    claims:[
      {id:'observed',label:'Observed',value:'read',certainty:'observed',by:'rules',evidence:[{kind:'record',ref:'record:1',label:'A stored record'}]},
      {id:'confirmed',label:'Confirmed',value:'yes',certainty:'confirmed',by:'person',confirmation:{by:OWNER,at:STAMP}},
      {id:'suggested',label:'Suggested',value:'maybe',certainty:'suggested',by:'ai',note:'Inferred.'},
      {id:'example',label:'Example',value:'Anna',certainty:'example',by:'rules'},
      {id:'missing',label:'Missing',value:null,certainty:'missing',by:'rules',needed:'Ask the owner.'},
    ],
  });
  assert.equal(result.format,'growthfinal-result/1');
  assert.deepEqual(result.claims.map(item=>item.certainty),[...format.CERTAINTIES]);
  assert.deepEqual([result.routes,result.cost,result.notes,result.actions],[[],{state:'none'},[],[]]);
  const {sha256:seal,...body}=result;
  assert.equal(seal,await host.digestOf(body),'the seal is the SHA-256 of the canonical JSON of everything else');
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  assert.deepEqual(await format.checkIntelligenceResult(JSON.parse(JSON.stringify(result))),[],'it survives a trip through JSON');
});

test('a call staff typed: each value is observed with the caller\'s exact words, and the result points at the transcript',async()=>{
  const text=CALLS.ltReservation;
  const result=await voiceResult(text);
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  assert.deepEqual(result.skill,{id:'voice-desk.reading',version:extract.VOICE_EXTRACTOR});
  assert.deepEqual(result.scope,{workspaceId:null,businessId:null,subject:'voice-call'});
  assert.equal(result.inputSha256,sha256(text),'the input is the transcript');
  assert.deepEqual([result.routes,result.cost],[[],{state:'none'}]);
  assert.equal(result.summary,reading(text).summary);
  assert.deepEqual(result.claims.map(item=>[item.id,item.certainty,item.by]),[
    ['field:intent','observed','rules'],['field:name','observed','rules'],['field:phone','observed','rules'],
    ['field:date','observed','rules'],['field:time','observed','rules'],['field:partySize','observed','rules'],
  ]);
  const party=claim(result,'field:partySize');
  assert.deepEqual([party.value,party.unit,party.display,quotes(party)[0].text],[4,'people','4 people','keturiems žmonėms']);
  assert.deepEqual([claim(result,'field:date').value,claim(result,'field:time').value,claim(result,'field:phone').value],['2026-12-12','19:30','+37061234567']);
  quotesAreExact(text,result,'transcript');
  assert.deepEqual(result.actions,[],'a call that is not stored has nothing to call back');
});

test('a value the reader had to assume is a suggestion; what the call still needs is missing, with what settles it',async()=>{
  const text=CALLS.enNextYear;
  const result=await voiceResult(text);
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  const date=claim(result,'field:date');
  assert.deepEqual([date.certainty,date.value,quotes(date)[0].text],['suggested','2027-12-01','1 December']);
  assert.match(date.note,/^Next year assumed/);
  assert.deepEqual([claim(result,'field:time').certainty,claim(result,'field:partySize').value],['observed',3]);
  const phone=claim(result,'field:phone');
  assert.deepEqual([phone.certainty,phone.value,phone.by,phone.evidence],['missing',null,'rules',[]]);
  assert.match(phone.needed,/caller ID/);
  quotesAreExact(text,result,'transcript');
});

test('staff reviews become a person\'s claims: confirmed, corrected with what the reader had, or added where it missed',async()=>{
  const text=CALLS.ltReservation;
  const reviews={
    partySize:{verdict:'correct',corrected:'',extracted:'4',reviewedBy:OWNER,createdAt:'2026-12-10T09:05:00.000Z'},
    time:{verdict:'wrong',corrected:'20:00',extracted:'19:30',reviewedBy:OWNER,createdAt:'2026-12-10T09:05:00.000Z'},
    notes:{verdict:'missed',corrected:'A table by the window',extracted:'',reviewedBy:OWNER,createdAt:'2026-12-10T09:05:00.000Z'},
  };
  const result=await voiceResult(text,{reviews});
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  const party=claim(result,'field:partySize');
  assert.deepEqual([party.certainty,party.by,party.value,party.confirmation],['confirmed','person',4,{by:OWNER,at:'2026-12-10T09:05:00.000Z'}]);
  assert.equal(quotes(party)[0].text,'keturiems žmonėms','a confirmed value keeps the words it came from');
  const time=claim(result,'field:time');
  assert.deepEqual([time.certainty,time.by,time.value,time.evidence],['confirmed','person','20:00',[]]);
  assert.match(time.note,/the reader had “19:30”/);
  const notes=claim(result,'field:notes');
  assert.deepEqual([notes.certainty,notes.by,notes.value],['confirmed','person','A table by the window']);
  assert.match(notes.note,/missed/);
  assert.deepEqual([claim(result,'field:name').certainty,claim(result,'field:name').by],['observed','rules'],'unreviewed values are unchanged');
});

test('a second AI reading adds suggestions only where it reads something else, quoting the call, and names its route',async()=>{
  const text=CALLS.ltReservation;
  const reader=extract.parseVoiceAiReading(JSON.stringify({intent:'reservation',fields:[
    {key:'phone',value:'+37061234567',quote:'8 612 34567'},
    {key:'partySize',value:'5',quote:'keturiems žmonėms'},
  ]}),text);
  const route={task:'extraction',routeId:'route-reader',provider:'custom',model:'reader-test'};
  const result=await voiceResult(text,{ai:{state:'used',reading:reader,comparison:extract.compareVoiceReadings(reading(text),reader),note:'Read again by your AI route.',route}});
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  const other=claim(result,'ai:partySize');
  assert.deepEqual([other.certainty,other.by,other.value,other.unit,quotes(other)[0].text],['suggested','ai',5,'people','keturiems žmonėms']);
  assert.match(other.note,/differs from the built-in reader \(“4”\)/);
  assert.equal(claim(result,'field:partySize').value,4,'the built-in reading stays as it was');
  assert.match(claim(result,'field:phone').note,/The AI reading agrees/);
  assert.equal(claim(result,'ai:phone'),undefined,'agreement adds no second claim');
  assert.deepEqual(result.routes,[route]);
  assert.equal(result.cost.state,'unavailable');
  assert.deepEqual(result.notes,['Read again by your AI route.']);
  quotesAreExact(text,result,'transcript');
});

test('a call heard by speech to text: even quoted values stay suggestions until staff confirm them',async()=>{
  const route={task:'transcription',routeId:'route-stt',provider:'custom',model:'stt-test'};
  const result=await voiceResult(CALLS.ltReservation,{heardBy:route});
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  assert.ok(result.claims.every(item=>item.certainty==='suggested'&&item.by==='rules'));
  assert.ok(result.claims.every(item=>/Heard by speech to text/.test(item.note)&&quotes(item).length===1));
  assert.deepEqual(result.routes,[route]);
  assert.equal(result.cost.state,'unavailable');
});

test('the studio planner: understanding and suggestions quote the owner, usual modules name the catalog\'s set, buttons are proposals',async()=>{
  const message='We run a restaurant in Vilnius and want online table bookings';
  const result=await studioResult(message,{selection:['website']});
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  assert.deepEqual(result.skill,{id:'studio.planner',version:planner.STUDIO_PLANNER});
  assert.equal(result.inputSha256,await host.digestOf({message,selection:['website'],industry:null}));
  const plan=planner.planStudioMessage(message,{selection:['website'],industry:null});
  assert.equal(result.summary,plan.reply);
  assert.deepEqual([claim(result,'understood:intent').value,claim(result,'understood:intent').certainty],['plan','suggested']);
  assert.deepEqual(quotes(claim(result,'understood:area')),[{kind:'quote',source:'message',text:'Vilnius',start:23,end:30}]);
  const booking=claim(result,'suggest:table-reservations');
  assert.deepEqual([booking.certainty,booking.by,quotes(booking)[0].text,booking.note],['suggested','rules','table bookings','You mentioned “table bookings”']);
  const usual=plan.cards[0].modules.slice(1).map(line=>claim(result,`suggest:${line.id}`));
  assert.ok(usual.length&&usual.every(item=>item.evidence[0].ref==='catalog:industry-starter:restaurant'));
  assert.ok(result.claims.every(item=>item.certainty!=='observed'||item.evidence.length));
  quotesAreExact(message,result,'message');
  assert.deepEqual(result.actions.map(action=>[action.command,action.risk,action.status,action.decidedBy]),
    plan.actions.map(action=>[`studio.${action.type}`,'read-only','proposed','person']));
});

test('studio prices are observed from the catalog, totals are suggested sums that list what they add up',async()=>{
  const result=await studioResult('How much would my selection cost?',{selection:['website','table-reservations','crm']});
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  const prices=result.claims.filter(item=>item.id.startsWith('price:'));
  assert.deepEqual(prices.map(item=>[item.id,item.certainty,typeof item.value,item.unit,item.evidence[0].ref]),[
    ['price:website','observed','number','EUR','catalog:website'],
    ['price:table-reservations','observed','number','EUR','catalog:table-reservations'],
    ['price:crm','observed','number','EUR','catalog:crm'],
  ]);
  const total=claim(result,'total:EUR:one-time');
  assert.equal(total.certainty,'suggested');
  assert.equal(total.value,prices.reduce((sum,item)=>sum+item.value,0));
  assert.deepEqual(total.evidence.map(ref=>ref.ref),prices.map(item=>item.evidence[0].ref));
  assert.match(total.note,/not a binding offer/);
});

test('a studio search names the place in the owner\'s words; running it would store leads, so a person decides',async()=>{
  const result=await studioResult('Find dentists in Vilnius');
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  assert.deepEqual(quotes(claim(result,'lead-search')).map(ref=>ref.text),['Vilnius']);
  const search=result.actions.find(action=>action.command==='lead-finder.find');
  assert.deepEqual([search.risk,search.decidedBy,search.status,search.input],['writes-data','person','proposed',{typeId:'dentist',area:'Vilnius',country:'LT'}]);
  const unread=await studioResult('Hello there');
  assert.deepEqual(unread.claims.map(item=>[item.id,item.certainty,item.value]),[['understood:intent','missing',null]]);
  assert.match(unread.claims[0].needed,/names a business/);
});

test('a Technical QA draft: issues stay suggestions with the evidence the job was given, checks are proposals for a person',async()=>{
  const result=await job.internalAIJobResult(qaReceipt());
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  assert.deepEqual(result.skill,{id:'ai-job.technical_qa',version:'2'});
  assert.deepEqual(result.scope,{workspaceId:'ws-example',businessId:'biz-example',subject:'ai-job:internal_ai_draft_example'});
  assert.equal(result.inputSha256,REQUEST_HASH);
  assert.deepEqual(result.routes,[{task:'verification',routeId:'route-qa',provider:'custom',model:'qa-model'}]);
  assert.deepEqual(result.cost,{state:'unavailable',note:'The AI router has no measured cost for this call (cost tier 2).'});
  assert.ok(result.notes.includes('Independent verification: not-configured.'));
  const issues=result.claims.filter(item=>item.id.startsWith('issue:'));
  assert.deepEqual(issues.map(item=>[item.certainty,item.by,item.evidence.map(ref=>ref.ref)]),[
    ['suggested','ai',['claim:crawl-404']],['suggested','ai',['claim:lcp']],['suggested','ai',[]],
  ]);
  assert.ok(issues.every(item=>/an AI route cannot confirm/.test(item.note)));
  assert.deepEqual(claim(result,'non-issue:1').evidence.map(ref=>ref.ref),['source:crawl-example']);
  assert.deepEqual([claim(result,'severity:1').value,claim(result,'severity:1').certainty],['medium','suggested']);
  assert.deepEqual([claim(result,'missing:1').certainty,claim(result,'missing:1').needed],['missing','Field data from visitors on phones']);
  assert.deepEqual(result.actions.map(action=>[action.command,action.risk,action.decidedBy,action.status]),[
    ['technical-qa.check','read-only','person','proposed'],['technical-qa.check','read-only','person','proposed'],
  ]);
});

test('the studio endpoint answers as before and adds the same answer in the shared format, storing nothing',async()=>{
  const shim=freshEnv();
  const before=tableCounts(shim);
  const message='We run a restaurant in Vilnius and want online table bookings';
  const answer=await askStudio({message,selection:['website']});
  assert.equal(answer.status,200);
  assert.deepEqual(tableCounts(shim),before,'the planner and its result store nothing');
  assert.deepEqual(Object.keys(answer.body).sort(),['ai','aiNote','plan','result']);
  assert.deepEqual(await format.checkIntelligenceResult(answer.body.result),[]);
  const local=await studioResult(message,{selection:['website']});
  assert.deepEqual(answer.body.result.claims,JSON.parse(JSON.stringify(local.claims)),'the endpoint and the page plan the same way');
  assert.deepEqual([answer.body.result.scope.workspaceId,answer.body.result.routes],[null,[]]);
  // An owner may ask for the AI route; none is connected here, so the planner answers and the result says why.
  const unread=await askStudio({message:'Hello there',selection:[],useAi:true});
  assert.equal(unread.body.ai,'unavailable');
  assert.deepEqual(await format.checkIntelligenceResult(unread.body.result),[]);
  assert.deepEqual([unread.body.result.routes,unread.body.result.notes],[[],[unread.body.aiNote]]);
});

test('the voice desk shows every stored call with its result: a review and a status change show up in it',async()=>{
  freshEnv();
  const saved=await voiceAct({action:'profile',profile:PROFILE});
  assert.equal(saved.status,200);
  const typed=await voiceAct({action:'typed',profileId:saved.body.profile.id,transcript:CALLS.ltReservation});
  assert.equal(typed.status,200);
  const call=typed.body.case;
  assert.deepEqual(await format.checkIntelligenceResult(call.result),[]);
  assert.equal(call.result.scope.subject,`voice-case:${call.id}`);
  assert.ok(call.result.scope.workspaceId);
  assert.equal(call.result.inputSha256,call.transcriptSha256);
  assert.deepEqual(call.result.actions.map(action=>[action.id,action.command,action.risk,action.decidedBy,action.input]),
    [['call-back','voice-desk.set-status','writes-data','person',{caseId:call.id,status:'called-back'}]]);

  const reviewed=await voiceAct({action:'review',caseId:call.id,reviews:[{field:'partySize',verdict:'correct'}]});
  const party=claim(reviewed.body.case.result,'field:partySize');
  assert.deepEqual([party.certainty,party.by,party.confirmation.by],['confirmed','person',OWNER]);
  const done=await voiceAct({action:'status',caseId:call.id,status:'called-back',note:''});
  assert.deepEqual(done.body.case.result.actions,[],'nothing left to propose once staff called back');
  const listed=await voiceDesk();
  assert.equal(listed.body.cases[0].result.sha256,done.body.case.result.sha256,'the list and the case agree');
  assert.deepEqual(await format.checkIntelligenceResult(listed.body.cases[0].result),[]);
});

test('the AI job list adds the shared result to Technical QA receipts, built from the receipt it lists, and stores nothing',async()=>{
  const shim=freshEnv();
  seedAiJobs(shim);
  const first=await aiJobs();
  assert.equal(first.status,200);
  const before=tableCounts(shim);
  const listed=await aiJobs();
  assert.deepEqual(tableCounts(shim),before,'listing builds results without storing them');
  assert.deepEqual(listed.body,first.body,'the same receipts give the same results, seal included');
  const [drafted,failed,gap]=listed.body.receipts;
  assert.deepEqual([drafted.id,failed.id,gap.id],['internal_ai_draft_result','internal_ai_draft_failed','internal_ai_draft_gap']);
  assert.equal('result' in gap,false,'a recipe with no mapping is listed as before');
  const {result,...receipt}=drafted;
  assert.deepEqual(Object.keys(receipt).sort(),Object.keys(gap).sort(),'the receipt itself is unchanged');
  assert.deepEqual(await format.checkIntelligenceResult(result),[]);
  assert.deepEqual(result,JSON.parse(JSON.stringify(await job.internalAIJobResult(receipt))),'the endpoint adds what the builder makes of the listed receipt');
  assert.deepEqual(result.scope,{workspaceId:'ws-result',businessId:'biz-result',subject:'ai-job:internal_ai_draft_result'});
  assert.deepEqual(claim(result,'issue:2').evidence.map(ref=>ref.ref),['claim:lcp']);
  assert.equal(claim(result,'severity:2').certainty,'missing');
  assert.deepEqual(await format.checkIntelligenceResult(failed.result),[]);
  assert.deepEqual(failed.result.claims.map(item=>[item.id,item.certainty,item.note]),[['answer','missing','The AI route returned no JSON.']]);
});

import {extract,store,studio,CALLS,CALL_TIME,PROFILE,OWNER,reading,value,freshEnv,workspaceOf,desk,act,upload,stubSpeech,connectSpeech,connectReader,webm,wav,sha256} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

/** Every value points at the exact words it came from. */
function evidenceIsExact(transcript,result){
  for(const field of result.fields)if(field.evidence)assert.equal(transcript.slice(field.start,field.end),field.evidence,`${field.key}: evidence`);
}

test('a Lithuanian reservation is read field by field, each value with the words it came from',()=>{
  const result=reading(CALLS.ltReservation);
  assert.equal(result.language,'lt');
  assert.equal(result.intent,'reservation');
  assert.deepEqual(Object.fromEntries(result.fields.map(field=>[field.key,field.value])),
    {intent:'reservation',name:'Jonas Petraitis',phone:'+37061234567',date:'2026-12-12',time:'19:30',partySize:'4'});
  evidenceIsExact(CALLS.ltReservation,result);
  assert.deepEqual(result.checks,[]);
  assert.match(result.summary,/Saturday 12 December 2026 · 19:30 · 4 people · Jonas Petraitis/);
});

test('orders list menu items with quantities, English bookings read "tomorrow at 7 pm", and spoken digits become a phone number',()=>{
  const order=reading(CALLS.ltOrder);
  assert.equal(order.intent,'order');
  assert.equal(value(order,'items'),'2 × Humusas; 1 × Šavarma su vištiena');
  assert.equal(value(order,'time'),'19:00','seven o\'clock at a restaurant open 11:00-22:00 is the evening');
  assert.equal(value(order,'phone'),'+37061234567','a Lithuanian 8 6… number is written +370 6…');
  evidenceIsExact(CALLS.ltOrder,order);

  const english=reading(CALLS.enBooking);
  assert.equal(english.language,'en');
  assert.deepEqual(['intent','name','partySize','date','time','phone'].map(key=>value(english,key)),['reservation','Anna','2','2026-12-11','19:00','+37069911223']);
  evidenceIsExact(CALLS.enBooking,english);

  const cancel=reading(CALLS.ltCancel);
  assert.equal(cancel.intent,'cancel');
  assert.equal(value(cancel,'phone'),'+37061234567','nine digits said as words');
  assert.equal(value(cancel,'date'),'2026-12-11');

  const price=reading(CALLS.ltPrice);
  assert.deepEqual([price.language,price.intent],['lt','question'],'a price question that names a dish is a question, not an order');
});

test('the business profile turns a closed day, a large party and a day already passed into checks for staff',()=>{
  const closed=reading(CALLS.ltClosedDay);
  assert.deepEqual([value(closed,'date'),value(closed,'time'),value(closed,'partySize')],['2026-12-14','20:00','12']);
  assert.deepEqual(closed.checks.map(check=>check.code).sort(),['outside-hours','party-too-large']);

  const past=reading(CALLS.enPastDay);
  assert.equal(value(past,'date'),'2027-12-01');
  assert.match(past.fields.find(field=>field.key==='date').note,/Next year assumed/);
  assert.deepEqual(past.checks.map(check=>check.code),['no-phone']);

  // Relative days count from the call's own time.
  assert.equal(value(reading(CALLS.enBooking,new Date('2026-12-11T08:00:00.000Z')),'date'),'2026-12-12');
});

test('a second reading by AI keeps only values quoted from the call, and the comparison shows where the two differ',()=>{
  const transcript=CALLS.ltReservation;
  const answer=JSON.stringify({intent:'reservation',fields:[
    {key:'phone',value:'861234567',quote:'8 612 34567'},
    {key:'partySize',value:5,quote:'keturiems žmonėms'},
    {key:'name',value:'Petras Jonaitis',quote:'čia Petras Jonaitis'},
    {key:'date',value:'next Saturday',quote:'šeštadienį'},
    {key:'notes',value:'window seat',quote:'prie lango'},
  ]});
  const ai=extract.parseVoiceAiReading('```json\n'+answer+'\n```',transcript);
  assert.deepEqual(ai.fields.map(field=>field.key),['phone','partySize'],'a quote not in the call, or a value in the wrong format, is dropped');
  const rows=Object.fromEntries(extract.compareVoiceReadings(reading(transcript),ai).map(row=>[row.key,row]));
  assert.equal(rows.intent.agree,true);
  assert.equal(rows.phone.agree,true,'the +370 and 8 forms of one number agree');
  assert.deepEqual([rows.partySize.rules,rows.partySize.ai,rows.partySize.agree],['4','5',false]);
  assert.deepEqual([rows.name.ai,rows.name.agree],[null,false]);
  assert.throws(()=>extract.parseVoiceAiReading('I think it is a reservation.',transcript),/did not return JSON/);
});

test('staff save a profile, type calls, review the fields and call back; the latest review of each key field counts',async()=>{
  const shim=freshEnv();
  const saved=await act({action:'profile',profile:PROFILE});
  assert.equal(saved.status,200);
  assert.equal(saved.cache,'no-store');
  const profile=saved.body.profile;
  assert.match(profile.id,/^vdp_/);
  assert.deepEqual([profile.hours.mon,profile.hours.fri,profile.vocabulary.length,profile.maxParty],[[],['11:00-23:00'],5,8]);

  const typed=await act({action:'typed',profileId:profile.id,transcript:CALLS.ltReservation});
  assert.equal(typed.status,200);
  const call=typed.body.case;
  assert.deepEqual([call.source,call.status,call.ai.state,call.audio,call.stt,call.profileName],['typed','new','not-requested',null,null,'Example restaurant']);
  assert.equal(call.transcriptSha256,sha256(CALLS.ltReservation));
  assert.deepEqual(['name','phone','partySize','time'].map(key=>value(call.reading,key)),['Jonas Petraitis','+37061234567','4','19:30']);

  let overview=(await desk()).body;
  assert.equal(overview.mode,'shadow');
  assert.deepEqual([overview.cases.length,overview.openCases,overview.transcription],[1,1,null]);
  assert.deepEqual(overview.accuracy.gate,{threshold:0.95,minCases:50,state:'collecting'});

  const first=await act({action:'review',caseId:call.id,reviews:[
    {field:'name',verdict:'correct'},{field:'phone',verdict:'correct'},{field:'partySize',verdict:'correct'},{field:'time',verdict:'wrong',corrected:'20:00'},
  ]});
  assert.equal(first.status,200);
  assert.deepEqual(first.body.case.reviews.time,{...first.body.case.reviews.time,verdict:'wrong',corrected:'20:00',extracted:'19:30',reviewedBy:OWNER});
  overview=(await desk()).body;
  assert.deepEqual([overview.accuracy.criticalReviewed,overview.accuracy.criticalCorrect,overview.accuracy.accuracy],[4,3,0.75]);

  // A later review of the same field supersedes the earlier one, and both rows are kept.
  await act({action:'review',caseId:call.id,reviews:[{field:'time',verdict:'correct'}]});
  overview=(await desk()).body;
  assert.equal(overview.accuracy.accuracy,1);
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) AS n FROM voice_desk_reviews').get().n,5);

  // An order has no date: the reviewer adds what the reading missed.
  const order=(await act({action:'typed',profileId:profile.id,transcript:CALLS.ltOrder})).body.case;
  const missed=await act({action:'review',caseId:order.id,reviews:[{field:'items',verdict:'correct'},{field:'date',verdict:'missed',corrected:'today'}]});
  assert.equal(missed.body.case.reviews.date.verdict,'missed');
  overview=(await desk()).body;
  assert.deepEqual([overview.accuracy.reviewedCases,overview.accuracy.criticalReviewed,overview.accuracy.criticalCorrect],[2,6,5]);
  assert.deepEqual(overview.accuracy.byField.date,{correct:0,wrong:0,missed:1});

  const called=await act({action:'status',caseId:call.id,status:'called-back',note:'Confirmed by phone'});
  assert.deepEqual([called.body.case.status,called.body.case.statusNote],['called-back','Confirmed by phone']);
  assert.ok(called.body.case.calledBackAt);
  assert.equal((await desk()).body.openCases,1,'only the order still waits for a call back');

  const erased=await act({action:'delete',caseId:call.id});
  assert.deepEqual(erased.body,{deleted:call.id});
  overview=(await desk()).body;
  assert.deepEqual(overview.cases.map(item=>item.id),[order.id]);
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) AS n FROM voice_desk_reviews WHERE case_id=?').get(call.id).n,0,'erasing a call erases its reviews');
  assert.deepEqual([overview.accuracy.reviewedCases,overview.accuracy.criticalReviewed,overview.accuracy.criticalCorrect],[1,2,1]);
});

test('the accuracy gate waits for 50 reviewed calls, then holds key fields to 95%; reviews in the same instant count in the order saved',async()=>{
  const shim=freshEnv();
  await desk();
  const ctx={db:shim,workspaceId:workspaceOf(shim),actor:OWNER,now:()=>CALL_TIME};
  const profile=await store.saveVoiceProfile(ctx,PROFILE);
  const cases=[];
  for(let index=0;index<50;index+=1)cases.push(await store.createVoiceCase(ctx,{profileId:profile.id,source:'typed',transcript:CALLS.ltOrder}));
  for(const [index,item] of cases.slice(0,49).entries())
    await store.reviewVoiceCase(ctx,item.id,[index<2?{field:'phone',verdict:'wrong',corrected:'+37060000000'}:{field:'phone',verdict:'correct'}]);
  let accuracy=await store.voiceAccuracy(ctx);
  assert.deepEqual([accuracy.reviewedCases,accuracy.gate.state],[49,'collecting'],'49 reviewed calls are not enough to judge');
  await store.reviewVoiceCase(ctx,cases[49].id,[{field:'phone',verdict:'correct'}]);
  accuracy=await store.voiceAccuracy(ctx);
  assert.deepEqual([accuracy.reviewedCases,accuracy.criticalCorrect,accuracy.accuracy,accuracy.gate.state],[50,48,0.96,'met']);
  // Same clock tick as the first review of this call: the later save still wins.
  await store.reviewVoiceCase(ctx,cases[2].id,[{field:'phone',verdict:'wrong',corrected:'+37060000001'}]);
  accuracy=await store.voiceAccuracy(ctx);
  assert.deepEqual([accuracy.criticalCorrect,accuracy.accuracy,accuracy.gate.state],[47,0.94,'below']);
  assert.equal((await store.voiceCase(ctx,cases[2].id)).reviews.phone.verdict,'wrong');
});

test('a recording goes once to the speech-to-text route; the case keeps the transcript and only the hash, size and type of the audio',async()=>{
  const shim=freshEnv();
  const speech=stubSpeech();
  try{
    const profile=(await act({action:'profile',profile:PROFILE})).body.profile;
    const routeId=await connectSpeech(shim,speech);
    const overview=(await desk()).body;
    assert.deepEqual([overview.transcription.routeId,overview.transcription.providerId,overview.transcription.model],[routeId,'custom','whisper-test']);

    const bytes=webm(4096);
    speech.hear(CALLS.ltReservation);
    const sent=await upload({audio:{bytes,type:'audio/webm;codecs=opus',name:'mic.webm'},profileId:profile.id,language:'lt'});
    assert.equal(sent.status,200,JSON.stringify(sent.body));
    assert.equal(sent.cache,'no-store');
    const call=sent.body.case;
    assert.deepEqual([call.source,call.transcript,call.language],['recording',CALLS.ltReservation,'lt']);
    assert.deepEqual(call.audio,{sha256:sha256(bytes),bytes:4096,type:'audio/webm'});
    assert.deepEqual(call.stt,{routeId,provider:'custom',model:'whisper-test'});
    assert.equal(value(call.reading,'name'),'Jonas Petraitis');

    // The route received one multipart request: the file, the model, the language and the words to listen for.
    assert.equal(speech.calls.length,1);
    const [request]=speech.calls;
    assert.match(request.url,/\/v1\/audio\/transcriptions$/);
    const file=request.form.get('file');
    assert.deepEqual([file.size,file.type,file.name],[4096,'audio/webm','call.webm']);
    assert.equal(request.form.get('model'),'whisper-test');
    assert.equal(request.form.get('language'),'lt');
    assert.match(request.form.get('prompt'),/^Example restaurant, Humusas, Falafelis/);
    assert.equal(request.headers.get('authorization'),null,'a route saved without a key sends none');

    // The declared type is not trusted: the bytes decide. Automatic language sends none.
    speech.hear(CALLS.enBooking);
    const second=await upload({audio:{bytes:wav(2048),type:'audio/mpeg',name:'voicemail.mp3'},profileId:profile.id,language:'',source:'upload'});
    assert.equal(second.status,200);
    assert.deepEqual([second.body.case.source,second.body.case.audio.type,second.body.case.language],['upload','audio/wav','en']);
    assert.deepEqual([speech.calls[1].form.get('file').name,speech.calls[1].form.get('language')],['call.wav',null]);

    // Nothing of the recording itself is kept, and every speech request is in the router's run log.
    const columns=shim.sqlite.prepare('PRAGMA table_info(voice_desk_cases)').all().map(column=>column.name).filter(name=>name.startsWith('audio'));
    assert.deepEqual(columns.sort(),['audio_bytes','audio_sha256','audio_type']);
    const runs=shim.sqlite.prepare('SELECT task_class,status FROM ai_task_runs ORDER BY rowid').all().map(run=>`${run.task_class}:${run.status}`);
    assert.deepEqual(runs,['transcription:success','transcription:success','transcription:success'],'the route test and both calls');
  }finally{speech.restore();}
});

test('with an extraction route connected, a typed call can be read a second time by AI and compared field by field',async()=>{
  const shim=freshEnv();
  const speech=stubSpeech();
  try{
    const profile=(await act({action:'profile',profile:PROFILE})).body.profile;
    await connectReader(shim,speech);
    speech.say(JSON.stringify({intent:'reservation',fields:[{key:'phone',value:'+37061234567',quote:'8 612 34567'},{key:'partySize',value:'5',quote:'keturiems'}]}));
    const typed=await act({action:'typed',profileId:profile.id,transcript:CALLS.ltReservation,useAi:true});
    assert.equal(typed.status,200);
    const call=typed.body.case;
    assert.equal(call.ai.state,'used');
    assert.deepEqual(call.ai.reading.fields.map(field=>field.key),['phone','partySize']);
    const rows=Object.fromEntries(call.ai.comparison.map(row=>[row.key,row]));
    assert.deepEqual([rows.phone.agree,rows.partySize.agree,rows.partySize.ai],[true,false,'5']);
    assert.equal(value(call.reading,'partySize'),'4','the built-in reading stays; staff decide');
    assert.match(call.ai.note,/custom · reader-test/);
    assert.equal(speech.calls.length,1);
    assert.match(speech.calls[0].url,/\/chat\/completions$/);
  }finally{speech.restore();}
});

test('the Studio chat opens the Calls panel when asked to try the voice side, and still plans, prices and adds as before',()=>{
  const plan=(message)=>studio.planStudioMessage(message,{selection:['voice-receptionist'],industry:null});
  for(const message of ['I want to test the voice AI','Noriu išbandyti skambučių atsiliepimą','Try the receptionist']){
    const result=plan(message);
    assert.equal(result.understood.intent,'try-calls',message);
    assert.deepEqual(result.actions,[{type:'panel',panel:'calls'}],message);
    assert.match(result.reply,/shadow mode/);
  }
  assert.equal(plan('How much is the voice receptionist?').understood.intent,'price');
  assert.equal(plan('Add voice receptionist').understood.intent,'add');
  assert.equal(plan('test').understood.intent,'help','a bare "test" is not about calls');
});

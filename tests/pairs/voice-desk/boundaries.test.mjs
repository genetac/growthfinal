import {store,router,boundary,audioRoute,CALLS,PROFILE,OWNER,VIEWER,LIMITED,STRANGER,ORIGIN,STT_BASE,freshEnv,as,addMember,workspaceOf,tableCounts,desk,act,upload,stubSpeech,connectSpeech,webm,source} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

test('viewers can read the desk but not change it, and members limited to some businesses cannot open it',async()=>{
  const shim=freshEnv();
  const profile=(await act({action:'profile',profile:PROFILE})).body.profile;
  addMember(shim,VIEWER,'viewer');
  addMember(shim,LIMITED,'member',['biz_1']);
  const before=tableCounts(shim);
  as(VIEWER);
  assert.equal((await desk()).status,200);
  for(const body of [{action:'typed',profileId:profile.id,transcript:CALLS.ltOrder},{action:'profile',profile:PROFILE}])
    assert.equal((await act(body)).status,403,body.action);
  assert.equal((await upload({audio:{bytes:webm(),type:'audio/webm'},profileId:profile.id})).status,403);
  as(LIMITED);
  const limited=await desk();
  assert.equal(limited.status,403);
  assert.match(limited.body.error,/whole workspace/);
  assert.equal((await act({action:'typed',profileId:profile.id,transcript:CALLS.ltOrder})).status,403);
  assert.deepEqual(tableCounts(shim),before,'nothing was stored');
});

test('the calls and profiles of one workspace cannot be seen or changed from another',async()=>{
  const shim=freshEnv();
  const profile=(await act({action:'profile',profile:PROFILE})).body.profile;
  const call=(await act({action:'typed',profileId:profile.id,transcript:CALLS.ltReservation})).body.case;
  as(STRANGER);
  const other=await desk();
  assert.equal(other.status,200);
  assert.deepEqual([other.body.cases,other.body.profiles],[[],[]]);
  for(const body of [
    {action:'review',caseId:call.id,reviews:[{field:'name',verdict:'correct'}]},{action:'status',caseId:call.id,status:'closed'},{action:'delete',caseId:call.id},
    {action:'typed',profileId:profile.id,transcript:CALLS.ltOrder},{action:'profile',profile:{...PROFILE,id:profile.id,name:'Taken over'}},
  ])assert.equal((await act(body)).status,404,body.action);
  as(OWNER);
  const own=(await desk()).body;
  assert.deepEqual([own.profiles[0].name,own.cases[0].status,Object.keys(own.cases[0].reviews).length],['Example restaurant','new',0]);
  assert.ok(workspaceOf(shim,STRANGER)&&workspaceOf(shim,STRANGER)!==workspaceOf(shim,OWNER));
});

test('a recording with no speech-to-text route, a failing route or no speech in it stores no call and says what to do',async()=>{
  const shim=freshEnv();
  const speech=stubSpeech();
  try{
    const profile=(await act({action:'profile',profile:PROFILE})).body.profile;
    const before=tableCounts(shim);
    const none=await upload({audio:{bytes:webm(),type:'audio/webm'},profileId:profile.id});
    assert.equal(none.status,409);
    assert.equal(none.body.code,'AI_ROUTE_REQUIRED');
    assert.match(none.body.error,/No speech-to-text route is connected.*Nothing was stored/);
    assert.deepEqual(tableCounts(shim),before);
    assert.equal(speech.calls.length,0);

    await connectSpeech(shim,speech);
    const connected=tableCounts(shim);
    speech.fail(503);
    const failed=await upload({audio:{bytes:webm(),type:'audio/webm'},profileId:profile.id});
    assert.equal(failed.status,502);
    assert.match(failed.body.error,/failed, so nothing was stored/);
    speech.hear('   ');
    const silent=await upload({audio:{bytes:webm(),type:'audio/webm'},profileId:profile.id});
    assert.equal(silent.status,422);
    assert.match(silent.body.error,/No speech was recognised/);
    const after=tableCounts(shim);
    assert.equal(after.voice_desk_cases,connected.voice_desk_cases,'no call was stored');
    assert.equal(after.ai_task_runs-connected.ai_task_runs,2,'the router still logs both attempts');
  }finally{speech.restore();}
});

test('files that are not recordings, empty or oversized files and bad form fields are refused before any provider is asked',async()=>{
  const shim=freshEnv();
  const speech=stubSpeech();
  try{
    const profile=(await act({action:'profile',profile:PROFILE})).body.profile;
    await connectSpeech(shim,speech);
    const before=tableCounts(shim);
    const png=new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,...new Uint8Array(64)]);
    const refusals=[
      [{audio:{bytes:png,type:'audio/webm',name:'call.webm'},profileId:profile.id},415,/not a supported recording/],
      [{audio:{bytes:new TextEncoder().encode('<script>alert(1)</script>'),type:'audio/mpeg'},profileId:profile.id},415,/not a supported recording/],
      [{audio:{bytes:new Uint8Array(0),type:'audio/webm'},profileId:profile.id},400,/empty/],
      [{audio:{bytes:webm(store.VOICE_AUDIO_MAX+1),type:'audio/webm'},profileId:profile.id},413,/under 7 MB/],
      [{audio:{bytes:webm(8_400_000),type:'audio/webm'},profileId:profile.id},413,/exceeds the allowed size/],
      [{profileId:profile.id,transcript:'typed instead'},400,/Attach a recording/],
      [{audio:{bytes:webm(),type:'audio/webm'},profileId:'vdp_not-a-real-profile'},404,/business profile/],
      [{audio:{bytes:webm(),type:'audio/webm'},profileId:profile.id,language:'de'},400,/Lithuanian, English or automatic/],
    ];
    for(const [fields,status,message] of refusals){
      const response=await upload(fields);
      assert.equal(response.status,status,JSON.stringify(response.body));
      assert.match(response.body.error,message);
    }
    const json=await audioRoute.POST(new Request(ORIGIN+'/api/voice-desk/audio',{method:'POST',headers:{'content-type':'application/json',origin:ORIGIN},body:'{}'}));
    assert.equal(json.status,415,'a JSON body is not a recording');
    assert.equal(speech.calls.length,0,'no provider was asked');
    assert.deepEqual(tableCounts(shim),before);
  }finally{speech.restore();}
});

test('profiles, transcripts, reviews and status changes are checked before anything is stored; reviews cannot be edited',async()=>{
  const shim=freshEnv();
  const profile=(await act({action:'profile',profile:PROFILE})).body.profile;
  const call=(await act({action:'typed',profileId:profile.id,transcript:CALLS.ltOrder})).body.case;
  const before=tableCounts(shim);
  const refusals=[
    [{action:'profile',profile:{...PROFILE,hours:{mon:'25:00-26:00'}}},/opening hours like 11:00-22:00/],
    [{action:'profile',profile:{...PROFILE,vertical:'casino'}},/kind of business/],
    [{action:'profile',profile:{...PROFILE,maxParty:900}},/0 to 500/],
    [{action:'profile',profile:{...PROFILE,timezone:'Mars/Olympus'}},/valid time zone/],
    [{action:'profile',profile:{...PROFILE,name:'   '}},/name of up to 120/],
    [{action:'profile',profile:{...PROFILE,vocabulary:Array.from({length:201},(_,index)=>'Dish '+index)}},/at most 200/],
    [{action:'typed',profileId:profile.id,transcript:'   '},/transcript is empty/],
    [{action:'typed',profileId:profile.id,transcript:'a'.repeat(6001)},/under 6000 characters/],
    [{action:'review',caseId:call.id,reviews:[]},/at least one field/],
    [{action:'review',caseId:call.id,reviews:[{field:'date',verdict:'correct'}]},/Nothing was read for Date/],
    [{action:'review',caseId:call.id,reviews:[{field:'items',verdict:'missed',corrected:'2 humus'}]},/was read\. Mark it right or wrong/],
    [{action:'review',caseId:call.id,reviews:[{field:'date',verdict:'missed'}]},/Write what the caller said/],
    [{action:'review',caseId:call.id,reviews:[{field:'items',verdict:'correct'},{field:'items',verdict:'wrong'}]},/at most once/],
    [{action:'review',caseId:call.id,reviews:[{field:'price',verdict:'correct'}]},/Unknown field/],
    [{action:'review',caseId:call.id,reviews:[{field:'items',verdict:'maybe'}]},/right, wrong or missed/],
    [{action:'status',caseId:call.id,status:'booked'},/new, called back or closed/],
    [{action:'status',caseId:call.id,status:'closed',note:'x'.repeat(501)},/under 500 characters/],
    [{action:'book-table',caseId:call.id},/Unknown voice desk action/],
  ];
  for(const [body,message] of refusals){
    const response=await act(body);
    assert.equal(response.status,400,JSON.stringify(body).slice(0,90));
    assert.match(response.body.error,message);
  }
  assert.equal((await act(null,{raw:'{not json'})).status,400);
  assert.equal((await act(null,{raw:'[1,2]'})).status,400);
  assert.deepEqual(tableCounts(shim),before,'nothing was stored');

  await act({action:'review',caseId:call.id,reviews:[{field:'items',verdict:'correct'}]});
  assert.throws(()=>shim.sqlite.prepare("UPDATE voice_desk_reviews SET verdict='wrong'").run(),/append-only/);
});

test('only the recording route takes a multipart upload, cross-site uploads are refused, and the worker gives recordings the longer deadline',()=>{
  const multipart=(path,origin=ORIGIN)=>new Request(ORIGIN+path,{method:'POST',headers:{origin,'content-type':'multipart/form-data; boundary=x'},body:'--x--'});
  assert.doesNotThrow(()=>boundary.assertWorkspaceMutation(multipart('/api/voice-desk/audio')));
  assert.throws(()=>boundary.assertWorkspaceMutation(multipart('/api/voice-desk')),error=>error.status===415);
  assert.throws(()=>boundary.assertWorkspaceMutation(multipart('/api/voice-desk/audio','https://elsewhere.example')),error=>error.status===403);
  assert.match(source('worker/index.ts'),/longUpload = projectArchive \|\| \(multipart && initialUrl\.pathname === '\/api\/voice-desk\/audio'\)/);
});

test('the AI router refuses speech on providers that cannot transcribe, keeps speech routes apart, and offers only connected ones',async()=>{
  const shim=freshEnv();
  await desk();
  const workspaceId=workspaceOf(shim);
  await assert.rejects(router.saveAIRouterRoute({workspaceId,actor:OWNER,providerId:'anthropic',model:'claude-test',taskClasses:['transcription']}),/cannot transcribe audio/);
  await assert.rejects(router.saveAIRouterRoute({workspaceId,actor:OWNER,providerId:'custom',mode:'custom',model:'whisper-test',baseUrl:STT_BASE,authType:'none',taskClasses:['transcription','extraction']}),/takes only the transcription task/);
  const text=await router.saveAIRouterRoute({workspaceId,actor:OWNER,providerId:'custom',mode:'custom',model:'chat-test',baseUrl:STT_BASE,authType:'none'});
  assert.ok(!text.routes[0].taskClasses.includes('transcription'),'a route saved without tasks gets the text tasks only');
  await router.saveAIRouterRoute({workspaceId,actor:OWNER,providerId:'custom',mode:'custom',model:'whisper-test',baseUrl:STT_BASE,authType:'none',taskClasses:['transcription']});
  assert.equal(await router.aiRouteAvailable(workspaceId,'transcription'),null,'a saved but untested route is not offered');
  assert.equal((await desk()).body.transcription,null);
});

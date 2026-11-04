// Shared request scripts for queue-backed packs: the lifecycle (behavior) and the refusals (boundaries) that every
// queue module's Node handlers and PHP twin must answer identically. A pack passes its own create data and states.
export function queueLifecycle({data,publicData,moveTo,assignedState}){
 const steps=[
  {as:'owner',query:{query:'ui'}},
  {as:'staff',body:{action:'create',title:'First item',data,priority:2,dueDate:'2026-11-01',requestKey:'create-key-0000000001'}},
  {as:'staff',body:{action:'create',title:'First item',data,priority:2,dueDate:'2026-11-01',requestKey:'create-key-0000000001'}},
  {as:'staff',body:{action:'create',title:'Second item',data}},
  {as:'staff',body:{action:'assign',id:'$1.id',assignee:'staff-2',revision:1}},
  {as:'staff',body:{action:'update',id:'$1.id',title:'First item, edited',data,revision:2}},
  {as:'staff',body:{action:'note',id:'$1.id',body:'Called back, left a message.'}},
  {as:'staff',query:{query:'list',open:'1'}},
  {as:'staff',query:{query:'item',id:'$1.id'}},
 ];
 if(assignedState)steps.push({as:'staff',body:{action:'move',id:'$1.id',state:assignedState,revision:3}});
 for(const s of moveTo??[])steps.push({as:'owner',body:{action:'move',id:'$1.id',state:s,revision:'$'+(steps.length-1)+(steps[steps.length-1].query?'.item.revision':'.revision')}});
 steps.push({as:'staff',query:{query:'list'}});
 if(publicData)steps.push({public:true,query:{query:'ui'}},{public:true,body:{action:'submit',data:publicData,requestKey:'public-key-000000000001',website:''}},{public:true,body:{action:'submit',data:publicData,requestKey:'public-key-000000000001'}});
 steps.push({as:'owner',body:{action:'erase',id:'$3.id'}},{as:'owner',body:{action:'erase',id:'$3.id'}},{as:'owner',query:{query:'item',id:'$3.id'}},{as:'staff',query:{query:'list'}});
 return steps;
}
export function queueRefusals({data,publicData,badData,closedState}){
 const steps=[
  {as:'staff',body:{action:'create',title:'Kept',data}},
  {as:'staff',body:{action:'create',title:'x',data,requestKey:'short'}},
  {as:'staff',body:{action:'create',title:'Conflict',data,requestKey:'conflict-key-00000001'}},
  {as:'staff',body:{action:'create',title:'Conflict, changed',data,requestKey:'conflict-key-00000001'}},
  ...badData.map(d=>({as:'staff',body:{action:'create',title:'Bad',data:d}})),
  {as:'staff',body:{action:'create',title:'',data}},
  {as:'staff',body:{action:'create',title:'Bad priority',data,priority:7}},
  {as:'staff',body:{action:'create',title:'Bad due',data,dueDate:'2026-02-30'}},
  {as:'staff',body:{action:'create',title:'Extra',data,colour:'red'}},
  {as:'staff',body:{action:'nonsense'}},
  {as:'staff',body:{action:'update',id:'$0.id',title:'Stale',data,revision:9}},
  {as:'staff',body:{action:'update',id:'$0.id',title:'Stale',data,revision:'1'}},
  {as:'staff',body:{action:'move',id:'$0.id',state:'nowhere',revision:1}},
  {as:'staff',body:{action:'move',id:'missing',state:'nowhere',revision:1}},
  {as:'staff',body:{action:'note',id:'$0.id',body:''}},
  {as:'staff',body:{action:'erase',id:'$0.id'}},
  {as:'staff',query:{query:'export',email:'a@example.test'}},
  {as:'staff',query:{query:'list',state:'bogus'}},
  {as:'staff',query:{query:'bogus'}},
  {as:'staff',query:{query:'item',id:'missing'}},
  {as:'anon',query:{query:'list'}},
  {as:'anon',body:{action:'create',title:'No sign-in',data}},
  {as:'disabled',query:{query:'list'}},
  {as:'disabled',body:{action:'create',title:'Disabled',data}},
  {as:'staff',crossOrigin:true,body:{action:'create',title:'Cross origin',data}},
  {as:'staff',raw:'{"action":',contentType:'application/json'},
  {as:'staff',raw:'[1,2]'},
  {as:'staff',raw:'{"action":"create"}',contentType:'text/plain'},
  {as:'staff',raw:JSON.stringify({action:'note',id:'x',body:'y'.repeat(33_000)})},
  {as:'staff',tenant:'other',query:{query:'list'}},
 ];
 if(closedState)steps.push({as:'owner',body:{action:'create',title:'To close',data}});
 if(publicData)steps.push(
  {public:true,body:{action:'submit',data:publicData,requestKey:'public-key-000000000009',website:'http://spam.test'}},
  {public:true,body:{action:'submit',data:{...publicData,internal:'x'},requestKey:'public-key-000000000010'}},
  {public:true,body:{action:'submit',data:publicData}},
  {public:true,body:{action:'create',title:'Not public',data}},
  {public:true,body:{action:'submit',data:publicData,requestKey:'public-key-000000000011',extra:1}},
  {public:true,query:{query:'list'}},
  {public:true,as:'disabled',body:{action:'submit',data:publicData,requestKey:'public-key-000000000012'}});
 return steps;
}
/** Rate-cap check: a burst of public submissions inside one minute is cut off at the pack's public limit with Retry-After. */
export function publicBurst(publicData,count){
 return Array.from({length:count},(_,i)=>({public:true,now:'2026-11-03T11:00:'+String(10+(i%40)).padStart(2,'0')+'.000Z',body:{action:'submit',data:publicData,requestKey:'burst-key-'+String(i).padStart(12,'0')}}));
}
/** Stored rows and history after a script, plus two history rewrites the append-only triggers must refuse. */
export const queueSql=["SELECT kind,state,title,data_json,assignee,due_date,priority,revision,created_by,updated_by,erased FROM work_items ORDER BY created_at,title","SELECT kind,seq,by_actor,event,detail FROM work_history ORDER BY at,seq","UPDATE work_history SET detail='x' WHERE event='created'","DELETE FROM work_history"];

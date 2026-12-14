export type DemoKind='booking'|'order'|'enquiry';
export type DemoRole='owner'|'staff'|'viewer';
export type DemoRequest={id:string;key:string;kind:DemoKind;selection:string;status:'pending'|'accepted'|'declined';revision:number;reason:string;history:string[]};
export type JourneyDemo={requests:DemoRequest[];title:string;description:string;contentRevision:number};
export function demoJourneyKinds(ids:string[]):Array<{kind:DemoKind;moduleId:string;title:string}>{
  const rows:Array<{kind:DemoKind;moduleId:string;title:string}>=[];
  if(ids.includes('table-reservations')||ids.includes('appointments'))rows.push({kind:'booking',moduleId:ids.includes('table-reservations')?'table-reservations':'appointments',title:'Booking request'});
  if(ids.includes('pickup-delivery')||ids.includes('ecommerce'))rows.push({kind:'order',moduleId:ids.includes('pickup-delivery')?'pickup-delivery':'ecommerce',title:'Order request'});
  if(ids.includes('online-intake')||ids.includes('crm'))rows.push({kind:'enquiry',moduleId:'online-intake',title:'Enquiry'});
  return rows;
}
export function createJourneyDemo(title:string,description:string):JourneyDemo{return {requests:[],title:title.slice(0,240),description:description.slice(0,500),contentRevision:0};}
export function submitDemoRequest(state:JourneyDemo,kind:DemoKind,selection:string,key:string,allowed:DemoKind[]):JourneyDemo{
  const text=selection.trim().slice(0,300);
  if(!allowed.includes(kind)||!text||!key||key.length>100)throw Error('Choose a supported example and complete its request.');
  const old=state.requests.find(row=>row.key===key);
  if(old){if(old.kind!==kind||old.selection!==text)throw Error('This example key already belongs to a different request.');return state;}
  if(state.requests.length>=12)throw Error('Reset the example before creating more requests.');
  return {...state,requests:[...state.requests,{id:`example-${state.requests.length+1}`,key,kind,selection:text,status:'pending',revision:1,reason:'',history:['Customer submitted a request. Staff review is pending.']}]};
}
export function decideDemoRequest(state:JourneyDemo,id:string,decision:'accepted'|'declined',role:DemoRole,revision:number,reason=''):JourneyDemo{
  if(role==='viewer')throw Error('The viewer can inspect requests but cannot accept or decline them.');
  if(!['accepted','declined'].includes(decision))throw Error('Choose accept or decline.');
  const row=state.requests.find(item=>item.id===id);
  if(!row||row.revision!==revision||row.status!=='pending')throw Error('The request changed or was already decided. Review its latest state.');
  if(decision==='declined'&&!reason.trim())throw Error('Provide a reason so the customer understands the decision.');
  const detail=decision==='accepted'?'Staff accepted the request after checking availability.':`Staff declined: ${reason.trim().slice(0,300)}`;
  return {...state,requests:state.requests.map(item=>item.id===id?{...item,status:decision,revision:revision+1,reason:decision==='declined'?reason.trim().slice(0,300):'',history:[...item.history,detail]}:item)};
}
export function editDemoContent(state:JourneyDemo,title:string,description:string,role:DemoRole,enabled:boolean):JourneyDemo{
  if(role!=='owner'||!enabled)throw Error('This content example requires the owner role and Visual editor in the proposed scope.');
  if(!title.trim())throw Error('The page title cannot be empty.');
  return {...state,title:title.trim().slice(0,240),description:description.trim().slice(0,500),contentRevision:state.contentRevision+1};
}

/** Local, deterministic diagnostics. These functions do not call providers or move data. */
export type MessageDraft = {channel:'sms'|'email'; recipient:string; message:string; eventId:string; permissionRecorded:boolean; suppressed:boolean; alreadyHandled:boolean};
export type LocalCheck = {id:string; ok:boolean};
export function checkMessageDraft(draft:MessageDraft):LocalCheck[] {
 const recipient = typeof draft.recipient === 'string' ? draft.recipient.trim() : '';
 const message = typeof draft.message === 'string' ? draft.message.trim() : '';
 const eventId = typeof draft.eventId === 'string' ? draft.eventId.trim() : '';
 return [
  {id:'recipient',ok:draft.channel==='sms'?/^\+[1-9]\d{7,14}$/.test(recipient):draft.channel==='email'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)&&recipient.length<=254},
  {id:'message',ok:message.length>0&&message.length<=480},
  {id:'event',ok:/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(eventId)},
  {id:'permission',ok:draft.permissionRecorded===true},
  {id:'suppression',ok:draft.suppressed===false},
  {id:'duplicate',ok:draft.alreadyHandled===false},
 ];
}
export type MigrationRowResult={row:number;issues:('record'|'id'|'name'|'email'|'duplicate')[]};
export type MigrationPreview={ok:boolean;count:number;rows:MigrationRowResult[];mapped:{external_id:string;display_name:string;email:string}[];error:'format'|'size'|'empty'|null};
/** Preview a deliberately limited mapping; no file import, extraction or network access. */
export function previewMigration(raw:string):MigrationPreview {
 const failure=(error:MigrationPreview['error']):MigrationPreview=>({ok:false,count:0,rows:[],mapped:[],error});
 if(typeof raw!=='string'||raw.length>30000)return failure('size');
 let input:unknown;try{input=JSON.parse(raw);}catch{return failure('format');}
 if(!Array.isArray(input))return failure('format');
 if(!input.length)return failure('empty');
 if(input.length>50)return failure('size');
 const ids=new Set<string>(),mapped:MigrationPreview['mapped']=[];
 const rows=input.map((entry,index):MigrationRowResult=>{
  const issues:MigrationRowResult['issues']=[];
  if(!entry||typeof entry!=='object'||Array.isArray(entry))return {row:index+1,issues:['record']};
  const row=entry as Record<string,unknown>;
  const id=typeof row.source_id==='string'?row.source_id.trim():'';
  const name=typeof row.name==='string'?row.name.trim():'';
  const email=typeof row.email==='string'?row.email.trim():'';
  if(!id||id.length>100)issues.push('id');else if(ids.has(id))issues.push('duplicate');else ids.add(id);
  if(!name||name.length>200)issues.push('name');
  if((row.email!==undefined&&typeof row.email!=='string')||(email&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)))issues.push('email');
  if(!issues.length)mapped.push({external_id:id,display_name:name,email});
  return {row:index+1,issues};
 });
 const ok=rows.every(row=>row.issues.length===0);
 return {ok,count:rows.length,rows,mapped:ok?mapped:[],error:null};
}

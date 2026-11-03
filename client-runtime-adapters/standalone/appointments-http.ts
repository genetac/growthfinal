import {AppointmentError} from './appointments-node.ts';

/** JSON only, read with an actual streaming bound even without Content-Length. */
export async function readAppointmentJson(req:Request,maxBytes=8_192):Promise<Record<string,unknown>>{
 const type=req.headers.get('content-type')||'';
 if(!/^application\/json(?:\s*;|$)/i.test(type))throw new AppointmentError('content_type','Use a JSON request.');
 const length=req.headers.get('content-length');
 if(length&&(!/^\d+$/.test(length)||Number(length)>maxBytes))throw new AppointmentError('body_too_large','The request is too large.');
 if(!req.body)throw new AppointmentError('invalid_body','The request body is missing.');
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{
  for(;;){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>maxBytes){await reader.cancel();throw new AppointmentError('body_too_large','The request is too large.');}chunks.push(item.value);}
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}
 let value:unknown;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new AppointmentError('invalid_body','The request body is invalid.');}
 if(!value||typeof value!=='object'||Array.isArray(value))throw new AppointmentError('invalid_body','The request body is invalid.');
 return value as Record<string,unknown>;
}

/** Staff browser writes must supply the exact application origin. */
export function sameAppointmentOrigin(req:Request):boolean{
 try{const origin=req.headers.get('origin');return !!origin&&origin===new URL(req.url).origin;}catch{return false;}
}

/** Reject unexpected fields so a client cannot smuggle a tenant, state or price. */
export function onlyFields(body:Record<string,unknown>,allowed:string[]){
 if(Object.keys(body).some(k=>!allowed.includes(k)))throw new AppointmentError('invalid_request','The request contains unexpected fields.');
}

const statuses:Record<string,number>={body_too_large:413,content_type:415,booking_unavailable:404,not_found:404,stale_revision:409,request_conflict:409,erased_request:409,slot_taken:409,not_confirmed:409};
export function appointmentFailure(error:unknown):Response{
 if(!(error instanceof AppointmentError))return Response.json({error:'The request could not be completed.'},{status:500,headers:{'Cache-Control':'no-store'}});
 return Response.json({error:error.message,code:error.code},{status:statuses[error.code]??400,headers:{'Cache-Control':'no-store'}});
}

import {IntakeError} from './intake-node.ts';

/** JSON only, read with an actual streaming bound even without Content-Length. */
export async function readIntakeJson(req:Request,maxBytes=16_384):Promise<unknown>{
 const type=req.headers.get('content-type')||'';
 if(!/^application\/json(?:\s*;|$)/i.test(type))throw new IntakeError('content_type','Use a JSON request.');
 const length=req.headers.get('content-length');
 if(length&&(!/^\d+$/.test(length)||Number(length)>maxBytes))throw new IntakeError('body_too_large','The request is too large.');
 if(!req.body)throw new IntakeError('invalid_body','The request body is missing.');
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{
  for(;;){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>maxBytes){await reader.cancel();throw new IntakeError('body_too_large','The request is too large.');}chunks.push(item.value);}
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new IntakeError('invalid_body','The request body is invalid.');}
}

/** Staff browser writes must supply the exact application origin. */
export function sameIntakeOrigin(req:Request):boolean{
 try{const origin=req.headers.get('origin');return !!origin&&origin===new URL(req.url).origin;}catch{return false;}
}

export function intakeFailure(error:unknown):Response{
 if(!(error instanceof IntakeError))return Response.json({error:'The request could not be completed.'},{status:500,headers:{'Cache-Control':'no-store'}});
 const status=error.code==='body_too_large'?413:error.code==='content_type'?415:error.code==='form_unavailable'||error.code==='not_found'?404:error.code==='stale_revision'||error.code==='request_conflict'||error.code==='erased_request'?409:400;
 return Response.json({error:error.message,code:error.code},{status,headers:{'Cache-Control':'no-store'}});
}

import {CatalogError} from './catalog-node.ts';
/** Bound the stream itself, even when Content-Length is absent. */
export async function readCatalogJson(req:Request,maxBytes=32_768):Promise<unknown>{
 const type=req.headers.get('content-type')||'';
 if(!/^application\/json(?:\s*;|$)/i.test(type))throw new CatalogError('content_type','Use a JSON request.');
 const length=req.headers.get('content-length');
 if(length&&(!/^\d+$/.test(length)||Number(length)>maxBytes))throw new CatalogError('body_too_large','The request is too large.');
 if(!req.body)throw new CatalogError('invalid_body','The request body is missing.');
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>maxBytes){await reader.cancel();throw new CatalogError('body_too_large','The request is too large.');}chunks.push(item.value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new CatalogError('invalid_body','The request body is invalid.');}
}
export function sameCatalogOrigin(req:Request):boolean{try{const origin=req.headers.get('origin');return !!origin&&origin===new URL(req.url).origin;}catch{return false;}}
export function catalogFailure(error:unknown):Response{
 if(!(error instanceof CatalogError))return Response.json({error:'The request could not be completed.'},{status:500,headers:{'Cache-Control':'no-store'}});
 const status=error.code==='body_too_large'?413:error.code==='content_type'?415:error.code==='not_found'?404:['stale_revision','command_conflict','sku_conflict','invalid_state','archived_product'].includes(error.code)?409:400;
 return Response.json({error:error.message,code:error.code},{status,headers:{'Cache-Control':'no-store'}});
}

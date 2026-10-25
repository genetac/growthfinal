/** Small authenticated admin commands still need a real streaming byte limit. */
export async function readDeliveryCommand(request:Request,timeoutMs=5000):Promise<Record<string,unknown>> {
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw Error('Use JSON.');
 const length=request.headers.get('content-length');if(length&&(!/^\d+$/.test(length)||Number(length)>4096))throw Error('Command too large.');
 const reader=request.body?.getReader();if(!reader)throw Error('Missing command.');
 let timer:ReturnType<typeof setTimeout>|undefined;
 const deadline=new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(Error('Command timed out.')),timeoutMs);});
 const chunks:Uint8Array[]=[];let size=0;
 try{
  for(;;){const part=await Promise.race([reader.read(),deadline]);if(part.done)break;size+=part.value.byteLength;if(size>4096)throw Error('Command too large.');chunks.push(part.value);}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(!value||Array.isArray(value)||typeof value!=='object'||Object.keys(value).some(key=>!['key','action','note','effectId'].includes(key)))throw Error('Invalid command.');
  return value;
 }catch(error){void reader.cancel().catch(()=>undefined);throw error;}
 finally{if(timer)clearTimeout(timer);reader.releaseLock();}
}

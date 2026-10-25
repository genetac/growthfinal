import {inflateRawSync} from 'node:zlib';
const encoder=new TextEncoder(),decoder=new TextDecoder();
function crc32(bytes:Uint8Array){let value=0xffffffff;for(const byte of bytes){value^=byte;for(let n=0;n<8;n++)value=(value>>>1)^((value&1)?0xedb88320:0);}return (value^0xffffffff)>>>0;}
export function readClientZip(bytes:Uint8Array){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(view.getUint32(i,true)===0x06054b50&&i+22+view.getUint16(i+20,true)===bytes.length){end=i;break;}
 if(end<0)throw Error('Invalid client template ZIP.');const count=view.getUint16(end+10,true),start=view.getUint32(end+16,true),size=view.getUint32(end+12,true);
 if(count>2500||count===65535||start+size!==end||view.getUint16(end+4,true)||view.getUint16(end+6,true))throw Error('Unsupported client template ZIP.');
 const files=new Map<string,Uint8Array>();let cursor=start,total=0;
 for(let i=0;i<count;i++){
  if(cursor+46>end||view.getUint32(cursor,true)!==0x02014b50)throw Error('Invalid ZIP index.');
  const length=view.getUint16(cursor+28,true),extra=view.getUint16(cursor+30,true),comment=view.getUint16(cursor+32,true),method=view.getUint16(cursor+10,true),compressed=view.getUint32(cursor+20,true),expanded=view.getUint32(cursor+24,true),offset=view.getUint32(cursor+42,true);
  if(cursor+46+length+extra+comment>end||offset+30>start)throw Error('Invalid ZIP offset.');
  const name=decoder.decode(bytes.subarray(cursor+46,cursor+46+length)),mode=view.getUint32(cursor+38,true)>>>16;
  if(!name||name.startsWith('/')||name.includes('\\')||name.includes('\0')||name.split('/').includes('..')||/^[a-z]:/i.test(name)||mode>>12===10||view.getUint16(cursor+8,true)&1||files.has(name))throw Error('Unsafe ZIP entry.');
  total+=expanded;if(expanded>20_000_000||total>60_000_000)throw Error('Client template exceeds limits.');
  if(view.getUint32(offset,true)!==0x04034b50)throw Error('Invalid ZIP local header.');
  const dataOffset=offset+30+view.getUint16(offset+26,true)+view.getUint16(offset+28,true);if(dataOffset+compressed>start)throw Error('Invalid ZIP body.');
  const compressedBytes=bytes.subarray(dataOffset,dataOffset+compressed),data=method===0?new Uint8Array(compressedBytes):method===8?new Uint8Array(inflateRawSync(compressedBytes,{maxOutputLength:Math.max(1,expanded)})):null;
  if(!data||data.length!==expanded||crc32(data)!==view.getUint32(cursor+16,true))throw Error('Client template integrity failed.');
  if(!name.endsWith('/'))files.set(name,data);cursor+=46+length+extra+comment;
 }
 return files;
}
export function writeClientZip(files:Map<string,Uint8Array>){
 const locals:Uint8Array[]=[],central:Uint8Array[]=[];let offset=0,centralSize=0;
 for(const [name,body] of [...files].sort(([a],[b])=>a.localeCompare(b))){const path=encoder.encode(name),crc=crc32(body),local=new Uint8Array(30+path.length),v=new DataView(local.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,crc,true);v.setUint32(18,body.length,true);v.setUint32(22,body.length,true);v.setUint16(26,path.length,true);local.set(path,30);
  const entry=new Uint8Array(46+path.length),c=new DataView(entry.buffer);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint32(16,crc,true);c.setUint32(20,body.length,true);c.setUint32(24,body.length,true);c.setUint16(28,path.length,true);c.setUint32(42,offset,true);entry.set(path,46);
  locals.push(local,body);central.push(entry);offset+=local.length+body.length;centralSize+=entry.length;
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,files.size,true);e.setUint16(10,files.size,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
 const result=new Uint8Array(offset+centralSize+22);let cursor=0;for(const part of [...locals,...central,end]){result.set(part,cursor);cursor+=part.length;}return result;
}

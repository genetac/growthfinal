/** Bounded metadata-only ZIP inspection. Never extracts, evaluates or executes files. */
export type ProjectZipAudit = {name:string;files:number;expandedBytes:number;detectedRuntime:'node'|'php'|'mixed'|'unknown';signals:string[];sensitiveFiles:number;warnings:string[]};
export const projectZipByteLimit=25*1024*1024;
type ZipEntry={path:string;flags:number;method:number;offset:number;compressed:number;expanded:number};

export function inspectProjectZip(buffer:ArrayBuffer,name:string):ProjectZipAudit {
  return inspectProjectZipIndex(buffer,name).audit;
}

export function inspectProjectZipIndex(buffer:ArrayBuffer,name:string) {
  if(buffer.byteLength>projectZipByteLimit)throw Error('Choose a ZIP smaller than 25 MB for this metadata check.');
  const view=new DataView(buffer), decoder=new TextDecoder();let end=-1;
  for(let offset=buffer.byteLength-22;offset>=Math.max(0,buffer.byteLength-65557);offset--)if(view.getUint32(offset,true)===0x06054b50&&offset+22+view.getUint16(offset+20,true)===buffer.byteLength){end=offset;break;}
  if(end<0)throw Error('A complete standard ZIP archive is required.');
  const count=view.getUint16(end+10,true),size=view.getUint32(end+12,true),start=view.getUint32(end+16,true);
  if(view.getUint16(end+4,true)||view.getUint16(end+6,true)||count!==view.getUint16(end+8,true)||count===65535||count>5000||start+size!==end)throw Error('Use a single standard ZIP with at most 5,000 entries. ZIP64 and split archives are not supported.');
  const entries:ZipEntry[]=[];
  let cursor=start,expandedBytes=0,sensitiveFiles=0,node=false,php=false;const signals=new Set<string>(),warnings=new Set<string>();
  for(let i=0;i<count;i++){
    if(cursor+46>end||view.getUint32(cursor,true)!==0x02014b50)throw Error('The ZIP file index is invalid.');
    const flags=view.getUint16(cursor+8,true),compressed=view.getUint32(cursor+20,true),expanded=view.getUint32(cursor+24,true),length=view.getUint16(cursor+28,true),extra=view.getUint16(cursor+30,true),comment=view.getUint16(cursor+32,true);
    if(cursor+46+length+extra+comment>end)throw Error('The ZIP file index is incomplete.');
    const path=decoder.decode(new Uint8Array(buffer,cursor+46,length)).replaceAll('\\','/');
    if(path.startsWith('/')||/^[a-z]:/i.test(path)||path.split('/').includes('..')||path.includes('\0'))throw Error('The ZIP contains an unsafe file path.');
    if(flags&1)throw Error('Encrypted ZIP entries are not supported.');
    const unixMode=view.getUint32(cursor+38,true)>>>16;if((unixMode&0xf000)===0xa000)throw Error('Symbolic links are not accepted.');
    expandedBytes+=expanded;if(expandedBytes>150*1024*1024||expanded>25*1024*1024||(expanded>1024*1024&&expanded/Math.max(1,compressed)>250))throw Error('The expanded ZIP is too large for this bounded check.');
    if(/(^|\/)package\.json$/.test(path)){node=true;signals.add('Node package manifest');}
    if(/\.php$/i.test(path)){php=true;signals.add('PHP source');}
    if(/(^|\/)composer\.json$/.test(path))signals.add('Composer manifest');
    if(/(^|\/)(prisma\/schema\.prisma|schema\.sql)$/.test(path))signals.add('Database schema');
    if(/(^|\/)(robots\.txt|sitemap[^/]*\.xml)$/.test(path))signals.add('SEO files');
    if(/(^|\/)(\.env(\.(?!example$)[^/]+)?|config\.php|[^/]+\.(db|sqlite|sqlite3)|[^/]*\.(pem|key))$/i.test(path))sensitiveFiles++;
    if(/(^|\/)(node_modules|\.git)\//.test(path))warnings.add('Dependencies or Git history are included. Create a clean source ZIP before a future server-side upload.');
    entries.push({path,flags,method:view.getUint16(cursor+10,true),offset:view.getUint32(cursor+42,true),compressed,expanded});
    cursor+=46+length+extra+comment;
  }
  if(cursor!==start+size)throw Error('The ZIP index length is inconsistent.');
  if(sensitiveFiles)warnings.add('Potential secrets or databases are present. Remove them before sharing or using this as a reusable template.');
  const audit:ProjectZipAudit={name,files:count,expandedBytes,detectedRuntime:node&&php?'mixed':node?'node':php?'php':'unknown',signals:[...signals],sensitiveFiles,warnings:[...warnings,'Metadata check only: source code, dependencies, backend parity and deployability have not been validated.']};
  return {audit,entries,indexStart:start};
}

/** Read one small, explicitly selected static entry. Archive contents are never written to disk. */
export async function readProjectZipMarkup(buffer:ArrayBuffer,entry:ZipEntry,indexStart:number,maxBytes:number) {
  const {offset,path,method,flags,compressed,expanded}=entry;
  if(expanded>maxBytes||compressed>maxBytes||![0,8].includes(method)||offset+30>indexStart)throw Error('Unsupported static ZIP entry.');
  const view=new DataView(buffer);
  if(view.getUint32(offset,true)!==0x04034b50||view.getUint16(offset+6,true)!==flags||view.getUint16(offset+8,true)!==method)throw Error('Invalid local ZIP header.');
  const nameSize=view.getUint16(offset+26,true),begin=offset+30+nameSize+view.getUint16(offset+28,true);
  if(begin+compressed>indexStart||new TextDecoder().decode(new Uint8Array(buffer,offset+30,nameSize)).replaceAll('\\','/')!==path)throw Error('Invalid local ZIP entry.');
  const bytes=new Uint8Array(buffer,begin,compressed);
  if(method===0){
    if(compressed!==expanded)throw Error('Invalid stored ZIP entry.');
    return new TextDecoder().decode(bytes);
  }
  const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const result=new Uint8Array(expanded);
  let length=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      if(length+value.byteLength>expanded)throw Error('ZIP entry exceeded its declared size.');
      result.set(value,length);
      length+=value.byteLength;
    }
    if(length!==expanded)throw Error('ZIP entry did not match its declared size.');
    return new TextDecoder().decode(result);
  }finally{
    void reader.cancel().catch(()=>{});
  }
}

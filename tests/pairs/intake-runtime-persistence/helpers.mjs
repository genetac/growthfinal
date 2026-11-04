import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,sep} from 'node:path';
export function environment(t){
 const dir=mkdtempSync(join(tmpdir(),'intake-runtime-')),names=['CLIENT_DATA_DIR','DATABASE_URL','ENGAGEMENT_DB'],previous=Object.fromEntries(names.map(k=>[k,process.env[k]]));
 for(const k of names)delete process.env[k];
 t.after(()=>{const cache=globalThis.__growthIntake;if(cache)for(const [file,row] of cache)if(file.startsWith(dir+sep)||file.startsWith(dir+'/')){row.db.close();cache.delete(file);}for(const k of names)if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];rmSync(dir,{recursive:true,force:true});});
 return dir;
}

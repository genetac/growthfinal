import {cmsActor,isAdmin} from '@/lib/auth';
import {catalogRuntime} from '@/lib/growth-catalog-runtime';
import {readCatalogJson,sameCatalogOrigin,catalogFailure} from '@/lib/growth-catalog-http';
import {requireClientModule} from '@/lib/growth-modules';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
export async function GET(req:Request){
 const disabled=requireClientModule('catalog');if(disabled)return disabled;
 if(!(await isAdmin()))return Response.json({error:'Owner permission required.'},{status:403,headers});
 try{
  const p=new URL(req.url).searchParams,keys=['id','history','after'];
  if([...p.keys()].some(k=>!keys.includes(k)||p.getAll(k).length>1)||keys.filter(k=>p.has(k)).length>1)return Response.json({error:'Invalid query.'},{status:400,headers});
  const store=catalogRuntime();
  if(p.has('history')){const id=p.get('history')||'',item=store.getAdmin(id);return item?Response.json({history:store.history(id)},{headers}):Response.json({error:'Product not found.'},{status:404,headers});}
  if(p.has('id')){const item=store.getAdmin(p.get('id')||'');return item?Response.json({item},{headers}):Response.json({error:'Product not found.'},{status:404,headers});}
  return Response.json(store.listAdmin(p.get('after')||''),{headers});
 }catch(e){return catalogFailure(e);}
}
export async function POST(req:Request){
 const disabled=requireClientModule('catalog');if(disabled)return disabled;
 if(!(await isAdmin()))return Response.json({error:'Owner permission required.'},{status:403,headers});
 if(!sameCatalogOrigin(req))return Response.json({error:'Invalid request origin.'},{status:403,headers});
 try{
  const b=await readCatalogJson(req) as Record<string,unknown>;
  if(!b||typeof b!=='object'||Array.isArray(b))return Response.json({error:'Invalid request.'},{status:400,headers});
  const action=b.action,allowed=action==='save'?['action','id','draft','revision','commandId']:['publish','unpublish','archive','restore'].includes(String(action))?['action','id','revision','commandId']:[];
  if(!allowed.length||Object.keys(b).some(k=>!allowed.includes(k))||typeof b.id!=='string'||typeof b.commandId!=='string'||typeof b.revision!=='number')return Response.json({error:'Invalid action or fields.'},{status:400,headers});
  const store=catalogRuntime(),by=await cmsActor(),now=new Date().toISOString();
  const result=action==='save'?store.save(b.id,b.draft,b.revision,b.commandId,by,now):store.change(b.id,action as 'publish'|'unpublish'|'archive'|'restore',b.revision,b.commandId,by,now);
  return Response.json(result,{headers});
 }catch(e){return catalogFailure(e);}
}

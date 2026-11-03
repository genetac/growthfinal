import {catalogRuntime} from '@/lib/growth-catalog-runtime';
import {catalogFailure} from '@/lib/growth-catalog-http';
import {requireClientModule} from '@/lib/growth-modules';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
export async function GET(req:Request){
 const disabled=requireClientModule('catalog');if(disabled)return disabled;
 try{
  const params=new URL(req.url).searchParams;
  if([...params.keys()].some(k=>!['id','after'].includes(k))||params.getAll('id').length>1||params.getAll('after').length>1||(params.has('id')&&params.has('after')))return Response.json({error:'Invalid query.'},{status:400,headers});
  const store=catalogRuntime();
  if(params.has('id')){const item=store.getPublic(params.get('id')||'');return item?Response.json({item},{headers}):Response.json({error:'Product not found.'},{status:404,headers});}
  return Response.json(store.listPublic(params.get('after')||''),{headers});
 }catch(e){return catalogFailure(e);}
}

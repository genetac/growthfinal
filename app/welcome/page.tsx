import {redirect} from 'next/navigation';
export const dynamic='force-dynamic';
export default async function WelcomeAlias({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const params=await searchParams,query=new URLSearchParams({view:'plan'});
  for(const [key,value] of Object.entries(params))if(key!=='view'&&typeof value==='string')query.set(key,value);
  redirect('/app?'+query);
}

import {redirect} from 'next/navigation';
export const dynamic='force-dynamic';
export default async function LegacyPanel({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){const values=await searchParams,query=new URLSearchParams({view:'settings'});for(const [key,value] of Object.entries(values)){if(key!=='view'&&typeof value==='string')query.set(key,value);}redirect('/admin?'+query);}

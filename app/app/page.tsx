import {redirect} from 'next/navigation';
import {UserWorkspace} from '../user-workspace';
import {WelcomeExperience} from '../welcome/welcome-experience';
import {publicWelcomeCatalog} from '@/lib/welcome-intake';
export const dynamic='force-dynamic';
export const metadata={title:'Growthfinal — Your connected business'};
export default async function UserPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const params=await searchParams;
  if(typeof params.view==='string'&&!['modules','plan'].includes(params.view)||params.businessId||params.requestId){
    const query=new URLSearchParams();for(const [key,value] of Object.entries(params))if(typeof value==='string')query.set(key,value);
    redirect('/admin?'+query);
  }
  const catalog=await publicWelcomeCatalog(typeof params.offer==='string'?params.offer:undefined).catch(()=>null);
  if(params.view==='plan'){
    return <UserWorkspace view="plan" clientScanToken={catalog?.live?catalog.token:undefined}>{catalog?<WelcomeExperience offers={catalog.offers} catalogHash={catalog.catalogHash} token={catalog.live?catalog.token:''} live={catalog.live}/>:<section className="ms-workspace"><h1>This offer needs refreshing.</h1><p>Its access or availability changed. Request a fresh link from your professional.</p><a href="/app">Explore the module map</a></section>}</UserWorkspace>;
  }
  return <UserWorkspace clientInvitationUnavailable={catalog===null||Boolean(params.offer&&!catalog?.live)} clientScanToken={catalog?.live?catalog.token:undefined} moduleId={typeof params.module==='string'?params.module:undefined}/>;
}

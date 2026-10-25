import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import {publicClientPlan} from '@/lib/client-plan-storage';
import {ClientPlanOrder} from './client-plan-order';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Your business growth plan',robots:{index:false,follow:false},referrer:'no-referrer'};
export default async function ClientPlanPage({params}:{params:Promise<{token:string}>}){
 const {token}=await params,result=await publicClientPlan(token);if(!result)notFound();
 return <main className="cp-public"><ClientPlanOrder token={token} model={result.model} catalogHash={result.catalogHash} snapshotId={result.snapshotId}/></main>;
}

import {env} from 'cloudflare:workers';
import {publicWelcomeCatalog} from '@/lib/welcome-intake';
import {fetchPublicWebsite} from '@/lib/public-web-fetch';
import {publicWebsiteReview,publicReviewRateSql,publicReviewRateBindings} from '@/lib/public-website-review';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 return publicWebsiteReview(request,{catalog:publicWelcomeCatalog,fetch:fetchPublicWebsite,reserve:async(workspace,portal)=>{
  const result=await env.DB.prepare(publicReviewRateSql).bind(...publicReviewRateBindings(workspace,portal)).run();
  return result.meta.changes===1;
 }});
}

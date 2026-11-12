import {authorizeWebsiteAssessment,ProjectOperationError} from '@/lib/project-operations';
import {fetchPublicWebsite} from '@/lib/public-web-fetch';
import {assertWorkspaceMutation,readBoundedText,RequestBoundaryError} from '@/lib/request-boundary';
import {observeWebsiteUrl,websitePlanUrl} from '@/lib/website-plan-observation';
import {PublicWebError} from '@/lib/public-web-error';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};

export async function POST(request:Request){
  let input:unknown;
  try{
    assertWorkspaceMutation(request);
    input=JSON.parse(await readBoundedText(request,2048,3000));
  }catch(error){
    const boundary=error instanceof RequestBoundaryError;
    return Response.json({error:boundary?error.message:'Enter a website URL to review.'},{status:boundary?error.status:400,headers});
  }
  if(!input||typeof input!=='object'||!('url' in input)||typeof input.url!=='string'||
    'projectKey' in input&&(typeof input.projectKey!=='string'||input.projectKey.length>200)){
    return Response.json({error:'Choose a valid project and website URL.'},{status:400,headers});
  }
  const key='projectKey' in input?input.projectKey as string:'';
  try{
    await authorizeWebsiteAssessment(request,key);
  }catch(error){
    const status=error instanceof ProjectOperationError?error.status:403;
    return Response.json({error:'You need permission to prepare a website plan in this workspace.'},{status,headers});
  }
  let url:URL;
  try{url=websitePlanUrl(input.url);}
  catch(error){
    return Response.json({error:(error as Error).message},{status:400,headers});
  }
  try{
    const observation=await observeWebsiteUrl(url.href,fetchPublicWebsite,request.signal,{maxPages:4});
    return Response.json(observation,{headers});
  }catch(error){
    return Response.json({code:error instanceof PublicWebError?error.code:'WEBSITE_REVIEW_FAILED',error:error instanceof Error?error.message:'The page could not be reviewed. Try its final public address or use a source ZIP.'},{status:502,headers});
  }
}

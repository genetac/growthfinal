import {ownerFromRequest,runtimeValue} from '@/lib/runtime';

// Installers can exceed the host's asset/repository limits. Distribution is
// configured separately from the application source and its compiled assets.
export async function GET(request:Request){
 try{await ownerFromRequest(request,'read');}catch{return Response.json({error:'Sign in to this workspace to open its release download.'},{status:403});}
 try{
  const url=new URL(runtimeValue('GROWTH_OS_RELEASE_DOWNLOAD_URL'));
  if(url.protocol!=='https:'||url.username||url.password)throw Error('Invalid distribution link');
  return new Response(null,{status:302,headers:{Location:url.href,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
 }catch{return Response.json({error:'The installer link is not configured. Ask the workspace owner for the latest release ZIP.'},{status:503,headers:{'Cache-Control':'no-store'}});}
}

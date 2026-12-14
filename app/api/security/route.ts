/**
 * Security posture for the deployment owner: vault key ring and rotation
 * backlog, activity-log seal verification, and whether the public bot check is
 * configured. These span the whole deployment, so only an unrestricted owner
 * may read or run them. No secret or key material is returned.
 */
import {NextResponse} from 'next/server';
import {env} from 'cloudflare:workers';
import {assertRequestPermission} from '@/lib/access';
import {readBoundedText} from '@/lib/request-boundary';
import {runtimeValue} from '@/lib/runtime';
import {ensureRuntimeSchema} from '@/db/bootstrap';
import {rotateStoredCredentials,vaultRotationStatus} from '@/lib/credential-rotation';
import {sealActivityLog,verifyActivityLog,type SealDb} from '@/lib/activity-seal';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store'};

class SecurityRouteError extends Error{constructor(message:string,readonly status:number){super(message);}}

async function assertOwner(request:Request){
  const access=await assertRequestPermission(request,'approve');
  if(access.role!=='owner'||access.businessIds!==null)throw new SecurityRouteError('Security controls require the unrestricted workspace owner.',403);
}

const db=()=>env.DB as unknown as SealDb;

async function posture(){
  await ensureRuntimeSchema();
  let vault:Awaited<ReturnType<typeof vaultRotationStatus>>|{error:string};
  try{vault=await vaultRotationStatus(env.DB as never);}catch(error){vault={error:error instanceof Error?error.message:'Vault status unavailable.'};}
  return {
    vault,
    activityLog:await verifyActivityLog(db()),
    botCheck:{configured:Boolean(runtimeValue('GROWTH_OS_TURNSTILE_SECRET_KEY')&&runtimeValue('GROWTH_OS_TURNSTILE_SITE_KEY')),provider:'cloudflare-turnstile'},
    boundary:'Local status of this deployment. It is not a penetration test, and Cloudflare zone settings (firewall, Access policies, MFA) are configured outside the application.',
  };
}

function failure(error:unknown){
  const status=error instanceof SecurityRouteError?error.status:/owner|admin|role|scope|access/i.test(error instanceof Error?error.message:'')?403:400;
  return NextResponse.json({error:error instanceof Error?error.message:'Security status unavailable.'},{status,headers});
}

export async function GET(request:Request){
  try{await assertOwner(request);return NextResponse.json(await posture(),{headers});}catch(error){return failure(error);}
}

export async function POST(request:Request){
  try{
    await assertOwner(request);
    const input=JSON.parse(await readBoundedText(request,2000)) as {command?:unknown};
    if(input.command==='rotate-vault'){await ensureRuntimeSchema();return NextResponse.json({rotation:await rotateStoredCredentials(env.DB as never),...await posture()},{headers});}
    if(input.command==='seal-activity'){await ensureRuntimeSchema();return NextResponse.json({seal:await sealActivityLog(db()),...await posture()},{headers});}
    throw new SecurityRouteError('Use command rotate-vault or seal-activity.',400);
  }catch(error){return failure(error);}
}

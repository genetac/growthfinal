// SERVER ONLY. Adapt the two private paths and identity mapping to the reviewed generated client.
// The pinned host kernel accepts ModuleApi objects. This file is an integration example, not a registered pack.
import {ModuleError} from '@/lib/growth-kernel';
import {adminHandlers} from '@/lib/growth-kernel-http';
import {can,cmsActor,isAdmin} from '@/lib/auth';
import {requireClientModule} from '@/lib/growth-modules';
import {createHostRuntime,createGrowthfinalModuleApi} from 'growthfinal-expansion-review';

const privateRuntime=createHostRuntime({
 erasureLedgerPath:process.env.GF_ERASURE_LEDGER!,databasePath:process.env.GF_DB_PATH!,keyfile:process.env.GF_KEYFILE!,
 credentialsDirectory:process.env.GF_ACTOR_CREDENTIALS!,
 tenant:process.env.GF_TENANT!,installationId:process.env.GF_INSTALLATION!
});
const moduleId='delivery-quality'; // Fix one selected, registered capability per pack.
export const store=()=>privateRuntime.runtime;
export const api=createGrowthfinalModuleApi({
 moduleId,permission:'orders',runtime:privateRuntime.runtime,
 tenant:process.env.GF_TENANT!,installationId:process.env.GF_INSTALLATION!,
 credentialForActor:privateRuntime.credentialForActor,
 ownerOnly:true, // Staff access needs a reviewed host permission and narrow per-actor operation/action grants.
 errorFactory:(code:string)=>new ModuleError(code,'The workflow request could not be completed. Review state, evidence and permissions.')
});
const handlers=adminHandlers(api,{store,requireClientModule,can:(p:string)=>can(p as Parameters<typeof can>[0]),isAdmin,cmsActor});
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const GET=handlers.GET;
export const POST=handlers.POST;
// Run the monitor worker outside request lifetimes. Do not add a timer to a serverless route.

/** Scheduled pack commands. A pack declares them in module.json ("scheduled"); the kit's generated scripts/growth-schedule.mts
 * runs them from the host's cron as the actor "scheduler", only for modules the client has enabled. Body fields come from
 * named environment variables, so no secret or address is written into the schedule itself. */
export type ScheduledJob={module:string;command:string;env:Record<string,string>;load:()=>Promise<{store:()=>unknown;api:{commands:Record<string,{owner?:boolean;run:(ctx:{store:never;actor:string;now:string;owner:boolean},body:Record<string,unknown>)=>unknown}>}}>};
export type ScheduledResult={module:string;command:string;skipped?:string;result?:unknown;error?:string};

export async function runScheduled(jobs:ScheduledJob[],deps:{enabled:(module:string)=>boolean;env:Record<string,string|undefined>;clock?:()=>string}):Promise<{ok:boolean;results:ScheduledResult[]}>{
 const results:ScheduledResult[]=[];let ok=true;
 for(const job of jobs){
  if(!deps.enabled(job.module)){results.push({module:job.module,command:job.command,skipped:'The module is not enabled for this client.'});continue;}
  try{
   const m=await job.load(),command=m.api.commands[job.command];
   if(!command)throw Error('Unknown scheduled command.');
   if(command.owner)throw Error('Owner commands are never scheduled.');
   const body=Object.fromEntries(Object.entries(job.env).filter(([,name])=>!!deps.env[name]).map(([field,name])=>[field,deps.env[name]]));
   results.push({module:job.module,command:job.command,result:await command.run({store:m.store() as never,actor:'scheduler',now:deps.clock?deps.clock():new Date().toISOString(),owner:false},body)});
  }catch(e){ok=false;results.push({module:job.module,command:job.command,error:e instanceof Error?e.message:String(e)});}
 }
 return {ok,results};
}

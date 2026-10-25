import { env } from "cloudflare:workers";
import {RUNTIME_SCHEMA_STATEMENTS} from "./runtime-schema";
import {applyRuntimeSchemaUpgrades} from "./runtime-schema-upgrades";
let bootstrap:Promise<void>|null=null;
/** Hosting applies immutable migrations before the Worker is deployed. Request
 * handling checks readiness only. Explicit legacy compatibility mode is for
 * controlled local provisioning, not normal SaaS traffic. */
export function ensureRuntimeSchema(){
 if(!bootstrap)bootstrap=(async()=>{
   const local=String((env as unknown as Record<string,unknown>).GROWTH_OS_LOCAL)==='true';
   const legacy=String((env as unknown as Record<string,unknown>).GROWTH_OS_ALLOW_LEGACY_BOOTSTRAP)==='true';
   if(local&&legacy){await env.DB.batch(RUNTIME_SCHEMA_STATEMENTS.map(sql=>env.DB.prepare(sql)));await applyRuntimeSchemaUpgrades(env.DB);}
   else await env.DB.prepare('SELECT id FROM workspaces LIMIT 0').all();
 })().catch(error=>{bootstrap=null;throw error;});
 return bootstrap;
}

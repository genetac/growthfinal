import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {SqliteIntake} from '../../../client-runtime-adapters/standalone/intake-node.ts';
import {readIntakeJson,sameIntakeOrigin,intakeFailure} from '../../../client-runtime-adapters/standalone/intake-http.ts';
import {build} from '../../helpers/standalone-crm.mjs';

export function fixture(t){
 const generated=build('node',['intake']),db=new DatabaseSync(':memory:'),store=new SqliteIntake(db,'local');store.migrate();t.after(()=>db.close());
 function route(path,{enabled=true,authorized=true,owner=true}={}){
  let source=generated.text(path).replace(/^import .*;\s*$/gm,'').replace(/^export const .*;\s*$/gm,'').replace(/export async function /g,'async function ');
  source=stripTypeScriptTypes(source);
  const methods=[...source.matchAll(/async function (GET|POST)\(/g)].map(m=>m[1]);
  return new Function('intakeRuntime','requireClientModule','readIntakeJson','sameIntakeOrigin','intakeFailure','can','cmsActor','isAdmin',source+'\nreturn {'+methods.join(',')+'};')(
   ()=>store,()=>enabled?null:Response.json({error:'disabled'},{status:404}),readIntakeJson,sameIntakeOrigin,intakeFailure,async()=>authorized,async()=>owner?'owner':'staff',async()=>owner);
 }
 return {generated,db,store,route};
}
export const form={title:'Contact us',notice:'We use this information to respond.',published:true,fields:[{key:'name',label:'Name',kind:'text',required:true},{key:'email',label:'Email',kind:'email',required:true}]};
export function request(path,body,origin='https://client.test'){
 return new Request('https://client.test'+path,{method:body?'POST':'GET',headers:body?{'content-type':'application/json',...(origin?{origin}:{})}:{},body:body?JSON.stringify(body):undefined});
}

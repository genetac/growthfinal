import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {SqliteEngagement} from '../../../engagement/adapters/sqlite/store.ts';
import {ContactStore} from '../../../engagement/adapters/sqlite/contacts.ts';
import {build} from '../../helpers/standalone-crm.mjs';

export const now='2026-11-02T12:00:00.000Z';
export async function fixture(){
 const generated=build('node',['crm']);
 const js=stripTypeScriptTypes(generated.text('src/lib/growth-crm-pipeline.ts'));
 const {CrmPipeline,PipelineError}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 const db=new DatabaseSync(':memory:'),engine=new SqliteEngagement(db,'business-a');engine.migrate();
 const contacts=new ContactStore(engine),pipeline=new CrmPipeline(engine);
 const add=(name,email)=>contacts.ensure({name,email,createdFrom:'staff',now}).contact.id;
 return {generated,CrmPipeline,PipelineError,db,engine,contacts,pipeline,add};
}
export function handlers(source,engine,CrmPipeline,PipelineError,{authorized=true,enabled=true}={}){
 const code=stripTypeScriptTypes(source.replace(/^import .*;\s*$/gm,'').replace(/^export const dynamic=.*;\s*$/m,'').replace(/export async function /g,'async function '));
 return new Function('can','cmsActor','runtime','CrmPipeline','PipelineError','requireClientModule',code+'\nreturn {GET,POST};')(
  async()=>authorized,async()=>'staff-1',async()=>({engine}),CrmPipeline,PipelineError,()=>enabled?null:Response.json({error:'disabled'},{status:404}));
}
export const request=body=>new Request('https://example.test/api/admin/crm/pipeline',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});

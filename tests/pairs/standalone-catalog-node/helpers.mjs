import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {SqliteCatalog} from '../../../client-runtime-adapters/standalone/catalog-node.ts';
import {readCatalogJson,sameCatalogOrigin,catalogFailure} from '../../../client-runtime-adapters/standalone/catalog-http.ts';
import {build} from '../../helpers/standalone-crm.mjs';
export function fixture(t){
 const generated=build('node',['catalog']),db=new DatabaseSync(':memory:'),store=new SqliteCatalog(db,'local');db.exec('PRAGMA foreign_keys=ON');store.migrate();t.after(()=>db.close());
 function route(path,{enabled=true,owner=true}={}){
  let source=generated.text(path).replace(/^import .*;\s*$/gm,'').replace(/^export const .*;\s*$/gm,'').replace(/export async function /g,'async function ');
  source=stripTypeScriptTypes(source);const methods=[...source.matchAll(/async function (GET|POST)\(/g)].map(m=>m[1]);
  return new Function('catalogRuntime','requireClientModule','readCatalogJson','sameCatalogOrigin','catalogFailure','cmsActor','isAdmin',source+'\nreturn {'+methods.join(',')+'};')(()=>store,()=>enabled?null:Response.json({error:'disabled'},{status:404}),readCatalogJson,sameCatalogOrigin,catalogFailure,async()=>owner?'owner':'staff',async()=>owner);
 }
 return {generated,db,store,route};
}
export const draft={title:'Consultation',description:'A service.',variants:[{id:'standard',sku:'CONSULT-1',label:'Standard',priceMinor:1299,currency:'EUR'}]};
export function request(path,body,origin='https://client.test'){
 return new Request('https://client.test'+path,{method:body?'POST':'GET',headers:body?{'content-type':'application/json',...(origin?{origin}:{})}:{},body:body?JSON.stringify(body):undefined});
}

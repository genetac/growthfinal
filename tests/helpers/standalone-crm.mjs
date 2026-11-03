import {readFileSync} from 'node:fs';
import {buildClientProject} from '../../lib/client-project-builder.ts';
import {readClientZip,writeClientZip} from '../../lib/client-project-zip.ts';
import {clientEngagementOverlay} from '../../lib/client-engagement-overlay.generated.ts';

const root=new URL('../../',import.meta.url),enc=new TextEncoder(),dec=new TextDecoder();
const read=p=>readFileSync(new URL(p,root),'utf8');
export function build(runtime,modules,omit=[],overrides={}){
 const files=new Map(),set=(p,s)=>files.set(p,enc.encode(s));
 const review=read('client-runtime-adapters/shared/engagement-review.html');
 if(runtime==='node'){
  set('db/seed.sql','-- empty fixture\n');set('src/lib/settings.ts','// ---------- Reader ----------');set('src/app/api/site/route.ts','settings: publicSettings(s), categories: activeCats');
  for(const path of ['engagement-runtime.ts','loyalty.ts','engagement-operations.ts'])set('src/lib/'+path,read('client-runtime-adapters/overlays/node/src/lib/'+path));
  for(const path of ['src/lib/engagement/adapters/sqlite/store.ts','src/lib/engagement/adapters/sqlite/contacts.ts','src/lib/kit-capabilities.json'])set(path,'fixture');
  set('public/engagement-review.html',review);
  for(const route of ['admin/engagement','admin/loyalty','admin/customers','cron/campaigns','cron/retention','cron/engagement-reconcile','me/newsletter','me/loyalty','me/push'])set('src/app/api/'+route+'/route.ts',read('client-runtime-adapters/overlays/node/src/app/api/'+route+'/route.ts'));
 }else{
  set('almachaab-app/data/seed.sql','-- empty fixture\n');
  set('almachaab-app/src/Api/PublicApi.php',"'version' => ALMA_VERSION; 'settings' => Settings::publicView($s), 'categories' => Menu::publicCategories($s['dietaryDisplay'])");
  set('almachaab-app/src/Router.php','<?php Http::assertSameOrigin();');set('almachaab-app/routes.php',read('client-runtime-adapters/overlays/php/almachaab-app/routes.php'));
  set('almachaab-app/src/Engagement/Runtime.php',read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Runtime.php'));
  set('almachaab-app/src/Loyalty.php',read('client-runtime-adapters/overlays/php/almachaab-app/src/Loyalty.php'));
  for(const path of ['almachaab-app/src/Engagement/Store.php','almachaab-app/src/Engagement/ContactStore.php','almachaab-app/src/Engagement/schema.sql','almachaab-app/src/Engagement/kit-capabilities.json'])set(path,'fixture');
  set('almachaab-app/src/Api/EngagementApi.php',read('client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php'));
  set('public_html/engagement-review.html',review);
 }
 for(const [path,row] of Object.entries(clientEngagementOverlay[runtime]))set(path,row.source);
 for(const [path,content] of Object.entries(overrides))set(path,content);
 for(const path of omit)files.delete(path);
 const profile={schemaVersion:1,clientId:'fixture',displayName:'Sample Studio',runtime,vertical:'general',origin:'https://example.test',designId:'calm-local',market:{city:'Kaunas',country:'LT',locale:'lt-LT',timeZone:'Europe/Vilnius',currency:'EUR'},modules};
 const result=buildClientProject(writeClientZip(files),{profile,identity:{phone:'',address:''},evidenceHash:'fixture',pageBriefs:[]});
 const output=readClientZip(result.bytes);
 return {...result,output,text:path=>dec.decode(output.get(path))};
}

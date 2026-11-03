import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {TranslationsStore} from './store.ts';

export const store=()=>moduleStore('translations',(db,tenant)=>new TranslationsStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<TranslationsStore>={
 module:'translations',permission:'content',publicLimit:300,
 queries:{status:{run:({store})=>({locales:store.status()})},texts:{run:({store},p)=>({texts:store.texts(p.get('locale')||undefined)})},alternates:{run:({store},p)=>store.alternates(String(p.get('page')||''))},sitemap:{run:({store})=>store.sitemap()}},
 commands:{
  configure:{owner:true,fields:['settings'],run:({store},b:B)=>store.configure(b.settings)},
  'set-text':{fields:['key','locale','text'],run:({store,actor,now},b:B)=>store.setText(b as never,actor,now)},
  review:{fields:['key','locale'],run:({store,actor},b:B)=>store.review(String(b.key),String(b.locale),actor)},
  'set-page':{fields:['page','locale','path','keys'],run:({store},b:B)=>store.setPage(String(b.page),String(b.locale),String(b.path),b.keys as string[])},
  remove:{owner:true,fields:['key','locale'],run:({store},b:B)=>store.removeLocaleText(String(b.key),String(b.locale))},
 },
 publicQueries:{bundle:{run:({store},p)=>store.bundle(String(p.get('locale')||''))},alternates:{run:({store},p)=>store.alternates(String(p.get('page')||''))},sitemap:{run:({store})=>store.sitemap()}},
 ui:{title:'Languages',intro:'Write the default-language text first, then translations. Only reviewed texts are published; a missing, draft or outdated translation falls back to the default language and is flagged, and a page is listed in hreflang only when all its texts are reviewed. No machine translation is used.',
  views:[{query:'status',title:'Progress',columns:[{key:'locale',label:'Locale'},{key:'isDefault',label:'Default'},{key:'keys',label:'Keys'},{key:'reviewed',label:'Reviewed'},{key:'missing',label:'Missing'},{key:'draft',label:'Draft'},{key:'stale',label:'Outdated'}]},
   {query:'texts',title:'Texts',params:[{name:'locale',label:'Locale',kind:'text'}],columns:[{key:'key',label:'Key'},{key:'locale',label:'Locale'},{key:'text',label:'Text'},{key:'state',label:'State'},{key:'reviewedBy',label:'Reviewed by'}],rowActions:[{command:'review',label:'Mark reviewed',map:{key:'key',locale:'locale'}}]},
   {query:'alternates',title:'hreflang for a page',params:[{name:'page',label:'Page ID',kind:'text',required:true}],columns:[{key:'hreflang',label:'hreflang'},{key:'href',label:'URL'}]}],
  forms:[{command:'set-text',title:'Text',fields:[{name:'key',label:'Key',kind:'text',required:true,hint:'home.hero.title'},{name:'locale',label:'Locale',kind:'text',required:true},{name:'text',label:'Text',kind:'textarea',required:true}],submit:'Save draft'},
   {command:'set-page',title:'Page path',fields:[{name:'page',label:'Page ID',kind:'text',required:true,hint:'services'},{name:'locale',label:'Locale',kind:'text',required:true},{name:'path',label:'Path',kind:'text',required:true,hint:'/en/services'},{name:'keys',label:'Text keys on the page',kind:'list',required:true}]},
   {command:'configure',owner:true,title:'Languages (owner)',fields:[{name:'settings.defaultLocale',label:'Default locale',kind:'text',required:true,hint:'lt'},{name:'settings.locales',label:'Enabled locales',kind:'list',required:true,hint:'lt, en'},{name:'settings.origin',label:'Site origin',kind:'text',required:true,hint:'https://example.lt'}]}]},
};

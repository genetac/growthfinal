import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {KeywordResearchStore} from './store.ts';

export const store=()=>moduleStore('keyword-research',(db,tenant)=>new KeywordResearchStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<KeywordResearchStore>={
 module:'keyword-research',permission:'content',
 queries:{report:{run:({store})=>({keywords:store.report()})},clusters:{run:({store})=>({clusters:store.clusters()})},history:{run:({store},p)=>({observations:store.history(String(p.get('keywordId')||''))})}},
 commands:{
  'save-keyword':{fields:['id','keyword','revision'],run:({store},b:B)=>store.saveKeyword(String(b.id),b.keyword,b.revision as number)},
  observe:{fields:['keywordId','metric','value','method','source','region','observedOn'],run:({store,actor,now},b:B)=>{const {action:_a,...rest}=b;return store.observe(rest as never,actor,now);}},
 },
 ui:{title:'Keyword research',intro:'Track search phrases by locale and intent. Every number keeps its method (measured from your own Search Console, an estimate from a tool, or a manual note) and its source; a metric without data shows as unknown, never zero.',
  views:[{query:'report',title:'Keywords',columns:[{key:'phrase',label:'Phrase'},{key:'locale',label:'Locale'},{key:'intent',label:'Intent'},{key:'cluster',label:'Cluster'},{key:'monthly-volume.value',label:'Volume'},{key:'monthly-volume.label',label:'Volume basis'},{key:'position.value',label:'Position'},{key:'position.label',label:'Position basis'},{key:'clicks.value',label:'Clicks'},{key:'targetPage',label:'Target page'}]},
   {query:'clusters',title:'Clusters',columns:[{key:'keywords',label:'Keywords'}]},
   {query:'history',title:'Observations',params:[{name:'keywordId',label:'Keyword ID',kind:'text',required:true}],columns:[{key:'observedOn',label:'Date'},{key:'metric',label:'Metric'},{key:'value',label:'Value'},{key:'method',label:'Method'},{key:'source',label:'Source'},{key:'region',label:'Region'}]}],
  forms:[{command:'save-keyword',title:'Keyword',fields:[{name:'id',label:'ID',kind:'text',required:true},{name:'keyword.phrase',label:'Phrase',kind:'text',required:true},{name:'keyword.locale',label:'Locale',kind:'text',required:true,hint:'lt-LT'},{name:'keyword.intent',label:'Intent',kind:'select',options:['informational','commercial','transactional','navigational','local'],required:true},{name:'keyword.cluster',label:'Cluster',kind:'text'},{name:'keyword.priority',label:'Priority 0–3',kind:'number'},{name:'keyword.targetPage',label:'Target page',kind:'text'},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}]},
   {command:'observe',title:'Record an observation',fields:[{name:'keywordId',label:'Keyword ID',kind:'text',required:true},{name:'metric',label:'Metric',kind:'select',options:['monthly-volume','difficulty','cpc-minor','position','impressions','clicks'],required:true},{name:'value',label:'Value',kind:'number',required:true},{name:'method',label:'Method',kind:'select',options:['measured','estimated','manual'],required:true},{name:'source',label:'Source',kind:'text',required:true,hint:'Search Console export 2026-10'},{name:'region',label:'Region',kind:'text'},{name:'observedOn',label:'Observed on',kind:'date',required:true}],submit:'Record'}]},
};

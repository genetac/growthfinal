import {normalizeSolutionSelection,solutions} from './solution-catalog.ts';
export const serviceIntentStorageKey='growth-os-service-intent-v1';
export const serviceIntentChangeEvent='growth-os-service-intent-change';
export const serviceIntentLifetimeMs=86400000;
export const serviceChapters=[
 {id:'discover',number:'01',title:'Get discovered',icon:'search',description:'Understand your market. Find the opportunities worth acting on.',groups:['visibility']},
 {id:'build',number:'02',title:'Build your presence',icon:'website',description:'A useful website, a clear customer journey and the tools to manage it.',groups:['website']},
 {id:'connect',number:'03',title:'Connect the work',icon:'integrations',description:'Bring enquiries, bookings and daily operations together.',groups:['sales','messaging','commerce','members','team','automation']},
 {id:'care',number:'04',title:'Keep improving',icon:'evidence',description:'Protect the foundations. Measure progress. Improve what matters.',groups:['care']},
] as const;
export type ServiceIntent={schemaVersion:1;createdAt:number;solutionIds:string[]};
export function createServiceIntent(ids:unknown,now=Date.now()):ServiceIntent{const {solutionIds}=normalizeSolutionSelection(ids);if(!solutionIds.length)throw Error('Select at least one service area.');return {schemaVersion:1,createdAt:now,solutionIds};}
export function readServiceIntent(raw:string|null,now=Date.now()):ServiceIntent|null{if(!raw||raw.length>8000)return null;try{const v=JSON.parse(raw) as ServiceIntent;if(v.schemaVersion!==1||!Number.isFinite(v.createdAt)||v.createdAt>now||now-v.createdAt>serviceIntentLifetimeMs)return null;return createServiceIntent(v.solutionIds,v.createdAt);}catch{return null;}}
export function mergeServiceIntent(current:unknown,intent:ServiceIntent){return normalizeSolutionSelection([...new Set([...normalizeSolutionSelection(current).solutionIds,...intent.solutionIds])]).solutionIds;}
export function serviceImplementationLabel(id:string){const s=solutions.find(x=>x.id===id);return id==='voice-receptionist'?'Future adapter':s?.delivery==='engine'?'Engine foundation':s?.delivery==='client-kit'?'Website foundation':s?.delivery==='managed-service'?'Managed service':'Integration project';}
export const voiceSetupChecklist=[
 {title:'Your agent and transport',detail:'Provide your runtime, inbound number/media transport, languages and a supervised test environment.'},
 {title:'One business, approved knowledge',detail:'Bind approved business facts and an explicit staff fallback. Define what the agent may answer and what it must defer.'},
 {title:'Authenticated tools',detail:'Use scoped credentials and verified callbacks. Separate availability reads from confirmed booking writes, with fresh authorization and uncertain-effect reconciliation.'},
 {title:'Disclosure and privacy',detail:'Identify AI at first interaction. Review recording, transcripts, consent where applicable, access, retention and deletion for the deployment.'},
 {title:'Real-world acceptance',detail:'Test Lithuanian language/noise, interruptions, booking races, failed transfers and outages before live calls.'},
];

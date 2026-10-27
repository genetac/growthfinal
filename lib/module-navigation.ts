import {solutions} from './solution-catalog.ts';
export const moduleViews=[['guide','Selection guide'],['preview','Preview module'],['connections','What connects'],['coverage','Kit coverage'],['acceptance','How we verify']] as const;
export type ModuleView=typeof moduleViews[number][0];
export function readModuleLocation(href:string):{id:string;view:ModuleView}|null{try{const p=new URLSearchParams(new URL(href).hash.slice(1)),id=p.get('module'),view=p.get('view');return solutions.some(s=>s.id===id)?{id:id!,view:moduleViews.some(([v])=>v===view)?view as ModuleView:'guide'}:null;}catch{return null;}}
export function moduleLocationHref(href:string,id:string,view:ModuleView='guide'){if(!solutions.some(s=>s.id===id)||!moduleViews.some(([v])=>v===view))throw Error('Choose a known module and explanation.');const url=new URL(href);url.hash=new URLSearchParams({module:id,view}).toString();return url.pathname+url.search+url.hash;}
export function focusModuleStart(heading:HTMLElement|null){if(!heading)return;heading.focus({preventScroll:true});heading.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}

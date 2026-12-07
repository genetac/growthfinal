// Types for the Code Atlas (lib/module-atlas.generated.ts, written by scripts/build-module-atlas.mjs --write).
// The atlas is read from source: every fact names the file and line it came from. It is static inspection plus a PHP
// handler probe and generated test builds; it does not run a client site, a provider or a deployment.
import {moduleAtlas} from './module-atlas.generated.ts';

export type AtlasLevel='fail'|'warn'|'decision'|'info';
export type AtlasStatus='pass'|'warn'|'needs-decision'|'fail';
export type AtlasFinding={level:AtlasLevel;subject:string;message:string;at?:string};
export type AtlasCheck={id:string;title:string;layers:string[];checked:number;status:AtlasStatus;findings:AtlasFinding[]};
export type AtlasSetting={name:string;connection:string|null;node:string[];php:string[]};
export type AtlasRead={provider:string;view:string;node:string|null;php:string|null;declaredOptional:boolean;explainedBy:string|null};
export type AtlasPack={
  id:string;title:string;areas:string[];permission:string;public:boolean;
  connections:string[];settings:AtlasSetting[];
  publishes:{view:string;node:string|null;php:string|null}[];reads:AtlasRead[];readBy:string[];
  actions:{queries:number;commands:number;publicQueries:number;publicCommands:number};phpHandlersMatch:boolean;
  scheduled:{command:string;every:string;env:string[]}[];webhook:{post:boolean;get:boolean};events:string[];
  background:string[];
};
export type AtlasConnection={id:string;title:string;clientLabel:string;inbound:boolean;optional:boolean;
  settings:{node:string[];php:string[]};usedBy:{packs:string[];kit:string[];kernel:boolean}};
export type AtlasBuild={id:string;runtime:'node'|'php';vertical:'restaurant'|'general';areas:string[];modules:number;packs:number;
  files:number;scheduled:string[];connections:string[];problems:string[]};
export type AtlasDecision={id:string;subject:string;question:string;options:string[]};
export type ModuleAtlas={
  schemaVersion:1;basis:string;
  summary:{areas:number;backboneModules:number;packs:number;relations:number;nativeReads:number;connections:number;settings:number;
    checks:Record<AtlasStatus,number>;builds:number;decisions:number};
  kernel:{settings:AtlasSetting[];events:{type:string;node:string|null;php:string|null;contract:boolean}[]};
  connections:AtlasConnection[];packs:AtlasPack[];checks:AtlasCheck[];builds:AtlasBuild[];decisions:AtlasDecision[];
};

export const atlas=moduleAtlas as ModuleAtlas;
export function atlasPack(id:string){return atlas.packs.find(row=>row.id===id);}
export function atlasConnection(id:string){return atlas.connections.find(row=>row.id===id);}
/** Findings that mention one pack, worst first. */
export function atlasFindingsFor(id:string){
  const rank:Record<AtlasLevel,number>={fail:0,decision:1,warn:2,info:3};
  return atlas.checks.flatMap(check=>check.findings.filter(f=>f.subject===id||f.subject.startsWith(id+' ')).map(f=>({...f,check:check.id,title:check.title}))).sort((a,b)=>rank[a.level]-rank[b.level]);
}

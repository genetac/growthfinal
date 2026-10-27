/** Broader kit connectors: the current rc.15 Node (adapter 4) and PHP (adapter 3) kits partitioned into
 * separately inspectable connectors, using the existing backbone module IDs plus
 * four structural extras (core, site, admin-shell, outbox).
 *
 * The generated manifest (`kit-connectors.generated.json`) is measured from the
 * kits' real import / class-reference graph by `scripts/generate-kit-connectors.mjs`.
 * It describes source coupling only. It does not install, remove, configure or
 * certify any module, and selecting a connector does not change a kit archive. */
import {backboneModuleIds,backboneModules,type BackboneModuleId} from './client-backbone.ts';

export type KitConnectorId=BackboneModuleId|'core'|'site'|'admin-shell'|'outbox';
export type KitEdgeKind='code'|'component';
export type KitRuntime='node'|'php';
export type KitConnectorDefinition={id:KitConnectorId;title:string;layer:number;host?:boolean;structural?:boolean;catalog:string[];node:RegExp[];php:RegExp[];note?:string};

/** Layer order: a connector may depend on lower layers. Hosts compose features. */
export const kitConnectorLayers=['Core runtime','Business & access','Platform services','Foundations','Business features','Hosts'] as const;

export const kitConnectorDefinitions:KitConnectorDefinition[]=[
 {id:'core',title:'Shared runtime core',layer:0,structural:true,catalog:[],node:[/^src\/lib\/(db|settings|vault|sanitize|rate-limit|utils|base-url|schema|slug|turnstile)\.ts$/,/^src\/components\/ui\//,/^src\/components\/admin\/ui\.tsx$/,/^src\/components\/site\/icons\.tsx$/,/^src\/app\/privatumas\.css$/,/^src\/hooks\//,/^src\/app\/(layout\.tsx|globals\.css|not-found\.tsx)$/,/^src\/proxy\.ts$/,/^src\/app\/api\/route\.ts$/,/^src\/app\/api\/health\//,/^src\/types\//],php:[/^(Db|Config|Http|HttpError|Json|V|Vault|RateLimit|Router|Settings|Password|Health)$/,/^PublicApi::(hello|health)$/],note:'Database, settings, encryption vault, validation, HTTP and shared UI primitives.'},
 {id:'business',title:'Business configuration',layer:1,catalog:['local-seo'],node:[/^src\/lib\/(business-content|hours|announcement|visitor|header-buttons)\.ts$/,/^src\/components\/admin\/BusinessTab\.tsx$/,/^src\/components\/site\/(helpers|site-links)\.ts$/],php:[/^Content$/],note:'Site identity, opening hours, visitor information and announcements.'},
 {id:'admin',title:'Admin and staff access',layer:1,catalog:['access-security','human-handoff','training'],node:[/^src\/lib\/(auth|staff|staff-access)\.ts$/,/^src\/components\/admin\/(StaffTab|StaffHelpTabs|AdminLogin)\.tsx$/,/^src\/app\/api\/admin\/(staff|login|logout|session|help)\//],php:[/^(Auth|Staff)$/,/^AdminApi::(session|sessionPost|login|logout|staff\w*|help\w*)$/]},
 {id:'content',title:'Content and publishing',layer:2,catalog:['content-program','website'],node:[/^src\/lib\/(cms|cms-schema|content-management|document-blocks|article-body)\.tsx?$/,/^src\/components\/cms\//,/^src\/components\/admin\/(ArticlesTab|ContentTab|ContentAreaTab|ManagedContentEditor|DocumentEditor|RichDocument|RichTextEditor|blocks-to-html|use-cms-document|PublishStatus)\.tsx?$/,/^src\/app\/(straipsniai|\[slug\])\//,/^src\/app\/(straipsniai|cms-public)\.css$/,/^src\/app\/api\/admin\/(cms|content|articles|bootstrap)\//],php:[/^(Cms|Publish)$/,/^CmsApi::(get|create|put|content\w*|article\w*)$/,/^PublicApi::(page|article)$/,/^AdminApi::(publish\w*|snapshot|bootstrap)$/]},
 {id:'media',title:'Media library',layer:2,catalog:[],node:[/^src\/lib\/uploads\.ts$/,/^src\/components\/admin\/(MediaTab|FocusPicker)\.tsx$/,/^src\/app\/api\/(files|admin\/media|admin\/upload)\//],php:[/^Images$/,/^CmsApi::(media\w*|upload)$/,/^PublicApi::file$/]},
 {id:'seo',title:'SEO and page metadata',layer:2,catalog:['local-seo'],node:[/^src\/components\/seo\//,/^src\/app\/(sitemap|robots)\.ts$/],php:[]},
 {id:'locations',title:'Branches and pricing',layer:2,catalog:[],node:[/^src\/lib\/locations\.ts$/,/^src\/app\/api\/admin\/locations\//],php:[/^OrdersApi::locations\w*$/]},
 {id:'email',title:'Transactional email',layer:2,catalog:['transactional-email'],node:[/^src\/lib\/(mail|email-templates)\.ts$/,/^src\/app\/api\/admin\/email-/],php:[/^(Mail|Smtp)$/,/^AdminApi::email\w*$/]},
 {id:'push',title:'Browser push',layer:2,catalog:[],node:[/^src\/lib\/push\.ts$/,/^src\/components\/admin\/push-client\.ts$/,/^src\/app\/api\/(admin\/push|me\/push)\//],php:[/^Push$/,/^OrdersApi::push\w*$/,/^CustomerApi::push\w*$/]},
 {id:'ratings',title:'Automatic Google rating refresh',layer:2,catalog:['reputation'],node:[],php:[],note:'No files of its own: the rating modes live inside the core settings module.'},
 {id:'visual-editor',title:'Visual website editor',layer:3,catalog:['visual-editor'],node:[/^src\/components\/admin\/(VisualSiteEditor|DesignPanel|ThemeTab|HeaderPanel|StyleBar|SelectionOverlay|PreviewSelectionBridge|InspectorResize|DeviceBar|device-store|DraftToolbar|use-style-editing|ClientPreview|PortalFrame)\.tsx?$/,/^src\/components\/builder\//,/^src\/lib\/(element-path|builder-data|style-overrides|section-styles|theme-css|contrast)\.ts$/,/^src\/app\/admin\/preview\//],php:[/^AdminApi::preview$/]},
 {id:'menu',title:'Menu and availability',layer:3,catalog:['restaurant-menu','product-catalog'],node:[/^src\/components\/site\/MenuBrowser\.tsx$/,/^src\/components\/admin\/(MenuTab|DietaryRow)\.tsx$/,/^src\/lib\/public-menu\.ts$/,/^src\/app\/api\/admin\/menu\//],php:[/^Menu$/,/^CmsApi::menu\w*$/]},
 {id:'accounts',title:'Customer accounts',layer:3,catalog:['customer-portal'],node:[/^src\/lib\/userauth\.ts$/,/^src\/components\/site\/AccountClient\.tsx$/,/^src\/app\/mano\//,/^src\/app\/api\/auth\/(login|logout|register|me)\//,/^src\/app\/api\/me\/orders\//],php:[/^UserAuth$/,/^CustomerApi::(login|register|logout|orders)$/,/^PublicApi::me$/]},
 {id:'social-login',title:'Social sign-in',layer:3,catalog:[],node:[/^src\/lib\/(social-auth|nextauth-options)\.ts$/,/^src\/app\/api\/auth\/(social|social-config|telegram|\[\.\.\.nextauth\])\//],php:[/^PublicApi::socialConfig$/]},
 {id:'site-ai',title:'AI editing assistant',layer:3,catalog:['web-chat'],node:[/^src\/lib\/(ai-edit|ai-server)\.ts$/,/^src\/components\/admin\/AiAssist\.tsx$/,/^src\/app\/api\/admin\/ai\//],php:[/^AiApi::/]},
 {id:'pickup',title:'Pickup orders and kitchen',layer:4,catalog:['pickup-delivery','table-reservations'],node:[/^src\/components\/site\/(Checkout|OrderTracker|TrackClient)\.tsx$/,/^src\/components\/admin\/(OrdersTab|KitchenApp)\.tsx$/,/^src\/components\/admin\/kitchen\.css$/,/^src\/lib\/(orders|fulfill|order-access|track-auth|checkout|order-transaction)\.ts$/,/^src\/app\/(virtuve|sekti)\//,/^src\/app\/track\.css$/,/^src\/app\/api\/orders\/route\.ts$/,/^src\/app\/api\/track\/\[number\]\/route\.ts$/,/^src\/app\/api\/admin\/(orders|kitchen|overview)\//],php:[/^Orders$/,/^OrdersApi::(list|patch|delete|overview|kitchen\w*)$/,/^PublicApi::(createOrder|track)$/]},
 {id:'reservations',title:'Restaurant reservations',layer:4,catalog:['table-reservations'],node:[],php:[],note:'No files of its own: reservation requests are a mode of the pickup checkout and share its order lifecycle.'},
 {id:'live-updates',title:'Live order updates',layer:4,catalog:[],node:[/^src\/lib\/events\.ts$/,/^src\/app\/api\/(orders\/stream|track\/\[number\]\/stream)\//],php:[/^PublicApi::noStream$/]},
 {id:'recommendations',title:'Menu recommendations',layer:4,catalog:[],node:[/^src\/lib\/recommendations\.ts$/,/^src\/app\/api\/recommendations\//],php:[/^PublicApi::recommendations$/]},
 {id:'payments',title:'Online payments',layer:4,catalog:['payments'],node:[/^src\/lib\/payments\.ts$/,/^src\/components\/site\/(PayMarks|PayLaterBox)\.tsx$/,/^src\/app\/api\/(checkout|payments|webhooks)\//],php:[/^PublicApi::paymentsConfig$/]},
 {id:'loyalty',title:'Loyalty and rewards',layer:4,catalog:['loyalty'],note:'Node adapter 4: earns from purchases, bookings, visits, jobs, memberships and referrals, with business-type presets.',node:[/^src\/lib\/(loyalty|engagement)\.ts$/,/^src\/app\/api\/(admin\/loyalty|me\/loyalty|me\/redeem)\//],php:[/^Loyalty$/,/^LoyaltyApi::(get|put|post|reward)$/,/^CustomerApi::(loyalty|redeem)$/]},
 {id:'crm',title:'Customers, segments & win-back',layer:4,catalog:['crm','customer-retention'],note:'Node adapter 4: profiles from orders and recorded activities for any business type; segments and win-back follow the business type.',node:[/^src\/lib\/(crm|customers|customer-activity)\.ts$/,/^src\/components\/admin\/(CustomersTab\.tsx|engagement\.css)$/,/^src\/app\/api\/(admin\/crm|cron|admin\/customers)\//],php:[/^Customers$/,/^CustomersApi::/,/^LoyaltyApi::(winback\w*|cron)$/]},
 {id:'outbox',title:'Growth OS delivery outbox',layer:4,structural:true,catalog:['transactional-email'],node:[/^src\/lib\/(client-outbox|delivery-command|delivery-state|growth-outcomes)\.ts$/,/^src\/app\/api\/admin\/outbox\//],php:[/^(Outbox|GrowthOutcomes)$/,/^OutboxApi::/],note:'Growth OS adapter overlay: durable notification and signed-outcome jobs.'},
 {id:'site',title:'Public site shell & sections',layer:5,host:true,structural:true,catalog:['website','accessibility','multilingual','consent'],node:[/^src\/components\/site\//,/^src\/app\/(page\.tsx|apie-mus\/|privatumas)/,/^src\/app\/(site|site-addendum|site-mobile|site-scoped)\.css$/,/^src\/app\/api\/site\//],php:[/^PublicApi::site$/],note:'Composes the public pages. Today it imports menu, checkout and consent statically.'},
 {id:'admin-shell',title:'Admin shell',layer:5,host:true,structural:true,catalog:[],node:[/^src\/components\/admin\//,/^src\/app\/admin\//,/^src\/app\/api\/admin\/settings\//],php:[/^AdminApi::settings\w*$/],note:'Hosts every connector’s admin tab. Today the tab list is imported statically.'},
];
const byId=new Map(kitConnectorDefinitions.map(row=>[row.id,row]));
export function kitConnector(id:string){return byId.get(id as KitConnectorId);}
/** First matching definition wins; host patterns are broad and therefore last. */
export function assignNodeFile(path:string):KitConnectorId|null{for(const row of kitConnectorDefinitions)if(row.node.some(rx=>rx.test(path)))return row.id;return null;}
export function assignPhp(nameOrHandler:string):KitConnectorId|null{for(const row of kitConnectorDefinitions)if(row.php.some(rx=>rx.test(nameOrHandler)))return row.id;return null;}
export function declaredDependencies(id:KitConnectorId):KitConnectorId[]{return (backboneModules.find(row=>row.id===id)?.dependencies||[]) as KitConnectorId[];}
export const isBackboneConnector=(id:string)=>(backboneModuleIds as readonly string[]).includes(id);

/** PHP API classes hold handlers for several connectors, so they are hashed per
 * static method. Whitespace at the edges is trimmed and CRLF normalized. */
export function splitPhpMethods(source:string):Record<string,string>{
 const text=source.replace(/\r\n/g,'\n'),out:Record<string,string>={};
 const parts=text.split(/(?=\n[ \t]*(?:public|private|protected)[ \t]+static[ \t]+function[ \t])/);
 for(const part of parts.slice(1)){const match=/static\s+function\s+(\w+)\s*\(/.exec(part);if(match&&!(match[1] in out))out[match[1]]=part.trim();}
 return out;
}
export async function sha256Hex(data:Uint8Array|string){const bytes=typeof data==='string'?new TextEncoder().encode(data):data;const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes as BufferSource);return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');}

export type KitManifestFile={path:string;sha256:string;upstreamSha256:string|null;override:boolean;clientSpecific:boolean};
export type KitManifestConnector={id:KitConnectorId;title:string;layer:number;host:boolean;structural:boolean;catalog:string[];note:string;declared:KitConnectorId[];
 node:{files:KitManifestFile[];routes:string[];models:string[];packages:string[]};
 php:{classFiles:KitManifestFile[];routes:string[];handlers:Record<string,string>};
 dependsOn:{id:KitConnectorId;kind:KitEdgeKind;runtimes:KitRuntime[];evidence:string[]}[]};
export type KitConnectorManifest={schemaVersion:1;generatedFrom:{release:string;node:{kit:string;sha256:string;upstream:string|null};php:{kit:string;sha256:string;upstream:string|null}};
 boundary:string;excluded:string[];connectors:KitManifestConnector[];phpApiMethods:Record<string,Record<string,string>>;phpApiUpstreamMethods:Record<string,Record<string,string>>;unassigned:{node:string[];php:string[]}};

/** Connectors shipped when `selected` is chosen today, following static code
 * dependencies (and component embeds unless `codeOnly`). Core always ships. */
export function kitClosure(manifest:KitConnectorManifest,selected:Iterable<string>,{codeOnly=false}:{codeOnly?:boolean}={}){
 const index=new Map(manifest.connectors.map(row=>[row.id as string,row])),out=new Set<string>(),stack=['core',...selected].filter(id=>index.has(id));
 while(stack.length){const id=stack.pop()!;if(out.has(id))continue;out.add(id);for(const edge of index.get(id)!.dependsOn)if(!codeOnly||edge.kind==='code')stack.push(edge.id);}
 return manifest.connectors.filter(row=>out.has(row.id)).map(row=>row.id);
}
export type KitBacklogItem={from:KitConnectorId;to:KitConnectorId;kind:KitEdgeKind;reason:'wrong-way'|'host-static-import'|'undeclared';evidence:string[];fix:string};
const fixFor=(from:KitManifestConnector,to:KitManifestConnector,reason:KitBacklogItem['reason'])=>reason==='host-static-import'?`Register ${to.title} through a ${from.id==='site'?'site section slot':'admin tab registry'} so it ships only when selected.`:from.id==='core'?`Move ${to.title} defaults into a settings registry that ${to.id} contributes; core must not import features.`:reason==='wrong-way'?`Replace the direct call with an event or an optional extension point owned by ${to.title}.`:`Declare ${to.id} as a dependency of ${from.id} in client-backbone, or remove the import.`;
/** Ordered decoupling work: wrong-way dependencies, host static imports and
 * measured dependencies that the backbone catalogue does not declare. */
export function kitBacklog(manifest:KitConnectorManifest):KitBacklogItem[]{
 const index=new Map(manifest.connectors.map(row=>[row.id,row])),items:KitBacklogItem[]=[];
 for(const from of manifest.connectors)for(const edge of from.dependsOn){const to=index.get(edge.id);if(!to)continue;
  const reason:KitBacklogItem['reason']|null=from.host&&to.layer<from.layer?'host-static-import':to.layer>from.layer||(to.layer===from.layer&&from.layer<=1&&to.id!==from.id&&from.id==='core')?'wrong-way':isBackboneConnector(from.id)&&isBackboneConnector(to.id)&&!transitivelyDeclared(from.id,to.id)?'undeclared':null;
  if(reason)items.push({from:from.id,to:to.id,kind:edge.kind,reason,evidence:edge.evidence.slice(0,6),fix:fixFor(from,to,reason)});}
 const rank={'wrong-way':0,'undeclared':1,'host-static-import':2};
 return items.sort((a,b)=>rank[a.reason]-rank[b.reason]||index.get(a.from)!.layer-index.get(b.from)!.layer||a.from.localeCompare(b.from)||a.to.localeCompare(b.to));
}
function transitivelyDeclared(from:KitConnectorId,to:KitConnectorId){const seen=new Set<string>(),stack=[...declaredDependencies(from)];while(stack.length){const id=stack.pop()!;if(id===to)return true;if(seen.has(id))continue;seen.add(id);stack.push(...declaredDependencies(id));}return false;}

export type KitTreeFile={path:string;sha256:string;normalizedSha256?:string;phpMethods?:Record<string,string>};
export type KitChange={connector:KitConnectorId|'unassigned';path:string;state:'changed'|'added'|'removed'|'line-endings-only';override:boolean;detail?:string};
export type KitComparison={runtime:KitRuntime;scanned:number;unchanged:number;changes:KitChange[];touched:KitConnectorId[];overrideConflicts:number;rootFound:boolean};
const SKIPPED=/(^|\/)(node_modules|\.next|\.git|db|data|uploads|seed-uploads)(\/|$)|\.(db|sqlite|log)$/i;
export const kitCompareSkips=SKIPPED;
/** The kit root is the folder holding `src/app/layout.tsx` (Node) or
 * `almachaab-app/routes.php` (PHP); files outside it are ignored. */
export function kitRootPrefix(paths:string[],runtime:KitRuntime){const probe=runtime==='php'?'almachaab-app/routes.php':'src/app/layout.tsx';const hits=paths.map(p=>p.replace(/\\/g,'/').replace(/^\.?\//,'')).filter(p=>p===probe||p.endsWith('/'+probe)).map(p=>p.slice(0,p.length-probe.length)).sort((a,b)=>a.length-b.length);return hits.length?hits[0]:null;}
export function normalizeKitPath(path:string,runtime:KitRuntime,prefix=''){const clean=path.replace(/\\/g,'/').replace(/^\.?\//,'');if(!clean.startsWith(prefix))return null;const rel=clean.slice(prefix.length);return (runtime==='php'?/^almachaab-app\/src\//:/^src\//).test(rel)?rel:null;}
export function detectKitRuntime(paths:string[]):KitRuntime|null{const node=kitRootPrefix(paths,'node'),php=kitRootPrefix(paths,'php');if(node!==null&&(php===null||node.length<=php.length))return 'node';return php!==null?'php':null;}
/** Compare a folder from the original project with the kit copy. A file equal
 * to its upstream hash is unchanged even when the kit copy carries an adapter
 * override; a changed override is flagged for a manual merge. */
export function compareKitTree(manifest:KitConnectorManifest,runtime:KitRuntime,files:KitTreeFile[]):KitComparison{
 const upstreamKnown=!!manifest.generatedFrom[runtime].upstream;
 const known=new Map<string,{connector:KitConnectorId;file:KitManifestFile}>(),handlers=new Map<string,{connector:KitConnectorId;sha:string}>();
 for(const c of manifest.connectors){for(const file of runtime==='node'?c.node.files:c.php.classFiles)known.set(file.path,{connector:c.id,file});if(runtime==='php')for(const [h,sha] of Object.entries(c.php.handlers))handlers.set(h,{connector:c.id,sha});}
 const changes:KitChange[]=[],seen=new Set<string>();let unchanged=0,scanned=0;const prefix=kitRootPrefix(files.map(f=>f.path),runtime);
 if(prefix===null)return {runtime,scanned:0,unchanged:0,changes:[],touched:[],overrideConflicts:0,rootFound:false};
 for(const input of files){const path=normalizeKitPath(input.path,runtime,prefix);if(!path||SKIPPED.test(path))continue;if(runtime==='php'&&!path.endsWith('.php'))continue;scanned++;seen.add(path);
  const api=runtime==='php'?/^almachaab-app\/src\/Api\/(\w+)\.php$/.exec(path):null;
  if(api&&input.phpMethods&&manifest.phpApiMethods[path]){const cls=api[1],base=manifest.phpApiMethods[path],up=manifest.phpApiUpstreamMethods?.[path]||{};let same=true;
   const users=new Set([...handlers].filter(([h])=>h.startsWith(cls+'::')).map(([,v])=>v.connector));
   for(const [method,sha] of Object.entries(input.phpMethods)){const owner=handlers.get(`${cls}::${method}`);
    if(up[method]===sha)continue;
    if(!(method in base)){same=false;changes.push({connector:owner?.connector||'unassigned',path:`${path} :: ${method}()`,state:'added',override:false,detail:'New method: route it to a connector.'});continue;}
    if(base[method]!==sha){same=false;if(owner)changes.push({connector:owner.connector,path:`${path} :: ${method}()`,state:'changed',override:false});else for(const id of users)changes.push({connector:id,path:`${path} :: ${method}()`,state:'changed',override:false,detail:'Shared helper used by this connector.'});}}
   for(const method of new Set([...Object.keys(base),...Object.keys(up)]))if(!(method in input.phpMethods)&&(method in up||!Object.keys(up).length)){same=false;changes.push({connector:handlers.get(`${cls}::${method}`)?.connector||'unassigned',path:`${path} :: ${method}()`,state:'removed',override:false});}
   if(same)unchanged++;continue;}
  const entry=known.get(path);
  if(!entry){changes.push({connector:'unassigned',path,state:'added',override:false,detail:'Not in any connector yet.'});continue;}
  const {file}=entry;
  if(input.sha256===file.sha256||(file.upstreamSha256&&input.sha256===file.upstreamSha256)){unchanged++;continue;}
  if(input.normalizedSha256&&(input.normalizedSha256===file.sha256||input.normalizedSha256===file.upstreamSha256)){changes.push({connector:entry.connector,path,state:'line-endings-only',override:file.override});continue;}
  changes.push({connector:entry.connector,path,state:'changed',override:file.override,detail:file.override?'The kit copy overrides this file: merge the change by hand.':undefined});}
 // Files with no upstream version were added by the Growth OS adapter and exist only in the kit copy.
 for(const [path,{connector,file}] of known)if(!seen.has(path)&&!(upstreamKnown&&!file.upstreamSha256))changes.push({connector,path,state:'removed',override:false});
 if(runtime==='php')for(const path of Object.keys(manifest.phpApiMethods))if(!seen.has(path)&&!(upstreamKnown&&!manifest.phpApiUpstreamMethods[path])){const cls=/(\w+)\.php$/.exec(path)![1];for(const id of new Set([...handlers].filter(([h])=>h.startsWith(cls+'::')).map(([,v])=>v.connector)))changes.push({connector:id,path,state:'removed',override:false,detail:'API class missing.'});}
 const real=changes.filter(c=>c.state!=='line-endings-only');
 const touched=[...new Set(real.map(c=>c.connector).filter((c):c is KitConnectorId=>c!=='unassigned'))];
 return {runtime,scanned,unchanged,changes,touched:manifest.connectors.filter(c=>touched.includes(c.id)).map(c=>c.id),overrideConflicts:real.filter(c=>c.override&&c.state==='changed').length,rootFound:true};
}

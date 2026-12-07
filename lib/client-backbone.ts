/** Reusable integration planning, based on source inspection of the supplied
 * Node/PHP packages. This catalog does not install, convert or run those apps. */
import {clientModulePackIds,clientModulePackMeta} from './client-module-packs-meta.generated.ts';
import {clientRuntimePackage,clientSourceRelease,validateDeliveryTarget,validatePreviewOrigin,type ClientDeliveryTarget} from './client-runtime-packages.ts';
import {kitConnection} from './kit-connections.ts';
export type BackboneRuntime = 'node' | 'php';
export type BackboneVertical = 'restaurant' | 'general';
export const backboneModuleIds = ['business','admin','content','media','seo','locations','menu','pickup','reservations','accounts','email','push','loyalty','crm','intake','appointments','recommendations','payments','social-login','live-updates','ratings','visual-editor','site-ai',...clientModulePackIds] as const;
export type BackboneModuleId = typeof backboneModuleIds[number];
type Support = { status:'source-present'|'limited'|'adapter-required'; note:string };
type Binding = { slot:string; read:string; write?:string; rule:string };
type Module = {
  id:BackboneModuleId; title:string; dependencies:BackboneModuleId[]; restaurantOnly?:boolean;
  node:Support; php:Support; connections:string[];
  admin?:{title:string; permission:string; endpoint:string}; bindings:Binding[];
};
const present = (note:string):Support => ({status:'source-present',note});
const limited = (note:string):Support => ({status:'limited',note});
const missing = (note:string):Support => ({status:'adapter-required',note});
const both = (note:string) => ({node:present(note),php:present(note)});

export const backboneRuntimes = [
  {id:'node' as const,label:'Node.js application',description:'Dynamic website and backend on a Node-capable host.',
    available:['Orders and reservations','Customer accounts and loyalty','Admin and content','Provider-backed payments and sign-in when configured'],
    requirements:['Node-capable host; validate the supplied Next.js/Prisma build','Private SQLite database and persistent uploads','Application secret, unique owner setup and optional provider connections','Build, backup/restore and acceptance checks'],
    limitations:['Live updates and some throttles are in-process. Multi-instance hosting needs shared infrastructure.']},
  {id:'php' as const,label:'PHP / shared hosting',description:'Static public pages with a PHP API, for compatible shared hosting.',
    available:['Orders and reservations','Customer accounts and loyalty','Admin and content','SQLite backend and polling updates'],
    requirements:['PHP 8.1+ source check; PHP 8.2+ recommended in the supplied deployment guide','PDO SQLite, sodium, OpenSSL, GD/WebP, cURL and mbstring','Private application and writable data outside public_html','Public-page rebuild workflow, backups and scheduled tasks'],
    limitations:['Online Stripe/PayPal payments, social sign-in, SSE updates and automatic Google ratings require new adapters.']},
];

export const backboneModules:Module[] = [
  {id:'business',title:'Business configuration',dependencies:[],...both('Site identity, opening hours, currency, tax and external ordering links.'),connections:['application.encryption','storage.database','storage.uploads'],
    admin:{title:'Business settings',permission:'owner',endpoint:'/api/admin/settings'},bindings:[{slot:'business',read:'/api/site',rule:'Use the public projection. Keep owned website, Maps and external ordering links separate.'}]},
  {id:'admin',title:'Admin and staff access',dependencies:['business'],...both('Owner/editor/kitchen roles, scoped permissions and revocable sessions.'),connections:['access.ownerBootstrap'],
    admin:{title:'Team access',permission:'owner',endpoint:'/api/admin/staff'},bindings:[]},
  {id:'content',title:'Content and publishing',dependencies:['admin'],node:present('Versioned draft/published documents, history, redirects and revision conflicts.'),php:limited('Same draft/publish API; indexable static pages need a successful rebuild, not only a saved document.'),connections:[],
    admin:{title:'Pages and articles',permission:'content',endpoint:'/api/admin/cms'},bindings:[{slot:'page',read:'adapter:published-document',write:'/api/admin/cms',rule:'Public rendering is runtime-specific. Writes include key, value, revision and mode; publish needs its own permission. A 409 requires reloading the current revision.'}]},
  {id:'media',title:'Media library',dependencies:['admin'],...both('Image uploads and protected file serving; persistent storage is required.'),connections:[],
    admin:{title:'Media',permission:'media',endpoint:'/api/admin/media'},bindings:[{slot:'image',read:'/api/files/{name}',write:'/api/admin/upload',rule:'Use returned media references and alt text; do not put uploads inside a disposable build.'}]},
  {id:'seo',title:'SEO and page metadata',dependencies:['content'],node:present('Metadata, JSON-LD, robots and sitemap generation.'),php:limited('SEO output is generated into the static build; API content and indexed HTML must be verified together.'),connections:[],
    bindings:[{slot:'metadata',read:'adapter:page-metadata',rule:'Generate titles, primary H1, canonical, sitemap and schema from approved pages and the configured origin; review client-specific defaults.'}]},
  {id:'locations',title:'Branches and pricing',dependencies:['admin'],...both('Branch CRUD, default branch and tax/delivery overrides.'),connections:[],
    admin:{title:'Branches',permission:'owner',endpoint:'/api/admin/locations'},bindings:[{slot:'location',read:'/api/site',rule:'Resolve branch context server-side; do not infer that a fee override means delivery fulfilment exists.'}]},
  {id:'menu',title:'Menu and availability',dependencies:['content','media'],restaurantOnly:true,...both('Categories, prices, stock flags, dietary review and CMS menu layout.'),connections:[],
    admin:{title:'Menu',permission:'menu',endpoint:'/api/admin/menu'},bindings:[{slot:'catalog',read:'/api/site',rule:'Respect active, sold-out and reviewed dietary fields. The server owns prices.'}]},
  {id:'pickup',title:'Pickup orders and kitchen',dependencies:['menu','locations'],restaurantOnly:true,...both('Server-priced orders, status history, customer tracking and kitchen view.'),connections:[],
    admin:{title:'Orders and kitchen',permission:'orders',endpoint:'/api/admin/orders'},bindings:[{slot:'checkout',read:'/api/payments/config',write:'/api/orders',rule:'Submit item IDs/quantities and customer details; never treat browser totals as authoritative.'},{slot:'tracking',read:'/api/track/{number}',rule:'Use the issued tracking credential; an order number alone must not expose customer details.'}]},
  {id:'reservations',title:'Restaurant reservations',dependencies:['locations'],restaurantOnly:true,...both('Reservation requests share the order lifecycle. This is not a general appointment or capacity engine.'),connections:[],
    admin:{title:'Reservations',permission:'orders',endpoint:'/api/admin/orders'},bindings:[{slot:'reservation',read:'/api/site',write:'/api/orders',rule:'Use the reservation request type. Confirm capacity, date/time rules and staff workflow before reuse.'}]},
  {id:'accounts',title:'Customer accounts',dependencies:['business'],...both('Password accounts, customer sessions and own-order history.'),connections:[],
    admin:{title:'Customers',permission:'customers',endpoint:'/api/admin/customers'},bindings:[{slot:'account',read:'/api/auth/me',write:'/api/auth/register',rule:'Use HttpOnly same-origin sessions; login/logout routes belong to the adapter. Never copy another client’s users.'}]},
  {id:'email',title:'Transactional email',dependencies:['business'],...both('Configurable SMTP and editable event templates.'),connections:['email.smtp'],
    bindings:[{slot:'receipt',read:'adapter:delivery-status',rule:'Receipt delivery is separate from order creation; expose failures without duplicating orders.'}]},
  {id:'push',title:'Browser push',dependencies:['accounts','admin'],...both('Owner/customer subscriptions and VAPID delivery.'),connections:['push.vapid'],
    admin:{title:'Devices',permission:'orders',endpoint:'/api/admin/push'},bindings:[{slot:'push-opt-in',read:'/api/me/push',write:'/api/me/push',rule:'Ask for browser permission and retain subscription ownership; a subscription is not email consent.'}]},
  {id:'loyalty',title:'Loyalty and rewards',dependencies:['accounts'],...both('Points, stamps and rewards can use staff-recorded activity; automatic orders require the separate order module. A general business must import its approved signed program before activation or enrolment. Client acceptance is required.'),connections:[],
    admin:{title:'Loyalty',permission:'owner',endpoint:'/api/admin/loyalty'},bindings:[{slot:'rewards',read:'/api/me/loyalty',write:'/api/me/redeem',rule:'Display only server-issued points and redemption state.'}]},
  {id:'crm',title:'Customers and follow-up',dependencies:['admin'],node:limited('Generated Node source includes a standalone customer directory and basic sales pipeline; host acceptance remains open. Marketing email is off until the owner switches it on and a real provider test passes. Win-back push additionally needs push and the existing loyalty pilot.'),php:limited('A standalone customer directory is included; the sales pipeline still needs a PHP adapter and runtime verification. Marketing email is off until the owner switches it on and a real provider test passes.'),connections:['automation.scheduler'],
    admin:{title:'Customers and follow-up',permission:'customers',endpoint:'/api/admin/crm/contacts'},bindings:[{slot:'customers',read:'/api/admin/crm/contacts',write:'/api/admin/crm/contacts',rule:'Staff manage canonical contacts with customer permission. Recording a contact does not grant marketing consent.'}]},
  {id:'intake',title:'Forms and request inbox',dependencies:['admin'],node:limited('Generated Node source provides configurable forms and a staff request inbox. Actual build, host, retention and abuse controls require client acceptance.'),php:limited('A PHP twin on the PHP module kernel serves the same routes and pages; request-by-request parity with the Node routes is checked in tests/pairs/intake-php. Actual PHP host acceptance remains open.'),connections:[],
    admin:{title:'Request inbox',permission:'customers',endpoint:'/api/admin/intake'},bindings:[{slot:'intake',read:'/api/intake/form',write:'/api/intake/submit',rule:'A submitted form enters this client’s inbox without requiring CRM, loyalty, payments or email.'}]},
  {id:'appointments',title:'Appointments and booking',dependencies:['admin'],node:limited('Generated Node source provides services, resources, local-time availability, concurrency-safe booking, customer cancel by private key, staff reschedule and owner export/erasure. Reminders, deposits, CRM and external calendars are not included. Actual build, host, embedding policy and retention require client acceptance.'),php:limited('A PHP twin on the PHP module kernel serves the same routes and pages; request-by-request parity with the Node routes, including DST and buffers, is checked in tests/pairs/appointments-php. Actual PHP host acceptance remains open.'),connections:[],
    admin:{title:'Appointments',permission:'orders',endpoint:'/api/admin/appointments'},bindings:[{slot:'appointments',read:'/api/appointments',write:'/api/appointments/book',rule:'A booking is confirmed only by the server, at most once per resource and time, without requiring CRM, payments, a calendar provider or email.'}]},
  {id:'recommendations',title:'Menu recommendations',dependencies:['menu','pickup'],restaurantOnly:true,...both('Order co-occurrence and category fallback, without a required AI API.'),connections:[],
    bindings:[{slot:'recommendations',read:'/api/recommendations',rule:'Recommendations depend on eligible order history; do not invent popularity for a new client.'}]},
  {id:'payments',title:'Online payments',dependencies:['pickup'],restaurantOnly:true,node:present('Stripe checkout/webhook verification and PayPal create/capture helpers; provider setup and concurrency checks still required.'),php:missing('Public payment config disables Stripe and PayPal; no checkout/webhook implementation in this PHP package.'),connections:['payments.selectedProvider','payments.webhookVerification'],
    bindings:[{slot:'payment',read:'/api/payments/config',write:'adapter:provider-checkout',rule:'Show configured providers only. A provider return URL is not proof of payment.'}]},
  {id:'social-login',title:'Social sign-in',dependencies:['accounts'],node:present('Google/Facebook OAuth and Telegram flows with account linking.'),php:missing('Public social config disables all three providers; new auth adapters are required.'),connections:['social.selectedProvider','social.sessionSigning'],
    bindings:[{slot:'social-login',read:'/api/auth/social-config',rule:'Show enabled providers only; register callbacks for this client’s origin and link accounts safely.'}]},
  {id:'live-updates',title:'Live order updates',dependencies:['pickup'],restaurantOnly:true,node:limited('SSE uses an in-process EventEmitter; multiple instances need a shared transport.'),php:missing('Stream endpoints deliberately return a fallback; polling already exists, SSE does not.'),connections:[],
    bindings:[{slot:'live-tracking',read:'/api/track/{number}/stream',rule:'Poll the tracking API if streaming is unavailable. Never claim a fallback is an SSE implementation.'}]},
  {id:'ratings',title:'Automatic Google rating refresh',dependencies:['business'],node:present('Automatic Places rating mode exists alongside manual/hidden modes; optional provider setup required.'),php:missing('The supplied PHP port does not implement automatic Places refresh; manual/hidden display remains available.'),connections:['ratings.optionalPlaces'],
    bindings:[{slot:'rating',read:'/api/site',rule:'Keep manual and dated provider values distinguishable. This optional display feature is not required for Growth OS public discovery.'}]},
];

backboneModules.push(
  {id:'visual-editor',title:'Visual website editor',dependencies:['content','media','admin'],...both('v1.12.0-rc.15 Puck layouts, rich text, element selection, remembered block toolbar alignment, drag/resize and responsive style overrides. Review the target runtime preview and publish flow before launch.'),connections:[],admin:{title:'Visual editor',permission:'content',endpoint:'/api/admin/cms'},bindings:[{slot:'visual-editor',read:'/api/admin/cms',write:'/api/admin/cms',rule:'Preserve bounded builder documents, draft/revision checks and separate publish permission. Device widths include 360/390/412/430 pixels.'}]},
  ...clientModulePackMeta.map((pack):Module=>({id:pack.id,title:pack.title,dependencies:['admin'],node:limited(pack.node),php:pack.phpReady?limited(pack.php):missing(pack.php),connections:[...pack.connections],admin:{title:pack.adminLabel,permission:pack.permission,endpoint:'/api/admin/'+pack.id},bindings:[{slot:pack.id,read:(pack.public?'/api/':'/api/admin/')+pack.id,write:'/api/admin/'+pack.id,rule:pack.title+' works without other business modules; optional connections ('+(pack.optional.join(', ')||'none')+') are added only when selected.'}]})),
  {id:'site-ai',title:'AI editing assistant',dependencies:['content','admin'],...both('Owner-configured site AI prepares structured content proposals. Content editors can request drafts; configuration is owner-only. Human application and publish checks remain required.'),connections:['client.ai'],admin:{title:'Site AI assistant',permission:'content',endpoint:'/api/admin/ai'},bindings:[{slot:'ai-proposal',read:'/api/admin/ai',write:'/api/admin/ai',rule:'Keep the provider key encrypted in this client’s runtime. A proposal does not save or publish the page and does not reuse the Growth OS AI vault.'}]},
);
export const backboneCoreModules:BackboneModuleId[]=['business','admin','content','media','seo'];
export function defaultBackboneModules(vertical:BackboneVertical):BackboneModuleId[] {
  return [...backboneCoreModules,...(vertical==='restaurant'?['locations','menu','pickup','reservations'] as BackboneModuleId[]:[])];
}
export type ClientBackboneProfile = {
  schemaVersion:1; clientId:string; displayName:string; runtime:BackboneRuntime; vertical:BackboneVertical;
  origin:string; designId:string; market:{city:string;country:string;locale:string;timeZone:string;currency:string};
  modules:BackboneModuleId[];deliveryTarget?:ClientDeliveryTarget;previewOrigin?:string;
};
function object(value:unknown,fields:string[],at:string):Record<string,unknown> {
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error(`${at} must be an object.`);
  const row=value as Record<string,unknown>;
  if(Object.keys(row).some(key=>!fields.includes(key)))throw Error(`${at} contains an unsupported field. Keep credentials and private data outside the profile.`);
  return row;
}
function text(value:unknown,at:string,max=200):string {
  if(typeof value!=='string'||value.length>max||/[\u0000-\u001f]/.test(value))throw Error(`${at} must be a short single-line string.`);
  return value.trim();
}
export function parseBackboneProfile(value:unknown):ClientBackboneProfile {
  const row=object(value,['schemaVersion','clientId','displayName','runtime','vertical','origin','designId','market','modules','deliveryTarget','previewOrigin'],'Profile');
  if(row.schemaVersion!==1)throw Error('Use client profile schemaVersion 1.');
  if(row.runtime!=='node'&&row.runtime!=='php')throw Error('Choose runtime node or php.');
  if(row.vertical!=='restaurant'&&row.vertical!=='general')throw Error('Choose restaurant or general. Other vertical adapters require implementation.');
  const clientId=text(row.clientId,'clientId',80),displayName=text(row.displayName,'displayName'),designId=text(row.designId,'designId',80);
  if(!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(clientId)||!displayName||!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(designId))throw Error('Provide a client ID, display name and design ID; IDs use lowercase letters, numbers, - or _.');
  const origin=text(row.origin,'origin',500);
  if(origin){let url:URL;try{url=new URL(origin);}catch{throw Error('Use a valid canonical origin.');}
    if((url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('Origin must be HTTPS (or local HTTP), without credentials, paths, query or fragment.');
  }
  const market=object(row.market,['city','country','locale','timeZone','currency'],'Market');
  const city=text(market.city,'city'),country=text(market.country,'country'),locale=text(market.locale,'locale',40),timeZone=text(market.timeZone,'timeZone',80),currency=text(market.currency,'currency',3);
  if(locale){try{Intl.getCanonicalLocales(locale);}catch{throw Error('Use a valid locale.');}}
  if(timeZone){try{new Intl.DateTimeFormat('en',{timeZone});}catch{throw Error('Use a valid IANA time zone.');}}
  if(currency&&!/^[A-Z]{3}$/.test(currency))throw Error('Use an uppercase three-letter currency.');
  if(!Array.isArray(row.modules)||row.modules.length>backboneModuleIds.length||row.modules.some(id=>!backboneModuleIds.includes(id as BackboneModuleId))||new Set(row.modules).size!==row.modules.length)throw Error('Select unique supported backend modules.');
  return {schemaVersion:1,clientId,displayName,runtime:row.runtime,vertical:row.vertical,origin:origin?new URL(origin).origin:'',designId,market:{city,country,locale,timeZone,currency},modules:row.modules as BackboneModuleId[],...(row.deliveryTarget!==undefined?{deliveryTarget:validateDeliveryTarget(row.deliveryTarget,row.runtime)}:{}),...(row.previewOrigin!==undefined?{previewOrigin:validatePreviewOrigin(row.previewOrigin)}:{})};
}

export function compileClientBackbone(input:unknown) {
  const profile=parseBackboneProfile(input),selected=new Set<BackboneModuleId>(),visiting=new Set<BackboneModuleId>();
  function add(id:BackboneModuleId){if(selected.has(id))return;if(visiting.has(id))throw Error('Backend module dependency cycle.');visiting.add(id);const entry=backboneModules.find(row=>row.id===id)!;entry.dependencies.forEach(add);visiting.delete(id);selected.add(id);}
  // Registry order makes equivalent selections produce the same plan.
  const requested=new Set(profile.modules);
  backboneModules.filter(row=>backboneCoreModules.includes(row.id)||requested.has(row.id)).forEach(row=>add(row.id));
  const modules=[...selected].map(id=>{const row=backboneModules.find(entry=>entry.id===id)!;return {id,title:row.title,requested:requested.has(id),dependencies:row.dependencies,support:row[profile.runtime],connections:row.connections,admin:row.admin||null,bindings:row.bindings};});
  const blockers:{code:string;moduleId?:BackboneModuleId;message:string}[]=[];
  for(const row of modules){const definition=backboneModules.find(entry=>entry.id===row.id)!;
    if(definition.restaurantOnly&&profile.vertical!=='restaurant')blockers.push({code:'vertical-adapter-required',moduleId:row.id,message:`${row.title} comes from the restaurant backend. Implement and verify this vertical before enabling it.`});
    if(row.support.status==='adapter-required')blockers.push({code:'runtime-adapter-required',moduleId:row.id,message:row.support.note});
  }
  const missingInputs=[...(!profile.origin?['Approved production origin']:[]),...(!profile.market.city?['Target city']:[]),...(!profile.market.country?['Target country']:[]),...(!profile.market.locale?['Content locale']:[]),...(!profile.market.timeZone?['Business time zone']:[]),...((selected.has('pickup')||selected.has('reservations'))&&!profile.market.currency?['Order currency']:[])];
  const supported=modules.filter(row=>row.support.status!=='adapter-required'&&!(profile.vertical!=='restaurant'&&backboneModules.find(def=>def.id===row.id)!.restaurantOnly));
  // Each connection names the settings this runtime reads and the selected modules that need it (lib/kit-connections.ts).
  const connections=[...new Set(supported.flatMap(row=>row.connections))].sort().map(id=>{const entry=kitConnection(id);if(!entry)throw Error(`Backend module connection ${id} is not registered in lib/kit-connections.ts.`);
    return {id,title:entry.title,clientLabel:entry.clientLabel,purpose:entry.purpose,settings:[...entry.settings[profile.runtime]],...(entry.configuredIn?{configuredIn:entry.configuredIn}:{}),inbound:!!entry.inbound,optional:!!entry.optional,modules:supported.filter(row=>row.connections.includes(id)).map(row=>row.id),state:'not-verified',scope:profile.clientId,rule:'Resolve through this client’s private runtime configuration; profile and design exports contain no credentials.'};});
  const adminSections=supported.filter(row=>row.admin).map(row=>({moduleId:row.id,...row.admin!}));
  const designBindings=supported.flatMap(row=>row.bindings.map(binding=>({moduleId:row.id,...binding})));
  return {schemaVersion:1,catalogVersion:'1.1.0',sourceRelease:clientSourceRelease,deliveryPackage:profile.deliveryTarget?clientRuntimePackage(profile.deliveryTarget):null,profile:{...profile,modules:backboneModules.filter(row=>requested.has(row.id)).map(row=>row.id)},
    status:blockers.length?'adapter-work-required':missingInputs.length?'needs-client-inputs':'ready-for-adapter-implementation',
    verification:{basis:'static-source-inspection',runtimeExecuted:false,providersVerified:false,deployed:false},
    modules,blockers,missingInputs,connections,adminSections,designBindings,
    contracts:{version:1,publicData:'Public projection only; no settings vault, customer list or CMS draft in public bootstrap.',
      contentWrite:{endpoint:'/api/admin/cms',method:'PUT',fields:['key','value','revision','mode'],conflictStatus:409,modes:['draft','publish'],rule:'Preserve existing runtime response validation and permission checks.'},
      documents:{keys:['content','theme','site','hours','dietaryDisplay','menu-layout','page:{id}','article:{id}','menu:{id}'],blockTypes:['p','h','q','ul','md','rich','img','button','visitor','people','business'],builder:{field:'puck',maxBytes:300000,maxBlocks:300},responsiveStyles:{field:'styleOverrides',breakpoints:['desktop','tablet','mobile'],devices:[360,390,412,430]}},
      design:'A design consumes declared slots and public documents. It cannot bypass the backend for price, permissions, stock, payment or publishing.',
      admin:'Admin navigation is generated from enabled supported modules; each request still checks server permissions.',
      isolation:'Start with a separate client runtime, database, uploads and secrets. These legacy backends are not certified multi-tenant SaaS runtimes.'},
    automation:{state:'durable-client-outbox',delivery:'Order/payment mutations commit durable notification and signed-outcome jobs. Uncertain external sends require review; configured API outcome retries use stable event IDs. Live provider delivery and process-restart certification remain separate.',
      eventEnvelope:['eventId','clientId','aggregateId','aggregateVersion','type','occurredAt','correlationId','payloadRef'],
      proposedEvents:[...(selected.has('content')?['content.published']:[]),...(selected.has('pickup')?['order.created','order.status-changed']:[]),...(selected.has('payments')?['payment.verified']:[]),...(selected.has('reservations')?['reservation.requested']:[])],
      requiredBehavior:['Commit the business mutation and outbox row in one database transaction.','Deduplicate by event ID and consumer; retry with a limit and record failures.','Verify payment signatures and the expected order/amount before settlement.','Keep recipient data in the client runtime; authorize external effects and record delivery separately.','A payment, email or publish request is not a successful delivery receipt.']},
    acceptance:['Use the selected sanitized reference kit; verify its build and route contracts for this client.','Replace client-specific facts, text, origin, time zone, identifiers and provider defaults.','Initialize a unique owner and stable application encryption key; test permission denial.','Verify draft/publish, revision conflicts, redirects and rendered SEO output.','Verify server pricing, simultaneous order creation, quantity/stock rules and duplicate payment callbacks where enabled.','Test configured email/push/payment/auth providers in an isolated test account.','Verify backup restore, persistent uploads, health checks and deployment rollback.'],
    boundary:'This is a deterministic integration specification with separately downloadable Alma Chaab reference kits. Source-present means inspected code, not configured or production-certified. Selecting modules does not remove code from a kit, rebrand it, connect providers or deploy a client website.'};
}

import {inspectProjectZipIndex,readProjectZipMarkup} from './project-zip-audit.ts';
import {readBoundedText} from './request-boundary.ts';
import {inspectWebsiteMarkup,type WebsitePageReview} from './website-page-checks.ts';
import {solutions} from './solution-catalog.ts';
import {websiteFingerprint as digest} from './website-fingerprint.ts';

export const websiteSignals={
  wordpress:'WordPress reference',
  next:'Next.js frontend marker',
  node:'Node package manifest',
  php:'PHP source or Composer manifest',
  seo:'Page metadata or search index files',
  multilingual:'Language alternatives',
  contact:'Contact link or route',
  forms:'Form markup or intake route',
  bookings:'Appointment or booking reference',
  reservations:'Table reservation reference',
  menu:'Food menu reference',
  store:'Storefront, cart or product reference',
  accounts:'Sign-in or customer account reference',
  loyalty:'Loyalty or rewards reference',
  reviews:'Reviews or testimonials reference',
  analytics:'Analytics tag or source file',
  stripe:'Stripe reference',
  paypal:'PayPal reference',
  calendly:'Calendly reference',
  whatsapp:'WhatsApp reference',
  shopify:'Shopify reference',
  woocommerce:'WooCommerce reference',
} as const;
export type WebsiteSignal=keyof typeof websiteSignals;
type Evidence={id:WebsiteSignal;basis:'markup'|'file path'};
export type WebsiteObservation={
  kind:'url'|'zip';
  label:string;
  fingerprint:string;
  runtime:'node'|'php'|'mixed'|'unknown';
  evidence:Evidence[];
  scope:string;
  notices:string[];
  pages?:WebsitePageReview[];
  moduleEvidence?:Array<{id:string;basis:'module manifest'|'source path';source:string}>;
  collection?:'complete'|'partial'|'unavailable';
};
const markupLimit=512*1024;
const privateZipPath=/(^|\/)(node_modules|vendor|\.git|\.next|\.cache|__MACOSX|tests?|fixtures?|demos?|examples?|presentation-demos|client-demo|docs)(\/|$)/i;

export function websitePlanUrl(value:string):URL {
  const input=value.trim();
  const message='Enter a public HTTP or HTTPS website page without a query, login details or a fragment.';
  if(!input||input.length>1000||/[\s\\]/.test(input)||input.startsWith('//'))throw Error(message);
  let url:URL;
  try{
    url=new URL(/^[a-z][a-z0-9+.-]*:/i.test(input)?input:'https://'+input);
  }catch{throw Error(message);}
  const host=url.hostname.toLowerCase().replace(/\.$/,'');
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.port||/[?#]/.test(url.href)||
    !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(host)||/\.(localhost|local|internal|test|invalid|onion|home|lan)$/.test(host))throw Error(message);
  url.hostname=host;
  return url;
}

function markPath(value:string,add:(signal:WebsiteSignal)=>void){
  const path=value.toLowerCase().split(/[?#]/,1)[0];
  if(/(?:^|\/)(contact|contacts|kontaktai|susisiekite)(?:[/.]|$)/.test(path))add('contact');
  if(/(?:^|\/)(intake|enquiries|inquiries|contact-form|forms)(?:[/.]|$)/.test(path))add('forms');
  if(/(?:^|\/)(booking|bookings|appointments)(?:[/.]|$)/.test(path))add('bookings');
  if(/(?:^|\/)(table-reservations?|reservations?|book-a-table|rezervacija)(?:[/.]|$)/.test(path))add('reservations');
  if(/(?:^|\/)(restaurant-menu|food-menu|meniu)(?:[/.]|$)/.test(path))add('menu');
  if(/(?:^|\/)(?:api\/menu(?:\/|$)|menu\/page\.)/.test(path))add('menu');
  if(/(?:^|\/)(products|shop|cart|checkout|parduotuve|krepselis)(?:[/.]|$)/.test(path))add('store');
  if(/(?:^|\/)(accounts?|login|sign-in|my-account)(?:[/.]|$)/.test(path))add('accounts');
  if(/(?:^|\/)(loyalty|rewards|lojalumas)(?:[/.]|$)/.test(path))add('loyalty');
  if(/(?:^|\/)(reviews|testimonials|atsiliepimai)(?:[/.]|$)/.test(path))add('reviews');
  if(/(?:^|\/)(wp-content|wp-includes|wp-admin)(?:\/|$)/.test(path))add('wordpress');
  if(/(?:^|\/)woocommerce(?:\/|$)/.test(path))add('woocommerce');
}

function markMarkup(html:string,base:string,add:(signal:WebsiteSignal)=>void){
  // Inspect tags and attributes only. Script bodies, comments and inert templates are ignored.
  const tags=/<!--[\s\S]*?(?:-->|$)|<(script|style|template|noscript|textarea|title)\b((?:[^<>"']|"[^"]*"|'[^']*')*)>[\s\S]*?(?:<\/\1\s*>|$)|<([a-z][a-z0-9:-]*)\b((?:[^<>"']|"[^"]*"|'[^']*')*)>/gi;
  const origin=new URL(base);
  for(const match of html.matchAll(tags)){
    if(!match[1]&&!match[3])continue;
    const tag=(match[1]||match[3]).toLowerCase();
    const opening=match[2]??match[4];
    const attrs=new Map<string,string>();
    for(const attr of opening.matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)){
      const key=attr[1].toLowerCase();
      if(!attrs.has(key))attrs.set(key,attr[2]??attr[3]??attr[4]??'');
    }
    if(tag==='form')add('forms');
    if(tag==='title'||tag==='meta'&&attrs.get('name')?.toLowerCase()==='description'||
      tag==='link'&&attrs.get('rel')?.toLowerCase()==='canonical')add('seo');
    if(tag==='link'&&attrs.has('hreflang')&&attrs.get('rel')?.toLowerCase()==='alternate')add('multilingual');
    if(tag==='meta'&&attrs.get('name')?.toLowerCase()==='generator'&&/^wordpress\b/i.test(attrs.get('content')||''))add('wordpress');
    const reference=tag==='a'||tag==='link'?attrs.get('href'):
      tag==='script'||tag==='iframe'?attrs.get('src'):tag==='form'?attrs.get('action'):'';
    if(!reference||reference.length>2000)continue;
    if(tag==='a'&&/^(mailto|tel):/i.test(reference))add('contact');
    let url:URL;
    try{url=new URL(reference,origin);}catch{continue;}
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)continue;
    const host=url.hostname.toLowerCase();
    const domain=(name:string)=>host===name||host.endsWith('.'+name);
    if(host===origin.hostname){
      markPath(url.pathname,add);
      if(tag==='a'&&/\/(?:menu|menu\.html)\/?$/i.test(url.pathname))add('menu');
      if(tag==='script'&&url.pathname.startsWith('/_next/'))add('next');
    }
    if(tag==='script'&&(domain('googletagmanager.com')||domain('google-analytics.com')||domain('plausible.io')||domain('matomo.cloud')))add('analytics');
    if(domain('stripe.com'))add('stripe');
    if(domain('paypal.com')||host==='paypal.me')add('paypal');
    if(domain('calendly.com')){add('calendly');add('bookings');}
    if(domain('whatsapp.com')||host==='wa.me')add('whatsapp');
    if(domain('myshopify.com')||host==='cdn.shopify.com'){add('shopify');add('store');}
  }
}

function runtimeFor(evidence:Evidence[]):WebsiteObservation['runtime']{
  const node=evidence.some(row=>row.id==='node');
  const php=evidence.some(row=>row.id==='php'||row.id==='wordpress');
  return node&&php?'mixed':node?'node':php?'php':'unknown';
}

export async function observeWebsiteZip(buffer:ArrayBuffer,name:string):Promise<WebsiteObservation>{
  const {audit,entries,indexStart}=inspectProjectZipIndex(buffer,name);
  const paths=entries.filter(entry=>!privateZipPath.test(entry.path)&&!entry.path.endsWith('/'));
  if(!paths.length)throw Error('Choose a ZIP with website files.');
  const evidence:Evidence[]=[];
  const add=(id:WebsiteSignal,basis:Evidence['basis'])=>{
    if(!evidence.some(item=>item.id===id&&item.basis===basis))evidence.push({id,basis});
  };
  for(const {path} of paths){
    markPath(path,id=>add(id,'file path'));
    if(/(?:^|\/)package\.json$/i.test(path))add('node','file path');
    if(/(?:\.php|(?:^|\/)composer\.json)$/i.test(path))add('php','file path');
    if(/(?:^|\/)(robots\.txt|sitemap[^/]*\.xml)$/i.test(path))add('seo','file path');
    const integration=path.toLowerCase().match(/(?:^|\/)(stripe|paypal|analytics)(?:[/.]|$)/);
    if(integration)add(integration[1] as 'stripe'|'paypal'|'analytics','file path');
  }
  const notices=audit.warnings.slice(0,-1);
  const pages:WebsitePageReview[]=[],moduleEvidence:NonNullable<WebsiteObservation['moduleEvidence']>=[];
  const addModule=(id:string,basis:'module manifest'|'source path',source:string)=>{
    if(solutions.some(row=>row.id===id)&&!moduleEvidence.some(row=>row.id===id&&row.source===source))moduleEvidence.push({id,basis,source});
  };
  const shared=new Set(['content','seo','media','admin','business']);
  const fromPack=(id:string,basis:'module manifest'|'source path',source:string)=>{
    for(const solution of solutions)if(solution.modules.includes(id as never)&&!shared.has(id))addModule(solution.id,basis,source);
  };
  for(const {path} of paths){
    const pack=path.match(/(?:^|\/)(?:growth-modules|modules)\/([^/]+)\/(?:module\.json|api\.ts|store\.ts|php\/Pack\.php)$/i);
    if(pack)fromPack(pack[1],'source path',path);
    const generated=path.match(/(?:^|\/)growth-([a-z-]+)-(?:store|api)\.ts$/i);
    if(generated)fromPack(generated[1],'source path',path);
  }
  // Read allowlisted configuration only. Do not read .env, databases, customer
  // records or arbitrary source bodies; never execute the uploaded project.
  for(const entry of paths.filter(row=>/(?:^|\/)growth-client\.manifest\.json$/i.test(row.path)).slice(0,4)){
    try{
      const manifest=JSON.parse(await readProjectZipMarkup(buffer,entry,indexStart,128*1024));
      if(Array.isArray(manifest.enabledModules))for(const id of manifest.enabledModules.slice(0,100))if(typeof id==='string')fromPack(id,'module manifest',entry.path);
      if(Array.isArray(manifest.enabledModules)&&['content','media','seo'].every(id=>manifest.enabledModules.includes(id)))addModule('website','module manifest',entry.path);
    }catch{notices.push('A client module manifest could not be inspected. Its declarations remain unverified.');}
  }
  const htmlFiles=paths.filter(entry=>/\.html?$/i.test(entry.path)).sort((a,b)=>
    Number(!/(?:^|\/)(?:index|home)\.html?$/i.test(a.path))-Number(!/(?:^|\/)(?:index|home)\.html?$/i.test(b.path))||a.path.split('/').length-b.path.split('/').length||a.path.localeCompare(b.path));
  let markupRead=false;
  let inspectedBytes=0;
  for(const home of htmlFiles.slice(0,12)){
    try{
      if(inspectedBytes+home.expanded>3*1024*1024)break;
      inspectedBytes+=home.expanded;
      const markup=await readProjectZipMarkup(buffer,home,indexStart,markupLimit);
      markMarkup(markup,'https://archive.invalid/',id=>add(id,'markup'));
      pages.push(inspectWebsiteMarkup(markup,home.path,'https://archive.invalid/'+home.path));
      markupRead=true;
    }catch{notices.push('A static page could not be read within the archive inspection limits. File-path evidence is still available.');}
  }
  if(htmlFiles.length>pages.length)notices.push(`${pages.length} of ${htmlFiles.length} static pages inspected within the file and byte limits.`);
  if(!markupRead)notices.push('No readable static HTML was found. Source routes and module declarations can be assessed, but rendered page quality requires a URL scan or a static export.');
  return {
    kind:'zip',label:'Website ZIP',fingerprint:await digest(buffer),runtime:runtimeFor(evidence),evidence,
    scope:`Reviewed ${paths.length} first-party archive file paths${pages.length===1?' and one static homepage':pages.length?` and ${pages.length} static pages`:''}, plus bounded client module manifests. Source presence does not prove installed or working workflows.`,
    notices:[...new Set(notices)],pages,moduleEvidence,collection:'complete',
  };
}

type PublicPageFetcher=(url:string,signal:AbortSignal)=>Promise<Response>;
export async function observeWebsiteUrl(value:string,fetchPage:PublicPageFetcher,signal?:AbortSignal,options:{maxPages?:number}={}):Promise<WebsiteObservation>{
  const requested=websitePlanUrl(value);
  const deadline=AbortSignal.timeout(options.maxPages?40_000:18_000);
  const abort=signal?AbortSignal.any([signal,deadline]):deadline;
  const visited=new Set<string>();
  let url=requested;
  for(let step=0;step<4;step++){
    if(visited.has(url.href))break;
    visited.add(url.href);
    const response=await fetchPage(url.href,abort);
    if([301,302,303,307,308].includes(response.status)){
      const location=response.headers.get('location');
      if(response.body)void response.body.cancel().catch(()=>{});
      if(!location)throw Error('The website returned a redirect without a destination.');
      const target=websitePlanUrl(new URL(location,url).href);
      if(target.hostname.replace(/^www\./,'')!==requested.hostname.replace(/^www\./,'')||
        url.protocol==='https:'&&target.protocol!=='https:')throw Error('Enter the final public HTTPS page directly to review a redirect to a different site.');
      url=target;
      continue;
    }
    if(!response.ok||!/^text\/html(?:\s*;|$)|^application\/xhtml\+xml(?:\s*;|$)/i.test(response.headers.get('content-type')||'')){
      if(response.body)void response.body.cancel().catch(()=>{});
      throw Error('The public page did not return readable website HTML. Try its homepage or use a ZIP.');
    }
    const html=await readBoundedText(response,markupLimit,5_000);
    if(!html.trim())throw Error('The public page returned an empty document.');
    const evidence=new Set<WebsiteSignal>();
    markMarkup(html,url.href,id=>evidence.add(id));
    const pages=[inspectWebsiteMarkup(html,url.href,url.href)],notices:string[]=[];
    // Bounded same-site pages, useful for customer journeys. Each request still
    // passes through the public DNS-pinned collector and never follows redirects here.
    const candidates=pages[0].links.filter(link=>link!==url.href&&!/\.(?:pdf|zip|png|jpe?g|svg|webp|mp4)$/i.test(new URL(link).pathname))
      .sort((a,b)=>Number(!/contact|menu|book|reserv|service|about|kontakt|meniu/i.test(a))-Number(!/contact|menu|book|reserv|service|about|kontakt|meniu/i.test(b)))
      .slice(0,Math.max(0,Math.min(4,options.maxPages??1)-1));
    for(const link of candidates){
      try{
        websitePlanUrl(link);
        const page=await fetchPage(link,abort);
        if(!page.ok||!/^text\/html(?:\s*;|$)|^application\/xhtml\+xml(?:\s*;|$)/i.test(page.headers.get('content-type')||'')){
          void page.body?.cancel().catch(()=>{});notices.push('A linked page was unavailable or redirected; it remains unchecked.');continue;
        }
        const content=await readBoundedText(page,markupLimit,5000);
        if(!content.trim())continue;
        pages.push(inspectWebsiteMarkup(content,link,link));
        markMarkup(content,link,id=>evidence.add(id));
      }catch{notices.push('A linked page could not be inspected within the collection limits.');if(abort.aborted)break;}
    }
    const observations=[...evidence].map(id=>({id,basis:'markup' as const}));
    return {
      kind:'url',label:url.href,fingerprint:await digest(new TextEncoder().encode(JSON.stringify([url.href,[...evidence].sort(),pages]))),
      runtime:runtimeFor(observations),evidence:observations,
      scope:`Reviewed ${pages.length} public ${pages.length===1?'page':'pages'} and their initial HTML. Private workflows and browser-rendered behavior require separate review.`,
      notices:[...new Set(notices)],pages,collection:notices.length?'partial':'complete',
    };
  }
  throw Error('The website redirected too many times. Enter its final public page directly.');
}

export async function uncollectedWebsite(value:string,reason:string):Promise<WebsiteObservation>{
  const url=websitePlanUrl(value);
  return {kind:'url',label:url.href,fingerprint:await digest(new TextEncoder().encode(url.href+'unavailable')),runtime:'unknown',evidence:[],pages:[],collection:'unavailable',notices:[reason],scope:'Collection was unavailable. This preliminary plan uses only the supplied business details and goals. No website measurements or missing features have been established.'};
}

import {inspectProjectZipIndex,readProjectZipMarkup} from './project-zip-audit.ts';
import {readBoundedText} from './request-boundary.ts';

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
};
const markupLimit=512*1024;
const privateZipPath=/(^|\/)(node_modules|vendor|\.git|\.next|\.cache|__MACOSX|tests?|fixtures?|demos?|examples?)(\/|$)/i;

async function digest(value:BufferSource){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',value));
  return Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
}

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
  if(/(?:^|\/)(table-reservations?|book-a-table|rezervacija)(?:[/.]|$)/.test(path))add('reservations');
  if(/(?:^|\/)(restaurant-menu|food-menu|meniu)(?:[/.]|$)/.test(path))add('menu');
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
  const home=paths.filter(entry=>/(?:^|\/)(?:index|home)\.html?$/i.test(entry.path))
    .sort((a,b)=>a.path.split('/').length-b.path.split('/').length||a.path.localeCompare(b.path))[0];
  let markupRead=false;
  if(home){
    try{
      const markup=await readProjectZipMarkup(buffer,home,indexStart,markupLimit);
      markMarkup(markup,'https://archive.invalid/',id=>add(id,'markup'));
      markupRead=true;
    }catch{notices.push('The static homepage could not be read within the archive inspection limits. File-path evidence is still available.');}
  }
  return {
    kind:'zip',label:'Website ZIP',fingerprint:await digest(buffer),runtime:runtimeFor(evidence),evidence,
    scope:`Reviewed ${paths.length} archive file paths${markupRead?' and one static homepage':''}. Application code, credentials, data and live behavior require separate review.`,
    notices,
  };
}

type PublicPageFetcher=(url:string,signal:AbortSignal)=>Promise<Response>;
export async function observeWebsiteUrl(value:string,fetchPage:PublicPageFetcher,signal?:AbortSignal):Promise<WebsiteObservation>{
  const requested=websitePlanUrl(value);
  const deadline=AbortSignal.timeout(18_000);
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
    const observations=[...evidence].map(id=>({id,basis:'markup' as const}));
    return {
      kind:'url',label:url.href,fingerprint:await digest(new TextEncoder().encode(JSON.stringify([url.href,[...evidence].sort()]))),
      runtime:runtimeFor(observations),evidence:observations,
      scope:'Reviewed one public page and the references in its initial HTML. Private workflows, other pages and scripts that run in the browser require separate review.',
      notices:[],
    };
  }
  throw Error('The website redirected too many times. Enter its final public page directly.');
}

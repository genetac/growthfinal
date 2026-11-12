/** Static document observations only. Never executes markup or provider scripts. */
export type WebsitePageCheck={id:string;label:string;state:'pass'|'fail'|'not-checked';detail:string;modules:string[];source:string};
export type WebsitePageStructure={title:string;description:string;language:string;headings:Array<{level:number;text:string}>;navigation:Array<{label:string;url:string}>;wordCount:number};
export type WebsitePageReview={source:string;checks:WebsitePageCheck[];links:string[];counts:{images:number;missingAlt:number;forms:number;headings:number};structure?:WebsitePageStructure};

/** Text-only preview data: never return executable markup or remote assets. */
export function websitePlainText(value:string,max=240){
  const text=value.replace(/<[^>]*>/g,' ').replace(/&#(x[0-9a-f]+|[0-9]+);/gi,(_,code:string)=>{
    const n=code[0].toLowerCase()==='x'?parseInt(code.slice(1),16):parseInt(code,10);
    return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';
  }).replace(/&(amp|lt|gt|quot|apos|nbsp);/gi,(_,name:string)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}[name.toLowerCase()]!));
  return text.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
}

export function inspectWebsiteMarkup(markup:string,source:string,base:string):WebsitePageReview {
  const html=markup.replace(/<!--[\s\S]*?(?:-->|$)/g,'').replace(/<(script|style|template|noscript|textarea)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,'');
  const tags=[...html.matchAll(/<([a-z][a-z0-9:-]*)\b((?:[^<>"']|"[^"]*"|'[^']*')*)>/gi)].map(match=>{
    const attrs:Record<string,string>={};
    for(const a of match[2].matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)){
      const key=a[1].toLowerCase();if(!Object.hasOwn(attrs,key))attrs[key]=a[2]??a[3]??a[4]??'';
    }
    return {tag:match[1].toLowerCase(),attrs};
  });
  const meta=(name:string)=>tags.find(t=>t.tag==='meta'&&t.attrs.name?.toLowerCase()===name)?.attrs.content?.trim()||'';
  const title=html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1].replace(/<[^>]*>/g,'').trim()||'';
  const headings=tags.filter(t=>t.tag==='h1').length,images=tags.filter(t=>t.tag==='img'),forms=tags.filter(t=>t.tag==='form');
  const missingAlt=images.filter(t=>!Object.hasOwn(t.attrs,'alt')).length;
  const links=tags.filter(t=>t.tag==='a').flatMap(t=>{
    try{const url=new URL(t.attrs.href||'',base);return t.attrs.href&&url.origin===new URL(base).origin&&!url.search&&!url.hash&&['https:','http:'].includes(url.protocol)?[url.href]:[];}catch{return [];}
  });
  const checks:WebsitePageCheck[]=[];
  const check=(id:string,label:string,pass:boolean,detail:string,modules=['website','local-seo'],applicable=true)=>checks.push({id,label,state:applicable?(pass?'pass':'fail'):'not-checked',detail,modules,source});
  check('title','Page title',Boolean(title),title?'A non-empty page title is present.':'No non-empty page title was found.');
  check('description','Search description',Boolean(meta('description')),meta('description')?'A meta description is present.':'Add a page-specific search description.');
  check('canonical','Canonical URL',tags.some(t=>t.tag==='link'&&t.attrs.rel?.toLowerCase().split(/\s+/).includes('canonical')&&/^https?:\/\//i.test(t.attrs.href||'')),'Check that the canonical points to the approved public page. Presence does not verify its destination.');
  check('heading','Main heading',headings===1,`${headings} H1 headings found. Review the main page topic and heading hierarchy.`,['website','content-program']);
  check('viewport','Mobile viewport',/width\s*=\s*device-width/i.test(meta('viewport')),'A device-width viewport supports responsive layouts. Visual mobile checks remain necessary.',['website','accessibility']);
  check('language','Document language',tags.some(t=>t.tag==='html'&&Boolean(t.attrs.lang?.trim())),'Set the document language for assistive tools and language handling.',['website','accessibility']);
  check('image-alt','Image text alternatives',missingAlt===0,`${images.length} images found; ${missingAlt} omit an alt attribute. Review meaningful text and decorative images manually.`,['accessibility'],images.length>0);
  check('indexability','Page indexing directive',!/(?:^|[\s,])(noindex|none)(?:$|[\s,])/i.test(meta('robots')),'Checks this page’s robots meta only. Staging may intentionally use noindex; robots.txt and actual search indexing need separate checks.');
  check('structured-data','Structured data reference',/<script\b[^>]*type\s*=\s*["']application\/ld\+json["']/i.test(markup.replace(/<!--[\s\S]*?(?:-->|$)/g,'')),'JSON-LD presence only; business facts and schema validity require review.',['local-seo']);
  const outline=[...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi)].slice(0,20).map(row=>({level:Number(row[1]),text:websitePlainText(row[2])})).filter(row=>row.text);
  const navigation=[...html.matchAll(/<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a\s*>/gi)].flatMap(row=>{
    try{const url=new URL(row[1]??row[2],base),label=websitePlainText(row[3],80);return label&&links.includes(url.href)?[{label,url:url.href}]:[];}catch{return [];}
  }).filter((row,index,all)=>all.findIndex(item=>item.url===row.url)===index).slice(0,20);
  const text=websitePlainText(html.replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/gi,''),512*1024);
  const structure={title:websitePlainText(title),description:websitePlainText(meta('description'),400),language:tags.find(t=>t.tag==='html')?.attrs.lang?.slice(0,35)||'',headings:outline,navigation,wordCount:text?text.split(/\s+/u).length:0};
  return {source,checks,links:[...new Set(links)],counts:{images:images.length,missingAlt,forms:forms.length,headings},structure};
}

export function summarizeWebsiteChecks(pages:WebsitePageReview[]) {
  const checks=pages.flatMap(page=>page.checks),checked=checks.filter(check=>check.state!=='not-checked'),passed=checked.filter(check=>check.state==='pass').length;
  return {score:checked.length?Math.round(100*passed/checked.length):null,passed,failed:checked.length-passed,checked:checked.length,pages:pages.length,
    label:'Provisional website checks',method:'Equal-weight static checks: passed ÷ checked × 100. Repeated pages count separately. This is not a ranking, traffic, revenue, performance or full accessibility score.'};
}

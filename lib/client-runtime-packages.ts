/** Client delivery targets run separately from Growth OS's Worker runtime. */
export const clientDeliveryTargets=['node-app','getspace-php','render-demo'] as const;
export type ClientDeliveryTarget=typeof clientDeliveryTargets[number];
export const clientSourceRelease='1.12.0-rc.15';
export const clientRuntimePackages=[
  {id:'node-app' as const,runtime:'node' as const,short:'NODE',title:'Node.js application',eyebrow:'DYNAMIC WEBSITE',description:'The full Next.js site, visual editor and Node backend. A separate application for one client.',file:'/client-kits/Alma-Chaab-Node-v1.12.0-rc.15-growth4.zip',features:['Visual CMS & responsive styles','Orders, accounts & loyalty for any business type','Optional payment & sign-in adapters'],requirements:'Node 24 · SQLite · persistent uploads',hosting:'Node-capable server with durable storage',note:'Provider setup and acceptance tests remain required. In-process events and rate limits need shared infrastructure for multiple instances.'},
  {id:'getspace-php' as const,runtime:'php' as const,short:'PHP',title:'Getspace / PHP hosting',eyebrow:'SHARED HOSTING',description:'Prebuilt public pages with the same PHP admin, CMS and restaurant workflows. No Node server on the host.',file:'/client-kits/Alma-Chaab-Getspace-v1.12.0-rc.15-growth3.zip',features:['Latest admin & visual CMS','Orders, accounts & loyalty','Kitchen polling updates'],requirements:'PHP 8.2+ · SQLite · Apache rewrite',hosting:'Compatible PHP shared hosting',note:'Keep the private application outside public_html. Payments, social sign-in and automatic Google rating refresh need new PHP adapters. Static-page rebuild must be configured.'},
  {id:'render-demo' as const,runtime:'php' as const,short:'▧',title:'Render / Docker preview',eyebrow:'CLIENT DEMONSTRATION',description:'The PHP website packaged with Apache in Docker. Show the real site and admin on a separate preview host.',file:'/client-kits/Alma-Chaab-Render-Docker-v1.12.0-rc.15-growth3.zip',features:['Dockerfile & health checks','Render preview / persistent blueprints','Docker Compose & a named data volume'],requirements:'Docker host · private secrets · storage choice',hosting:'Render, a Docker VPS or a compatible container host',note:'Free Render preview data is temporary. Use durable storage and backups for client operations. Other hosts require their own volume, HTTPS and secret configuration.'},
];
export function defaultDeliveryTarget(runtime:'node'|'php'):ClientDeliveryTarget{return runtime==='node'?'node-app':'getspace-php';}
export function clientRuntimePackage(target:ClientDeliveryTarget){const row=clientRuntimePackages.find(row=>row.id===target);if(!row)throw Error('Choose a supported delivery package.');return row;}
export function validateDeliveryTarget(value:unknown,runtime:'node'|'php'):ClientDeliveryTarget{
  if(!clientDeliveryTargets.includes(value as ClientDeliveryTarget))throw Error('Choose a supported delivery package.');
  const target=value as ClientDeliveryTarget;if(clientRuntimePackage(target).runtime!==runtime)throw Error('The selected delivery package must match the backend runtime.');return target;
}
export function validatePreviewOrigin(value:unknown):string{
  if(typeof value!=='string'||value.length>500)throw Error('Use a short preview origin.');if(!value.trim())return '';
  let url:URL;try{url=new URL(value.trim());}catch{throw Error('Use an HTTPS preview origin or local HTTP.');}
  if(!['https:','http:'].includes(url.protocol)||url.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('Use an HTTPS origin (or local HTTP), without a path, password or query.');return url.origin;
}

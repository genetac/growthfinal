import './alias-loader.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { createD1Shim } from './d1-shim.mjs';
import { configureTestDb } from './stub-db.mjs';

registerHooks({resolve(specifier,context,next){return next(specifier==='next/server'?'next/server.js':specifier,context);}});
export async function dossierWorkspaceFixture() {
  const shim=createD1Shim({enforceD1Limits:true});
  for(const file of readdirSync(new URL('../../drizzle/',import.meta.url)).filter(file=>file.endsWith('.sql')).sort())shim.exec(readFileSync(new URL('../../drizzle/'+file,import.meta.url),'utf8'));
  configureTestDb(shim);
  const owner='workspace-ui-fixture@growth-os.local';process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner;process.env.GROWTH_OS_REQUIRE_AUTH='false';
  delete process.env.GROWTH_OS_COLLECTOR_URL;delete process.env.GROWTH_OS_COLLECTOR_TOKEN;delete process.env.GOOGLE_PLACES_API_KEY;
  const flow=await import('../../lib/research-requests.ts'),route=await import('../../app/api/unified-dossier/route.ts');
  await flow.createResearchRequest(owner,owner,{id:'workspace-ui-area',mode:'market',category:'Restaurants',city:'Fixture City',country:'Lithuania'});
  const observed=(name,key,rating,reviewCount)=>({name,category:'Restaurant',address:'Fixture Road '+key,city:'Fixture City',country:'Lithuania',phone:'+37060000000',mapsUrl:'https://www.google.com/maps/place/ui-fixture-'+key,rating,reviewCount,observedAt:'2026-10-22T08:00:00.000Z'});
  let area=await flow.captureResearchCandidates(owner,owner,'workspace-ui-area',[
    {...observed('Harbor Table','subject',4.5,40),website:'https://workspace-fixture.example/'},
    observed('Harbor Table','other-branch',4.9,120),observed('Garden Kitchen','garden',3.8,22),observed('Corner Café','corner',null,null),
  ]);
  const subject=area.candidates.find(row=>row.observation.website);
  area=await flow.confirmResearchCandidate(owner,owner,area.id,subject.id,area.revision);
  const requestId=area.candidates.find(row=>row.id===subject.id).researchRequestId;
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async input=>{
    const url=String(input);if(new URL(url).hostname!=='workspace-fixture.example')throw Error('Unexpected live network call in UI fixture: '+url);
    const type=url.endsWith('/robots.txt')?'text/plain':url.endsWith('.xml')?'application/xml':'text/html';
    const body=type==='text/plain'?'User-agent: *\nAllow: /':type==='application/xml'?'<urlset/>':'<!doctype html><html lang="en"><head><title>Harbor Table · controlled test source</title><meta name="viewport" content="width=device-width"><meta name="description" content="Synthetic restaurant fixture"><link rel="canonical" href="https://workspace-fixture.example/"></head><body><h1>Harbor Table</h1><h2>Restaurant menu and bookings</h2><a href="tel:+37060000000">Call</a><a href="mailto:hello@workspace-fixture.example">Contact</a></body></html>';
    return new Response(body,{headers:{'content-type':type}});
  };
  try{await flow.processResearchJob(owner,requestId);}finally{globalThis.fetch=originalFetch;}
  const response=await route.GET(new Request('http://localhost/api/unified-dossier?businessId='+encodeURIComponent(subject.id)));
  const data=await response.json();if(response.status!==200)throw Error(JSON.stringify(data));
  return {data,shim,counts:()=>['scans','research_jobs','analysis_artifacts'].map(table=>shim.sqlite.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n)};
}

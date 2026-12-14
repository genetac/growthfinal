/**
 * Fixtures for the lead finder pair: two workspaces on the full migration chain, one confirmed business the
 * finder must flag as a possible duplicate, a recorded Overpass answer (a controlled fixture, not live data)
 * and fake fetch functions, so no test touches the network.
 */
import {migratedD1,testBindings} from '../../helpers/migrated-d1.mjs';
import {getTestDb} from '../../helpers/stub-db.mjs';

export const lf=await import('../../../lib/lead-finder.ts');
export const robots=await import('../../../lib/lead-finder-robots.ts');
export const csv=await import('../../../lib/lead-finder-csv.ts');
export const types=await import('../../../lib/lead-finder-types.ts');
export const identity=await import('../../../lib/discovery-identity.ts');
export const {persistDiscoveryCandidates}=await import('../../../lib/discovery-persistence.ts');
export {testBindings};

export const STAMP='2026-12-10T09:00:00.000Z';

export function freshDb(){
  const shim=migratedD1();
  const sql=shim.sqlite;
  for(const [id,owner] of [['ws-alpha','owner@alpha.test'],['ws-beta','owner@beta.test']])
    sql.prepare('INSERT INTO workspaces (id,owner_email,name,created_at,updated_at) VALUES (?,?,?,?,?)').run(id,owner,'Workspace '+id,STAMP,STAMP);
  sql.prepare("INSERT INTO businesses (id,workspace_id,name,category,city,country,phone,website,primary_goal,status,created_at,updated_at) VALUES ('biz_existing','ws-alpha','Senoji Kibininė','Restaurant','Vilnius','Lithuania','+370 5 212 3456','','grow','active',?,?)").run(STAMP,STAMP);
  return shim;
}

/** A lead finder context with a movable clock and recorded sleeps. */
export function ctxFor(shim,workspaceId='ws-alpha',fetch=undefined){
  let clock=new Date(STAMP).getTime();
  const sleeps=[];
  return {db:shim,workspaceId,actor:'owner@'+workspaceId+'.test',now:()=>new Date(clock),fetch,sleep:async ms=>{sleeps.push(ms);},endpoint:'https://overpass.example/api/interpreter',
    sleeps,advance(ms){clock+=ms;}};
}

export const persistInto=shim=>candidates=>persistDiscoveryCandidates(getTestDb(),'ws-alpha',{},candidates);

export const overpassFixture=()=>({
  version:0.6,generator:'Overpass API (recorded fixture)',
  osm3s:{timestamp_osm_base:'2026-12-10T08:55:00Z',copyright:'The data included in this document is from www.openstreetmap.org. The data is made available under ODbL.'},
  elements:[
    {type:'node',id:1001,lat:54.6812,lon:25.2875,tags:{amenity:'restaurant',name:'Senoji Kibininė',cuisine:'lithuanian;regional',phone:'+370 5 212 3456;+370 600 00000','addr:street':'Pilies g.','addr:housenumber':'7','addr:postcode':'01123','addr:city':'Vilnius',opening_hours:'Mo-Su 11:00-22:00',reservation:'no',note:'not kept'}},
    {type:'way',id:2002,center:{lat:54.6871,lon:25.2797},tags:{amenity:'restaurant',name:'Žalias Kampas',website:'zaliaskampas.example','contact:instagram':'zalias.kampas','addr:street':'Gedimino pr.','addr:housenumber':'9','addr:city':'Vilnius',email:'Info@ZaliasKampas.example'}},
    {type:'node',id:1004,lat:54.7,lon:25.3,tags:{amenity:'restaurant'}},
    {type:'node',id:1001,lat:54.6812,lon:25.2875,tags:{amenity:'restaurant',name:'Senoji Kibininė'}},
    {type:'relation',id:3003,center:{lat:54.68,lon:25.27},tags:{amenity:'restaurant',name:'=HYPERLINK("https://evil.example","Click")',website:'https://wolt.com/lt/ltu/vilnius/restaurant/x'}},
    {type:'node',id:-5,lat:1,lon:1,tags:{amenity:'restaurant',name:'Negative id'}},
    {type:'changeset',id:6,tags:{name:'Not a place'}},
  ],
});

export function overpassFetch(payload,{status=200,headers={'content-type':'application/json'}}={}){
  const calls=[];
  const fn=async(url,init)=>{calls.push({url,init});if(payload instanceof Error)throw payload;return new Response(typeof payload==='string'?payload:JSON.stringify(payload),{status,headers});};
  fn.calls=calls;
  return fn;
}

/** Routes: url -> () => Response, or an Error to throw. Unknown URLs fail like an unreachable host. */
export function siteFetch(routes){
  const calls=[];
  const fn=async url=>{calls.push(url);const route=routes[url];if(!route)throw new TypeError('fetch failed');if(route instanceof Error)throw route;return route();};
  fn.calls=calls;
  return fn;
}
export const html=(body,status=200,type='text/html; charset=utf-8')=>()=>new Response(body,{status,headers:{'content-type':type}});
export const text=(body,status=200)=>()=>new Response(body,{status,headers:{'content-type':'text/plain'}});
export const redirect=location=>()=>new Response(null,{status:301,headers:{location}});

export async function findFixture(shim,ctx,payload=overpassFixture()){
  ctx.fetch=overpassFetch(payload);
  return lf.findBusinesses(ctx,{typeId:'restaurant',area:{kind:'name',name:'Vilnius',country:'LT'},limit:200});
}

export const leadsOf=(shim,workspaceId='ws-alpha')=>shim.sqlite.prepare('SELECT * FROM lead_finder_leads WHERE workspace_id=? ORDER BY source_key').all(workspaceId);
export const leadBy=(shim,key)=>shim.sqlite.prepare('SELECT * FROM lead_finder_leads WHERE source_key=?').get(key);

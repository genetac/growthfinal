import {lf,csv,types,freshDb,ctxFor,persistInto,overpassFixture,overpassFetch,siteFetch,html,text,redirect,findFixture,leadsOf,leadBy,STAMP} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const refused=(work,pattern)=>assert.throws(work,error=>error instanceof lf.LeadFinderError&&pattern.test(error.message));
const refusedAsync=(work,pattern,status=400)=>assert.rejects(work,error=>error instanceof lf.LeadFinderError&&pattern.test(error.message)&&error.status===status);
const area={kind:'name',name:'Vilnius',country:'LT'};

test('search input is checked before any query is built, so no Overpass syntax can be injected',()=>{
  refused(()=>lf.normalizeFindInput({area}),/Choose one business type/);
  refused(()=>lf.normalizeFindInput({typeId:'restaurant',customTag:'shop',area}),/Choose one business type/);
  refused(()=>lf.normalizeFindInput({typeId:'casino',area}),/Unknown business type/);
  for(const tag of ['shop"];out;','shop=bakery"','a=b=c','shop=bak ery','1shop','shop=',"shop='x'",'amenity=restaurant](area.a);out;//'])
    assert.throws(()=>lf.normalizeFindInput({customTag:tag,area}),/OpenStreetMap tag/,tag);
  for(const name of ['V','Vil"nius','Vil\\nius','Vilnius];out;','x'.repeat(101),'Vilnius{}'])
    refused(()=>lf.normalizeFindInput({typeId:'cafe',area:{kind:'name',name}}),/Name a town or district/);
  refused(()=>lf.normalizeFindInput({typeId:'cafe',area:{kind:'name',name:'Vilnius',country:'LTU'}}),/two-letter code/);
  refused(()=>lf.normalizeFindInput({typeId:'cafe',area:{kind:'name',name:'Vilnius',country:'L1'}}),/two-letter code/);
  for(const limit of [0,1001,2.5,'x',-1]) refused(()=>lf.normalizeFindInput({typeId:'cafe',area,limit}),/whole number from 1 to 1000/);
  refused(()=>lf.normalizeFindInput({typeId:'cafe',area:{kind:'bbox',south:54.8,west:25.1,north:54.6,east:25.4}}),/south < north/);
  refused(()=>lf.normalizeFindInput({typeId:'cafe',area:{kind:'bbox',south:'a',west:25.1,north:54.6,east:25.4}}),/south < north/);
  refused(()=>lf.normalizeFindInput({typeId:'cafe',area:{kind:'bbox',south:-91,west:25.1,north:54.6,east:25.4}}),/south < north/);
  refused(()=>lf.normalizeFindInput({typeId:'cafe',area:{kind:'bbox',south:54,west:25,north:55.5,east:25.4}}),/at most 1 degree/);
  assert.equal(lf.normalizeFindInput({typeId:'cafe',area:{kind:'name',name:"Šiaulių r. (Kuršėnai)-centras"}}).area.name,"Šiaulių r. (Kuršėnai)-centras",'Lithuanian place names pass');
  assert.equal(lf.overpassEndpoint(''),'https://overpass-api.de/api/interpreter');
  for(const endpoint of ['http://overpass.example/api','https://user:pw@overpass.example/api','not a url'])
    assert.throws(()=>lf.overpassEndpoint(endpoint),error=>error.status===500,endpoint);
  for(const type of types.leadTypes)for(const [key,value] of type.selectors)
    assert.deepEqual(types.customLeadSelector(value===null?key:`${key}=${value}`),[key,value],'every catalogue selector is itself a safe tag: '+type.id);
});

test('a failed search is kept as a failed run and stores no leads',async()=>{
  const cases=[
    [overpassFetch({},{status:429}),/busy \(HTTP 429\)/],
    [overpassFetch({},{status:504}),/timed out \(HTTP 504\)/],
    [overpassFetch({},{status:500}),/returned HTTP 500/],
    [overpassFetch(null,{status:302,headers:{location:'https://elsewhere.example/'}}),/returned HTTP 302/],
    [overpassFetch('<html>not json</html>'),/not JSON/],
    [overpassFetch({remark:'runtime error: Query timed out in "query" at line 3 after 91 seconds.',elements:[]}),/could not finish this search: runtime error/],
    [overpassFetch({version:0.6}),/without elements/],
    [overpassFetch([1,2]),/something other than a search result/],
    [overpassFetch(new TypeError('getaddrinfo ENOTFOUND')),/could not be reached: getaddrinfo ENOTFOUND/],
    [overpassFetch('x'.repeat(12_000_001)),/too large/],
  ];
  for(const [fetch,pattern] of cases){
    const shim=freshDb();
    const ctx=ctxFor(shim,'ws-alpha',fetch);
    const {run}=await lf.findBusinesses(ctx,{typeId:'restaurant',area,limit:5});
    assert.equal(run.status,'failed',String(pattern));
    assert.match(run.detail,pattern);
    assert.equal(leadsOf(shim).length,0);
    const stored=shim.sqlite.prepare('SELECT status,result_count,new_count,detail FROM lead_finder_runs').all();
    assert.deepEqual(stored.map(row=>[row.status,row.result_count,row.new_count]),[['failed',0,0]]);
  }
  const shim=freshDb();
  const ctx=ctxFor(shim);
  const {run}=await findFixture(shim,ctx,{osm3s:{},elements:[]});
  assert.equal(run.status,'succeeded');
  assert.match(run.detail,/No named businesses of this type were found/);
  const many=overpassFixture();
  many.elements=Array.from({length:6},(_,index)=>({type:'node',id:index+1,lat:1,lon:1,tags:{amenity:'restaurant',name:'Place '+index}}));
  ctx.fetch=overpassFetch(many);
  const limited=await lf.findBusinesses(ctx,{typeId:'restaurant',area,limit:5});
  assert.equal(limited.run.resultCount,5);
  assert.equal(limited.run.truncated,true,'the extra element shows that more exist');
  assert.match(limited.run.detail,/more exist than the limit of 5/);
});

test('daily budgets stop a workspace from overusing the public map service and website checks',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim,'ws-alpha',overpassFetch(overpassFixture()));
  const insert=shim.sqlite.prepare("INSERT INTO lead_finder_runs (id,workspace_id,source,status,requested_by,created_at,finished_at) VALUES (?,?,'openstreetmap','succeeded','t',?,?)");
  for(let index=0;index<39;index+=1)insert.run('lfr_'+index,'ws-alpha',STAMP,STAMP);
  insert.run('lfr_yesterday','ws-alpha','2026-12-09T23:59:59.000Z','2026-12-09T23:59:59.000Z');
  insert.run('lfr_other','ws-beta',STAMP,STAMP);
  assert.equal((await lf.findBusinesses(ctx,{typeId:'restaurant',area})).run.status,'succeeded','the 40th search today is allowed');
  await refusedAsync(()=>lf.findBusinesses(ctx,{typeId:'restaurant',area}),/used today's 40 map searches/,429);
  assert.equal(ctx.fetch.calls.length,1,'a refused search sends no request');
  const beta=ctxFor(shim,'ws-beta',overpassFetch(overpassFixture()));
  assert.equal((await lf.findBusinesses(beta,{typeId:'restaurant',area})).run.status,'succeeded','budgets are per workspace');
  const lead=leadsOf(shim)[0];
  const check=shim.sqlite.prepare("INSERT INTO lead_finder_site_checks (id,workspace_id,lead_id,requested_url,state,checked_by,checked_at) VALUES (?,?,?,'https://a.example/','no-website','t',?)");
  for(let index=0;index<299;index+=1)check.run('lfc_'+index,'ws-alpha',lead.id,STAMP);
  await refusedAsync(()=>lf.checkLeadWebsites(ctx,[lead.id,leadsOf(shim)[1].id]),/1 website checks left today/,429);
  await refusedAsync(()=>lf.checkLeadWebsites(ctx,Array.from({length:9},(_,index)=>'lead_00000000-0000-0000-0000-00000000000'+index)),/at most 8/);
});

test('workspaces never see or change each other\'s leads',async()=>{
  const shim=freshDb();
  const alpha=ctxFor(shim);
  await findFixture(shim,alpha);
  const ids=leadsOf(shim).map(row=>row.id);
  const beta=ctxFor(shim,'ws-beta',siteFetch({}));
  assert.deepEqual(await lf.listLeads(beta),{leads:[],total:0,limit:100,offset:0});
  assert.deepEqual(await lf.decideLeads(beta,ids,'rejected'),{changed:0,unchanged:3});
  assert.deepEqual((await lf.promoteLeads(beta,ids,async()=>{throw new Error('must not be called');})).results.map(row=>row.status),['not-found','not-found','not-found']);
  assert.deepEqual((await lf.checkLeadWebsites(beta,ids.slice(0,2))).results.map(row=>row.state),['not-found','not-found']);
  assert.equal(beta.fetch.calls.length,0);
  assert.equal((await lf.exportLeadsCsv(beta)).trim().split('\r\n').length,1,'only the header');
  assert.equal((await lf.leadFinderOverview(beta)).runs.length,0);
  assert.deepEqual(leadsOf(shim).map(row=>row.status),['new','new','new']);
});

test('the database keeps runs and website checks unchanged and a promoted lead linked to its business',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim);
  await findFixture(shim,ctx);
  const sql=shim.sqlite;
  assert.throws(()=>sql.prepare("UPDATE lead_finder_runs SET status='failed'").run(),/append-only/);
  const way=leadBy(shim,'osm:way/2002');
  await lf.checkLeadWebsites(ctx,[leadBy(shim,'osm:node/1001').id]);
  assert.throws(()=>sql.prepare("UPDATE lead_finder_site_checks SET state='observed-working'").run(),/append-only/);
  await lf.promoteLeads(ctx,[way.id],persistInto(shim));
  for(const change of ["status='new'","business_id='biz_other'","business_id=NULL","workspace_id='ws-beta'","source_key='osm:way/1'"])
    assert.throws(()=>sql.prepare(`UPDATE lead_finder_leads SET ${change} WHERE id=?`).run(way.id),/stays linked to its business/,change);
  sql.prepare("UPDATE lead_finder_leads SET site_state='skipped' WHERE id=?").run(way.id);
  assert.throws(()=>sql.prepare("INSERT INTO lead_finder_leads (id,workspace_id,source,source_key,first_run_id,last_run_id,name,observed_at,status,created_at,updated_at) VALUES ('lead_x','ws-alpha','openstreetmap','osm:node/9','r','r','X',?,'promoted',?,?)").run(STAMP,STAMP,STAMP),/CHECK constraint failed/);
  assert.throws(()=>sql.prepare("INSERT INTO lead_finder_leads (id,workspace_id,source,source_key,first_run_id,last_run_id,name,observed_at,created_at,updated_at) VALUES ('lead_y','ws-alpha','google-places','g:1','r','r','X',?,?,?)").run(STAMP,STAMP,STAMP),/CHECK constraint failed/,'only the two licensed sources');
  assert.throws(()=>sql.prepare("INSERT INTO lead_finder_leads (id,workspace_id,source,source_key,first_run_id,last_run_id,name,observed_at,created_at,updated_at) VALUES ('lead_z','ws-alpha','openstreetmap','osm:way/2002','r','r','X',?,?,?)").run(STAMP,STAMP,STAMP),/UNIQUE constraint failed/);
});

test('decisions and promotion refuse bad selections and never undo a promotion',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim);
  await findFixture(shim,ctx);
  const [first,second,third]=leadsOf(shim);
  await refusedAsync(()=>lf.decideLeads(ctx,[first.id],'promoted'),/shortlisted, rejected or new/);
  await refusedAsync(()=>lf.decideLeads(ctx,[],'rejected'),/Select at least one/);
  await refusedAsync(()=>lf.decideLeads(ctx,['lead_1; DROP TABLE x'],'rejected'),/not valid/);
  await refusedAsync(()=>lf.decideLeads(ctx,'lead_00000000',  'rejected'),/Select at least one/);
  await refusedAsync(()=>lf.decideLeads(ctx,Array.from({length:501},(_,index)=>'lead_0000000'+String(index).padStart(4,'0')),'rejected'),/at most 500/);
  await refusedAsync(()=>lf.promoteLeads(ctx,Array.from({length:101},(_,index)=>'lead_0000000'+String(index).padStart(4,'0')),persistInto(shim)),/at most 100/);
  await lf.decideLeads(ctx,[first.id],'rejected');
  const failing=async candidates=>({acknowledgements:candidates.map(()=>({key:'k',status:'failed',error:'Candidate persistence failed.'}))});
  const {results}=await lf.promoteLeads(ctx,[first.id,second.id],failing);
  assert.deepEqual(results.map(row=>[row.leadId,row.status]).sort(),[[first.id,'rejected'],[second.id,'failed']].sort());
  assert.match(results.find(row=>row.leadId===first.id).error,/back to new/);
  assert.equal(leadBy(shim,second.source_key).status,'new','a failed hand-off leaves the lead as it was');
  await lf.promoteLeads(ctx,[third.id],persistInto(shim));
  assert.deepEqual(await lf.decideLeads(ctx,[third.id,second.id],'rejected'),{changed:1,unchanged:1},'a promoted lead keeps its status');
  assert.equal(leadBy(shim,third.source_key).status,'promoted');
  await refusedAsync(()=>lf.listLeads(ctx,{status:'deleted'}),/Unknown lead status/);
  await refusedAsync(()=>lf.listLeads(ctx,{website:'maybe'}),/Unknown website filter/);
  assert.equal((await lf.listLeads(ctx,{search:'%'})).total,0,'LIKE wildcards in a search are literal');
  for(const query of ['žalias','ZALIAS kampas','Žalias','gedimino'])
    assert.equal((await lf.listLeads(ctx,{search:query})).total,1,'search ignores case and accents, also for Lithuanian letters: '+query);
  assert.equal(lf.searchFold('Łódź  Straße Ærø'),'lodz strasse aero');
  assert.equal((await lf.listLeads(ctx,{limit:5000})).limit,500);
});

test('website checks stop at robots.txt problems, private addresses, other sites and long crawl delays',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim);
  const list='name,website\nRobots error,https://robots-error.example\nRobots down,https://robots-down.example\nNo robots,https://no-robots.example\nOur group,https://our-group.example\nSlow,https://slow.example\nMoves,https://moves.example\nPrivate jump,https://private-jump.example\nNot html,https://pdf.example\n';
  await lf.importLeadList(ctx,{csv:list,listName:'Checks'});
  const unsafe='name,website\nLoopback,http://127.0.0.1/admin\nIntranet,https://intranet.local/\nPort,https://port.example:8443/\nIPv6,http://[::1]/\nRouter,http://router.lan/\n';
  await lf.importLeadList(ctx,{csv:unsafe,listName:'Unsafe'});
  const id=name=>shim.sqlite.prepare('SELECT id FROM lead_finder_leads WHERE name=?').get(name).id;
  ctx.fetch=siteFetch({
    'https://robots-error.example/robots.txt':text('oops',503),
    'https://robots-down.example/robots.txt':new TypeError('fetch failed'),
    'https://no-robots.example/robots.txt':text('missing',404),
    'https://no-robots.example/':html('<title>Fine</title>'),
    'https://our-group.example/robots.txt':text('User-agent: *\nAllow: /\n\nUser-agent: GrowthOS-LeadFinder\nDisallow: /\n'),
    'https://slow.example/robots.txt':text('User-agent: *\nCrawl-delay: 30\n'),
    'https://moves.example/robots.txt':text(''),
    'https://moves.example/':redirect('https://www.other-site.example/'),
    'https://private-jump.example/robots.txt':text(''),
    'https://private-jump.example/':redirect('http://10.0.0.1/'),
    'https://pdf.example/robots.txt':text(''),
    'https://pdf.example/':html('%PDF-1.7',200,'application/pdf'),
  });
  const run=async names=>(await lf.checkLeadWebsites(ctx,names.map(id))).results.map(row=>[row.state,row.detail]);
  const first=await run(['Robots error','Robots down','No robots','Our group']);
  assert.deepEqual(first.map(row=>row[0]),['robots-disallowed','observed-unreachable','observed-working','robots-disallowed']);
  assert.match(first[0][1],/robots\.txt answered HTTP 503; read as "do not crawl"/);
  assert.match(first[3][1],/does not allow the home page \(Disallow: \/\)/);
  const second=await run(['Slow','Moves','Private jump','Not html']);
  assert.deepEqual(second.map(row=>row[0]),['skipped','skipped','skipped','observed-error']);
  assert.match(second[0][1],/asks for 30 s between requests/);
  assert.match(second[1][1],/another site \(www\.other-site\.example\); it was not followed/);
  assert.match(second[2][1],/not a public website/);
  assert.match(second[3][1],/not HTML \(application\/pdf\)/);
  const third=await run(['Loopback','Intranet','Port','IPv6','Router']);
  assert.deepEqual(third.map(row=>row[0]),['skipped','skipped','skipped','skipped','skipped']);
  for(const row of third)assert.match(row[1],/Only public internet websites can be checked/);
  const fetched=ctx.fetch.calls;
  for(const forbidden of ['https://robots-error.example/','https://robots-down.example/','https://our-group.example/','https://slow.example/','https://www.other-site.example/','http://10.0.0.1/'])
    assert.ok(!fetched.includes(forbidden),'never fetched: '+forbidden);
  assert.ok(!fetched.some(url=>/127\.0\.0\.1|intranet|port\.example|::1|router\.lan/.test(url)),'no request to a private address');
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM lead_finder_site_checks').get().n,13,'every attempt leaves a receipt');
});

test('owner lists are bounded and must have a name column',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim);
  await refusedAsync(()=>lf.importLeadList(ctx,{csv:'address,city\nA,B\n'}),/needs a name column/);
  await refusedAsync(()=>lf.importLeadList(ctx,{csv:'name\n'}),/header row and at least one business/);
  await refusedAsync(()=>lf.importLeadList(ctx,{csv:'  '}),/Paste the list/);
  await refusedAsync(()=>lf.importLeadList(ctx,{csv:'name\n"open'}),/unterminated quoted value/);
  await refusedAsync(()=>lf.importLeadList(ctx,{csv:'name\n'+'x'.repeat(1_000_001)}),/larger than 1 MB/);
  await refusedAsync(()=>lf.importLeadList(ctx,{csv:'name\n'+Array.from({length:5002},(_,index)=>'B'+index).join('\n')}),/more than 5000 rows/);
  await refusedAsync(()=>lf.importLeadList(ctx,{csv:'name\nA\n',country:'Lietuva'}),/two-letter code/);
  await refusedAsync(()=>lf.importLeadList(ctx,{csv:'name\nA\n',typeId:'casino'}),/Unknown business type/);
  assert.throws(()=>csv.parseCsv(Array.from({length:61},(_,index)=>'c'+index).join(',')+'\n'),/more than 60 columns/);
  assert.equal(leadsOf(shim).length,0);
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM lead_finder_runs').get().n,0,'a refused list leaves no run');
  const {run}=await lf.importLeadList(ctx,{csv:'name,phone\nA,=1+1\nB,+370 600 00002\n'});
  assert.equal(run.resultCount,2);
  assert.equal(leadsOf(shim).find(row=>row.name==='A').phone,'=1+1','stored as observed');
  assert.ok((await lf.exportLeadsCsv(ctx)).includes(",'=1+1,"),'but neutralised in the export');
});

test('the HTTP route refuses cross-site posts, wrong content types, oversized bodies and unknown actions',async()=>{
  freshDb();
  const {GET,POST}=await import('../../../app/api/lead-finder/route.ts');
  const post=(body,headers={'content-type':'application/json'})=>POST(new Request('http://localhost/api/lead-finder',{method:'POST',headers,body}));
  const crossSite=await post(JSON.stringify({action:'decide',ids:['lead_00000000'],decision:'rejected'}),{'content-type':'application/json',origin:'https://evil.example'});
  assert.equal(crossSite.status,403);
  assert.equal((await post('{}',{'content-type':'text/plain'})).status,415);
  assert.equal((await post('x'.repeat(1_500_001))).status,413);
  assert.equal((await post('{not json')).status,400);
  const unknown=await post(JSON.stringify({action:'delete-everything'}));
  assert.equal(unknown.status,400);
  assert.deepEqual(await unknown.json(),{error:'Unknown lead finder action.'});
  assert.equal((await GET(new Request('http://localhost/api/lead-finder?view=leads&status=deleted'))).status,400);
  const hosted=await GET(new Request('https://growth.example/api/lead-finder'));
  assert.ok([400,401,403].includes(hosted.status),'a non-local request without identity is refused: '+hosted.status);
  const helper=readFileSync(new URL('../../../lib/lead-finder-http.ts',import.meta.url),'utf8');
  assert.match(helper,/access\.businessIds !== null\) throw new LeadFinderError\("Finding businesses works across the whole workspace/,'members limited to some businesses are refused');
});

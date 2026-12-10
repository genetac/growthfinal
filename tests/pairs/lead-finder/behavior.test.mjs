import {lf,robots,csv,types,identity,freshDb,ctxFor,persistInto,overpassFixture,overpassFetch,siteFetch,html,text,findFixture,leadsOf,leadBy,STAMP} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

test('builds a bounded Overpass query for a type in a named area, with the country as a second area filter',()=>{
  const input=lf.normalizeFindInput({typeId:'bar',area:{kind:'name',name:'Vilnius',country:'lt'},limit:50});
  assert.deepEqual(input,{typeId:'bar',customTag:'',area:{kind:'name',name:'Vilnius',country:'LT'},limit:50});
  assert.equal(lf.buildOverpassQuery(input),[
    '[out:json][timeout:90];',
    'area["name"="Vilnius"]["boundary"="administrative"]->.searchArea;',
    'area["ISO3166-1"="LT"]["admin_level"="2"]->.countryArea;',
    '(',
    '  nwr["amenity"="bar"]["name"](area.searchArea)(area.countryArea);',
    '  nwr["amenity"="pub"]["name"](area.searchArea)(area.countryArea);',
    ');',
    'out tags center 51;',
  ].join('\n'));
  const box=lf.buildOverpassQuery(lf.normalizeFindInput({customTag:'Craft=Upholsterer',area:{kind:'bbox',south:'54.6',west:25.1,north:54.8,east:25.4}}));
  assert.match(box,/nwr\["craft"="upholsterer"\]\["name"\]\(54\.600000,25\.100000,54\.800000,25\.400000\);/);
  assert.match(box,/out tags center 201;/,'the default limit is 200, asked as 201 to detect more');
  assert.match(lf.buildOverpassQuery(lf.normalizeFindInput({customTag:'shop',area:{kind:'name',name:'Kaunas'}})),/nwr\["shop"\]\["name"\]\(area\.searchArea\);/);
  assert.ok(types.leadTypes.length>=40 && new Set(types.leadTypes.map(type=>type.id)).size===types.leadTypes.length,'type ids are unique');
});

test('a map search stores each named place once, with its source, licence and observation time',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim);
  const payload=overpassFixture();
  const {run}=await findFixture(shim,ctx,payload);
  assert.equal(run.status,'succeeded');
  assert.equal(run.resultCount,3,'one unnamed node, one repeated element, a negative id and a changeset are skipped');
  assert.equal(run.newCount,3);
  assert.equal(run.truncated,false);
  assert.equal(run.detail,'3 businesses with a name found.');
  assert.equal(run.responseSha256,createHash('sha256').update(JSON.stringify(payload)).digest('hex'));
  const [call]=ctx.fetch.calls;
  assert.equal(call.url,'https://overpass.example/api/interpreter');
  assert.equal(call.init.method,'POST');
  assert.equal(call.init.redirect,'manual');
  assert.equal(call.init.headers['user-agent'],'GrowthOS-LeadFinder/1.0');
  assert.equal(decodeURIComponent(call.init.body.slice(5)),lf.buildOverpassQuery(lf.normalizeFindInput({typeId:'restaurant',area:{kind:'name',name:'Vilnius',country:'LT'}})));

  const old=leadBy(shim,'osm:node/1001');
  assert.equal(old.source_url,'https://www.openstreetmap.org/node/1001');
  assert.equal(old.license,'ODbL-1.0');
  assert.equal(old.attribution,'© OpenStreetMap contributors');
  assert.equal(old.observed_at,'2026-12-10T08:55:00.000Z','the observation time is the map data time, not the request time');
  assert.equal(old.address,'Pilies g. 7, 01123 Vilnius');
  assert.equal(old.phone,'+370 5 212 3456','the first of several numbers');
  assert.equal(old.category,'Restaurants · amenity=restaurant · cuisine lithuanian, regional');
  assert.equal(old.duplicate_business_id,'biz_existing');
  assert.equal(old.duplicate_reason,'Possible duplicate: same phone number');
  assert.equal(JSON.parse(old.tags_json).note,undefined,'only listed tags are kept');
  assert.equal(old.status,'new');
  assert.equal(old.first_run_id,run.id);

  const way=leadBy(shim,'osm:way/2002');
  assert.equal(way.website,'https://zaliaskampas.example/');
  assert.equal(way.email,'info@zaliaskampas.example');
  assert.deepEqual(JSON.parse(way.links_json).map(link=>[link.kind,link.url]),[['social-profile','https://www.instagram.com/zalias.kampas']]);
  assert.deepEqual([way.lat,way.lon],[54.6871,25.2797],'ways use their centre');
  const relation=leadBy(shim,'osm:relation/3003');
  assert.equal(relation.website,'','an ordering platform is not the business website');
  assert.equal(JSON.parse(relation.links_json)[0].kind,'ordering-platform');

  const stored=shim.sqlite.prepare('SELECT * FROM lead_finder_runs').get();
  assert.equal(stored.query_text,decodeURIComponent(call.init.body.slice(5)));
  assert.equal(stored.source_timestamp,'2026-12-10T08:55:00.000Z');
  assert.equal(stored.requested_by,'owner@ws-alpha.test');
});

test('repeating a search updates the same leads, keeps decisions and resets a website check when the website changed',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim);
  await findFixture(shim,ctx);
  const first=leadBy(shim,'osm:node/1001'), way=leadBy(shim,'osm:way/2002');
  assert.deepEqual(await lf.decideLeads(ctx,[first.id],'shortlisted'),{changed:1,unchanged:0});
  ctx.fetch=siteFetch({'https://zaliaskampas.example/robots.txt':text('',404),'https://zaliaskampas.example/':html('<html><title>Žalias</title></html>')});
  await lf.checkLeadWebsites(ctx,[way.id]);
  assert.equal(leadBy(shim,'osm:way/2002').site_state,'observed-working');
  ctx.advance(3600_000);
  const changed=overpassFixture();
  changed.elements[1].tags.website='https://kampas.example';
  const {run}=await findFixture(shim,ctx,changed);
  assert.equal(run.newCount,0);
  assert.equal(run.resultCount,3);
  assert.equal(leadsOf(shim).length,3,'no second copy of any place');
  const again=leadBy(shim,'osm:node/1001');
  assert.equal(again.id,first.id);
  assert.equal(again.status,'shortlisted','the operator decision survives a new search');
  assert.equal(again.first_run_id,first.first_run_id);
  assert.equal(again.last_run_id,run.id);
  const moved=leadBy(shim,'osm:way/2002');
  assert.equal(moved.website,'https://kampas.example/');
  assert.equal(moved.site_state,'not-checked','a new website needs a new check');
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM lead_finder_runs').get().n,2);
});

test('fit suggestions are inferred from the type and what was observed, and say why',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim);
  await findFixture(shim,ctx);
  const {leads}=await lf.listLeads(ctx);
  const byKey=Object.fromEntries(leads.map(lead=>[lead.sourceKey,lead]));
  const kibinine=byKey['osm:node/1001'].fit;
  assert.equal(kibinine.inferred,true);
  assert.equal(kibinine.industry,'restaurant');
  assert.deepEqual(kibinine.suggestions.map(row=>row.solution),['website','table-reservations','pickup-delivery','restaurant-menu','voice-receptionist','email-marketing']);
  assert.equal(kibinine.suggestions[0].reason,'No website is listed on the map');
  const wolt=byKey['osm:relation/3003'].fit.suggestions.map(row=>row.solution);
  assert.ok(!wolt.includes('pickup-delivery'),'a listed ordering platform counts as online ordering');
  assert.ok(!wolt.includes('voice-receptionist'),'no phone, no call answering suggestion');
  assert.equal(byKey['osm:way/2002'].fit.suggestions[0].solution,'table-reservations','a listed website is not suggested again');
});

test('a website check reads robots.txt first, waits politely and records what the home page shows',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim);
  await findFixture(shim,ctx);
  const way=leadBy(shim,'osm:way/2002');
  const page='<!doctype html><html lang="lt"><head><title>Žalias Kampas &amp; Co</title><meta name="viewport" content="width=device-width"><meta name="description" content="Restoranas"><script type="application/ld+json">{}</script></head>'
    +'<body><a href="/meniu">Meniu</a><a href="https://wolt.com/lt/ltu/vilnius/restaurant/zalias">Užsakyk</a><a href="tel:+37060000000">Skambinti</a><p>Rezervuokite staliuką</p></body></html>';
  ctx.fetch=siteFetch({'https://zaliaskampas.example/robots.txt':text('User-agent: *\nDisallow: /admin\nCrawl-delay: 2\n'),'https://zaliaskampas.example/':html(page)});
  const {results}=await lf.checkLeadWebsites(ctx,[way.id]);
  assert.deepEqual(results,[{leadId:way.id,state:'observed-working',detail:'Home page read.'}]);
  assert.deepEqual(ctx.fetch.calls,['https://zaliaskampas.example/robots.txt','https://zaliaskampas.example/'],'robots.txt before the page, nothing else');
  assert.deepEqual(ctx.sleeps,[2000],'the crawl delay is honoured');
  const lead=(await lf.listLeads(ctx)).leads.find(row=>row.id===way.id);
  assert.equal(lead.siteState,'observed-working');
  assert.equal(lead.site.title,'Žalias Kampas & Co');
  assert.equal(lead.site.language,'lt');
  for(const fact of ['https','mobileViewport','metaDescription','structuredData','phoneLink','menuSignal','bookingSignal','orderingSignal'])assert.equal(lead.site[fact],true,fact);
  assert.equal(lead.site.emailLink,false);
  assert.deepEqual(lead.fit.suggestions.map(row=>row.solution).filter(id=>['table-reservations','pickup-delivery','restaurant-menu','website'].includes(id)),[],'what was seen removes those suggestions');
  const receipt=shim.sqlite.prepare('SELECT * FROM lead_finder_site_checks').get();
  assert.equal(receipt.robots_status,200);
  assert.equal(receipt.robots_rule,'no matching rule');
  assert.equal(receipt.page_status,200);
  assert.equal(receipt.content_sha256,createHash('sha256').update(page).digest('hex'));
  assert.equal(receipt.checked_by,'owner@ws-alpha.test');
  const none=leadBy(shim,'osm:node/1001');
  assert.deepEqual((await lf.checkLeadWebsites(ctx,[none.id])).results[0].state,'no-website');
  assert.equal(ctx.fetch.calls.length,2,'a lead without a website costs no request');
});

test('robots.txt follows RFC 9309: own group first, longest rule wins, Allow wins a tie, wildcards and end anchors',()=>{
  const file=['User-agent: *','Disallow: /','Allow: /menu','','User-agent: OtherBot','Disallow:','','User-agent: GrowthOS-LeadFinder','Disallow: /private','Allow: /private/menu$','Disallow: /*.pdf$','Crawl-delay: 3'].join('\n');
  const verdict=(url,agent='GrowthOS-LeadFinder')=>robots.robotsVerdict(file,agent,url);
  assert.deepEqual(verdict('https://a.example/'),{allowed:true,rule:'no matching rule',crawlDelay:3},'our own group replaces the * group');
  assert.equal(verdict('https://a.example/private/x').allowed,false);
  assert.equal(verdict('https://a.example/private/menu').allowed,true,'the longer Allow wins');
  assert.equal(verdict('https://a.example/private/menu/x').allowed,false,'$ anchors the end');
  assert.equal(verdict('https://a.example/files/a.pdf').allowed,false);
  assert.equal(verdict('https://a.example/files/a.pdf?x=1').allowed,true);
  assert.equal(verdict('https://a.example/','SomeoneElse').allowed,false,'other agents fall back to *');
  assert.equal(verdict('https://a.example/menu','SomeoneElse').allowed,true);
  assert.equal(robots.robotsVerdict('User-agent: *\nAllow: /a\nDisallow: /a\n','x','https://a.example/a').allowed,true,'Allow wins a tie');
  assert.equal(robots.robotsVerdict('','x','https://a.example/').allowed,true,'an empty file allows everything');
});

test('an owner list with Lithuanian headers, semicolons and quotes becomes leads with owner-supplied provenance',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim);
  const list='﻿Pavadinimas;Adresas;Miestas;Telefonas;El. paštas;Svetainė\r\n"Baldų dirbtuvė ""Ąžuolas""";Kalvarijų g. 1;Vilnius;+370 600 00001;Info@Azuolas.example;azuolas.example\r\nKitas;;Kaunas;;;\r\n;Be pavadinimo g. 2;;;;\r\n;;;;;\r\n';
  const {run,skipped}=await lf.importLeadList(ctx,{csv:list,listName:'Dirbtuvės',typeId:'carpenter',country:'lt'});
  assert.equal(run.source,'owner-list');
  assert.equal(run.resultCount,2);
  assert.deepEqual(skipped,[{row:4,reason:'no name'}]);
  assert.equal(run.detail,'2 businesses read from the list; 1 row skipped.');
  assert.equal((await lf.listLeads(ctx,{search:'kitas'})).leads[0].fit.suggestions[0].reason,'No website is given in the list','the reason names the real source');
  const rows=leadsOf(shim);
  const workshop=rows.find(row=>row.name==='Baldų dirbtuvė "Ąžuolas"');
  assert.ok(workshop,'quoted values with doubled quotes are read');
  assert.match(workshop.source_key,/^list:[0-9a-f]{32}$/);
  assert.equal(workshop.license,'owner-supplied');
  assert.equal(workshop.attribution,'Owner list: Dirbtuvės');
  assert.equal(workshop.email,'info@azuolas.example');
  assert.equal(workshop.website,'https://azuolas.example/');
  assert.equal(workshop.country,'LT');
  assert.equal(workshop.type_id,'carpenter');
  ctx.advance(60_000);
  const again=await lf.importLeadList(ctx,{csv:list,listName:'Dirbtuvės',typeId:'carpenter'});
  assert.equal(again.run.newCount,0,'the same list adds nothing new');
  assert.equal(leadsOf(shim).length,2);
  assert.deepEqual(csv.parseCsv('a,b\n"x, y",2\n'),[['a','b'],['x, y','2']],'comma files work too');
});

test('sending leads to research queues them in the discovery approval queue, linked both ways',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim);
  await findFixture(shim,ctx);
  const way=leadBy(shim,'osm:way/2002'), relation=leadBy(shim,'osm:relation/3003');
  const {results}=await lf.promoteLeads(ctx,[way.id,relation.id],persistInto(shim));
  assert.deepEqual(results.map(row=>row.status),['queued','queued']);
  const business=shim.sqlite.prepare('SELECT * FROM businesses WHERE id=?').get(results[0].businessId);
  assert.equal(business.status,'pending-approval','an owner or admin still confirms the business');
  assert.equal(business.identity_key,'osm:way/2002','the map element anchors the identity');
  assert.equal(business.website,'https://zaliaskampas.example/');
  assert.equal(business.country,'Lithuania');
  const observation=JSON.parse(business.discovery_json);
  assert.equal(observation.sourceUrl,'https://www.openstreetmap.org/way/2002');
  assert.match(observation.identityUncertainty,/OpenStreetMap \(ODbL\); confirm it is the same business/);
  assert.deepEqual(observation.socialProfiles,['https://www.instagram.com/zalias.kampas']);
  const promoted=leadBy(shim,'osm:way/2002');
  assert.equal(promoted.status,'promoted');
  assert.equal(promoted.business_id,results[0].businessId);
  assert.equal(promoted.decided_by,'owner@ws-alpha.test');
  assert.deepEqual((await lf.promoteLeads(ctx,[way.id],persistInto(shim))).results,[{leadId:way.id,status:'already-promoted',businessId:results[0].businessId}]);
  assert.equal(shim.sqlite.prepare("SELECT COUNT(*) n FROM businesses WHERE status='pending-approval'").get().n,2,'nothing queued twice');
  assert.equal(identity.discoveryIdentityKey({sourceUrl:'https://www.openstreetmap.org/node/42'}),'osm:node/42');
  assert.equal(identity.sameBusinessLocation({name:'A',sourceUrl:'https://www.openstreetmap.org/node/42'},{name:'B',sourceUrl:'https://www.openstreetmap.org/node/42'}),true);
  assert.equal(identity.discoveryIdentityKey({placeId:'g1',sourceUrl:'https://www.openstreetmap.org/node/42'}),'maps-place:g1','a Maps place id still comes first');
});

test('the export keeps the source and licence on every row and neutralises spreadsheet formulas',async()=>{
  const shim=freshDb();
  const ctx=ctxFor(shim);
  await findFixture(shim,ctx);
  const file=await lf.exportLeadsCsv(ctx);
  const lines=file.trim().split('\r\n');
  assert.equal(lines.length,4);
  assert.equal(lines[0],'name,type,category,address,city,postcode,country,phone,email,website,other_links,opening_hours,latitude,longitude,status,website_check,suggested_modules_inferred,source,source_url,licence,attribution,observed_at');
  for(const line of lines.slice(1)){assert.ok(line.includes(',ODbL-1.0,© OpenStreetMap contributors,'),line);}
  const evil=lines.find(line=>line.includes('HYPERLINK'));
  assert.ok(evil.startsWith(`"'=HYPERLINK(""https://evil.example"",""Click"")"`),evil);
  assert.ok(lines.some(line=>line.includes(',+370 5 212 3456,')),'phone numbers stay readable');
  assert.equal(csv.csvCell('-1+1'),"'-1+1");
  assert.equal(csv.csvCell('@SUM(A1)'),"'@SUM(A1)");
});

test('the HTTP route serves the local owner: overview, a search, a decision and the CSV export',async()=>{
  const shim=freshDb();
  const {GET,POST}=await import('../../../app/api/lead-finder/route.ts');
  const exportRoute=await import('../../../app/api/lead-finder/export/route.ts');
  const overview=await GET(new Request('http://localhost/api/lead-finder'));
  assert.equal(overview.status,200);
  const body=await overview.json();
  assert.ok(body.types.some(type=>type.id==='restaurant'));
  assert.deepEqual(body.counts,{new:0,shortlisted:0,rejected:0,promoted:0});
  assert.equal(body.attribution.license,'ODbL-1.0');
  const realFetch=globalThis.fetch;
  globalThis.fetch=overpassFetch(overpassFixture());
  try{
    const post=(payload)=>POST(new Request('http://localhost/api/lead-finder',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}));
    const found=await post({action:'find',typeId:'restaurant',area:{kind:'name',name:'Vilnius',country:'LT'},limit:20});
    assert.equal(found.status,200);
    const {run}=await found.json();
    assert.equal(run.status,'succeeded');
    assert.equal(globalThis.fetch.calls[0].url,'https://overpass-api.de/api/interpreter','the public endpoint is the default');
    const list=await (await GET(new Request('http://localhost/api/lead-finder?view=leads&runId='+run.id))).json();
    assert.equal(list.total,3);
    const decided=await post({action:'decide',ids:[list.leads[0].id],decision:'rejected'});
    assert.deepEqual(await decided.json(),{changed:1,unchanged:0});
    const file=await exportRoute.GET(new Request('http://localhost/api/lead-finder/export?status=rejected'));
    assert.equal(file.headers.get('content-type'),'text/csv; charset=utf-8');
    assert.match(file.headers.get('content-disposition'),/^attachment; filename="leads-\d{4}-\d{2}-\d{2}\.csv"$/);
    const bytes=new Uint8Array(await file.arrayBuffer());
    assert.deepEqual([...bytes.slice(0,3)],[0xef,0xbb,0xbf],'a byte order mark so spreadsheets read UTF-8');
    const exported=new TextDecoder().decode(bytes);
    assert.ok(exported.startsWith('name,'));
    assert.equal(exported.trim().split('\r\n').length,2);
  }finally{globalThis.fetch=realFetch;}
  assert.equal(STAMP,'2026-12-10T09:00:00.000Z');
});

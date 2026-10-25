import test from 'node:test';
import assert from 'node:assert/strict';
import { createCollectorServer } from '../collector/server.mjs';
const token='synthetic-collector-token-for-tests-only';
async function withServer(collect, run) {
 const server=createCollectorServer({token,collect}); await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 try {await run(origin);} finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
const request = (origin, body={}, headers={}) => fetch(origin+'/v1/discover',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',...headers},body:JSON.stringify(body)});
test('collector requires authentication, rejects browser origins and bounds arbitrary input',async()=>{
 await withServer(async()=>({status:'complete',candidates:[],emptyObserved:true}),async origin=>{
  assert.equal((await fetch(origin+'/health')).status,401);
  assert.equal((await request(origin,{textQuery:'Synthetic'},{origin:'https://foreign.example'})).status,403);
  assert.equal((await request(origin,{url:'http://private-resource/'})).status,400);
  const healthy=await fetch(origin+'/health',{headers:{authorization:'Bearer '+token}}); assert.equal(healthy.status,200);assert.equal((await healthy.json()).extensionRequired,false);
  assert.equal((await request(origin,{textQuery:'Synthetic'})).status,200);
 });
});
test('collector serializes jobs and enforces maximum profile count',async()=>{
 let release,started;const gate=new Promise(resolve=>release=resolve),entered=new Promise(resolve=>started=resolve);
 await withServer(async input=>{assert.equal(input.limit,10);input.onProgress({stage:'collecting',detail:'Reading observed fixture card'});started();await gate;return {status:'complete',candidates:[]};},async origin=>{
  const first=request(origin,{textQuery:'Synthetic',limit:100});await entered;
  const health=await fetch(origin+'/health',{headers:{authorization:'Bearer '+token}});const status=await health.json();assert.equal(status.busy,true);assert.equal(status.progress.detail,'Reading observed fixture card');
  assert.equal((await request(origin,{textQuery:'Other'})).status,409); release();assert.equal((await first).status,200);
 });
});
test('collector cancellation is authenticated and targets only the matching active run',async()=>{
 let started;const entered=new Promise(resolve=>started=resolve);
 await withServer(async({signal})=>{started();await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));},async origin=>{
  const pending=request(origin,{textQuery:'Synthetic',runId:'controlled-active-run'});await entered;
  const cancel=runId=>fetch(origin+'/v1/cancel',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({runId})});
  assert.equal((await(cancel('other-run'))).status,200);
  const health=await(await fetch(origin+'/health',{headers:{authorization:'Bearer '+token}})).json();assert.equal(health.busy,true);
  assert.equal((await cancel('controlled-active-run')).status,200);assert.equal((await pending).status,409);
  const stopped=await(await fetch(origin+'/health',{headers:{authorization:'Bearer '+token}})).json();assert.equal(stopped.busy,false);assert.equal(stopped.progress.stage,'cancelled');
 });
});

test('area result-card observations retain each rating, deduplicate URLs and do not turn compact counts into false exact numbers', async () => {
 const {readMapsSearchResults}=await import('../collector/maps-browser.mjs');
 const previous=globalThis.document;
 const card=(name,key,rating,reviews)=>({href:'https://www.google.com/maps/place/'+key,getAttribute:()=>name,closest:()=>({querySelector:selector=>({textContent:selector==='.MW4etd'?rating:reviews})})});
 globalThis.document={querySelectorAll:()=>[card('Synthetic A','a','4,5','(1,234)'),card('Synthetic B','b','4.9','(1.2K)'),card('Duplicate','a','5.0','(12)')]};
 try {const rows=readMapsSearchResults();assert.equal(rows.length,2);assert.equal(rows[0].rating,4.5);assert.equal(rows[0].reviewCount,1234);assert.equal(rows[1].rating,4.9);assert.equal(rows[1].reviewCount,null);assert.equal(rows[0].address,undefined);}
 finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

test('Maps profile extractor runs without Chrome extension APIs and preserves observed fields', async () => {
 const { readMapsProfile }=await import('../collector/maps-browser.mjs');
 const oldDocument=globalThis.document,oldLocation=globalThis.location;
 const node=(text='',aria='',href='')=>({textContent:text,getAttribute:key=>key==='aria-label'?aria:key==='href'?href:null});
 const nodes={'h1.DUwDvf':node('Synthetic Restaurant'),'button[data-item-id="address"]':node('', 'Address: Fixture Road 1'),'button[data-item-id^="phone:tel:"]':node('', 'Phone: +370 600 00000'),'[role="img"][aria-label*="star"]':node('', '4.5 stars'),'button[aria-label*="reviews"]':node('', '45 reviews'),'a[data-item-id="authority"]':node('', '', 'https://wolt.com/restaurant/synthetic')};
 globalThis.document={querySelector:selector=>nodes[selector]||null,querySelectorAll:()=>[{href:'https://instagram.com/synthetic/'},{href:'https://facebook.com/synthetic/'},{href:'https://unrelated.example/'}]};globalThis.location={href:'https://www.google.com/maps/place/synthetic'};
 try {const observed=readMapsProfile();assert.equal(observed.name,'Synthetic Restaurant');assert.equal(observed.phone,'+370 600 00000');assert.equal(observed.rating,4.5);assert.equal(observed.reviewCount,45);assert.match(observed.website,/wolt/);assert.equal(observed.city,undefined);assert.deepEqual(observed.socialProfiles,['https://instagram.com/synthetic/','https://facebook.com/synthetic/']);}
 finally {if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;if(oldLocation===undefined)delete globalThis.location;else globalThis.location=oldLocation;}
});

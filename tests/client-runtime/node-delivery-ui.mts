/** Executes the shared admin page against controlled API replies in a DOM.
 * This does not replace real browser, assistive technology or hosting QA. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Window} from 'happy-dom';
import {Script} from 'node:vm';
const window=new Window({url:'https://client.example.test/delivery-review.html'});
const document=window.document,posts:Array<Record<string,unknown>>=[];
let denied=false;
const job={key:'outbox:created:fixture',kind:'created',orderId:'fixture',state:'uncertain',error:'<img src=x onerror="window.unsafe=true">',effects:[{id:'customer',state:'uncertain',attempts:1,canResolve:true,canRetry:true},{id:'push:fixture',state:'delivered',attempts:1,receiptId:'accepted-device',canResolve:false}]};
Object.assign(window,{fetch:async(_url:string,init:RequestInit={})=>{
 if(denied)return {status:403,ok:false};
 if(init.method==='POST'){posts.push(JSON.parse(String(init.body)));job.state='pending';job.effects[0]={...job.effects[0],state:'pending',canResolve:false};return {ok:true,status:200,json:async()=>({ok:true})};}
 return {ok:true,status:200,json:async()=>({jobs:[job]})};
}});
window.localStorage.setItem('alma_admin_token','fixture-only');
const html=readFileSync(new URL('./public/delivery-review.html',import.meta.url),'utf8');
document.write(html);
// Evaluate only our tracked script against a controlled DOM and fetch port.
new Script(html.match(/<script>([\s\S]+)<\/script>/)![1]).runInNewContext({document,window,fetch:window.fetch.bind(window),localStorage:window.localStorage,Date},{timeout:1000});
async function settled(){for(let i=0;i<30;i++)await Promise.resolve();await window.happyDOM.whenAsyncComplete();}
const button=(text:string)=>Array.from(document.querySelectorAll('button')).find(node=>node.textContent===text)!;
await settled();assert.equal(posts.length,0,'Loading is read-only.');assert.equal(document.getElementById('attention')?.textContent,'1');assert.equal(document.querySelector('details')?.open,false);assert.equal(document.querySelectorAll('img').length,0);assert.ok(document.body.textContent.includes('<img'));
document.querySelector('details')!.open=true;button('Retry this recipient').click();await settled();assert.equal(posts.length,0);assert.match(document.getElementById('status')!.textContent,/eight characters/);
document.querySelector('textarea')!.value='Provider confirms message was not accepted';button('Retry this recipient').click();await settled();assert.equal(posts.length,1);assert.equal(posts[0].effectId,'customer');assert.equal(posts[0].action,'retry');button('All recent jobs').click();assert.ok(document.body.textContent.includes('accepted-device'));assert.equal(job.effects[1].state,'delivered');
denied=true;document.getElementById('refresh')!.click();await settled();assert.match(document.getElementById('status')!.textContent,/order permissions/);assert.equal(document.getElementById('process')?.hasAttribute('disabled'),true);
await window.happyDOM.close();console.log(JSON.stringify({runtime:'controlled DOM executing the shipped shared admin page; not a real browser',status:'PASS',checks:['initial load sends nothing','collapsed jobs','status counts','untrusted text escaped','review note required','recipient-specific action','successful recipient preserved','permission denial guidance and disabled mutation']}));

// A live Universal Engine HTTP server on loopback for bridge tests: one Growthfinal tenant, an in-memory SQLite store with a
// controllable clock, and tokens scoped to two businesses (installations, managers and an alert worker). Also a minimal
// loopback SMTP server that records messages, for alert email tests.
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {codec} from '../../universal-engine/src/core.mjs';
import {SQLiteDriver,Store} from '../../universal-engine/src/store.mjs';
import {Engine} from '../../universal-engine/src/engine.mjs';
import {Bridge} from '../../universal-engine/src/bridge.mjs';
import {createService} from '../../universal-engine/src/http.mjs';

export async function startUe({now='2027-05-01T10:00:00.000Z',webhookTargets={},health={}}={}){
 const clock={now:Date.parse(now)},store=new Store(new SQLiteDriver(),codec(randomBytes(32)),{clock:()=>clock.now});
 await store.initialize();await store.bootstrap('growthfinal','Growthfinal clients');
 const engine=new Engine(store),bridge=new Bridge(engine,{webhookTargets,health}),issue=(actor,actions,businesses)=>engine.security.issue({tenant:'growthfinal',actor,grant:{actions,businesses},expiresAt:clock.now+30*86_400_000}).then(r=>r.token);
 const tokens={alphaInstall:await issue('install-alpha',['bridge.event'],['alpha']),betaInstall:await issue('install-beta',['bridge.event'],['beta']),
  alphaManager:await issue('mira',['data.read','alert.*'],['alpha']),betaManager:await issue('ben',['data.read','alert.*'],['beta']),
  worker:await issue('alert-worker',['alert.delivery','worker.heartbeat'],'all'),
  alphaAdmin:await issue('ada',['data.read','installation.*'],['alpha']),betaAdmin:await issue('bo',['data.read','installation.*'],['beta'])};
 let server=null;
 // Like the real server, the console's own origin is allowed to send commands.
 const origins=[];
 const listen=async()=>{server=createService({engine,bridge,allowedOrigins:origins,config:{tenant:'growthfinal'}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;origins.push(url);return url;};
 const stop=async()=>{if(server){await new Promise(r=>server.close(r));server=null;}};
 return {clock,store,engine,bridge,tokens,listen,stop,close:async()=>{await stop();await store.close();}};
}

export const ueCall=async(url,token,path,body)=>{const r=await fetch(url+path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()};};

/** Records each message; `reject` makes RCPT fail with 550 while true. */
export async function startSmtp(){
 const messages=[],state={reject:false};
 const server=createServer(socket=>{
  let buffer='',data=false,message={from:'',to:[],raw:''};
  const say=line=>socket.write(line+'\r\n');say('220 loopback.test ESMTP');
  socket.on('data',chunk=>{buffer+=chunk.toString('utf8');
   for(;;){
    if(data){const end=buffer.indexOf('\r\n.\r\n');if(end<0)return;message.raw+=buffer.slice(0,end);buffer=buffer.slice(end+5);data=false;messages.push(message);message={from:'',to:[],raw:''};say('250 2.0.0 queued');continue;}
    const i=buffer.indexOf('\r\n');if(i<0)return;const line=buffer.slice(0,i);buffer=buffer.slice(i+2);const verb=line.slice(0,4).toUpperCase();
    if(verb==='EHLO'||verb==='HELO')socket.write('250-loopback.test\r\n250 8BITMIME\r\n');
    else if(verb==='MAIL'){message.from=line;say('250 2.1.0 ok');}
    else if(verb==='RCPT'){if(state.reject)say('550 5.1.1 mailbox unavailable');else{message.to.push(line);say('250 2.1.5 ok');}}
    else if(verb==='DATA'){data=true;say('354 end with <CRLF>.<CRLF>');}
    else if(verb==='RSET')say('250 ok');
    else if(verb==='QUIT'){say('221 bye');socket.end();}
    else say('502 not implemented');
   }
  });
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 return {port:server.address().port,messages,state,close:()=>new Promise(r=>server.close(r))};
}

/** Records signed webhook calls; `status` sets the reply code. */
export async function startHookReceiver(){
 const {createServer:http}=await import('node:http');const calls=[],state={status:200};
 const server=http((req,res)=>{const chunks=[];req.on('data',c=>chunks.push(c));req.on('end',()=>{calls.push({method:req.method,path:req.url,headers:req.headers,body:Buffer.concat(chunks).toString('utf8')});res.writeHead(state.status,{'content-type':'application/json'});res.end('{}');});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 return {url:'http://127.0.0.1:'+server.address().port+'/hook',calls,state,close:()=>new Promise(r=>server.close(r))};
}

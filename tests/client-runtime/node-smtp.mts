import type {AddressInfo} from 'node:net';
/** Real Nodemailer + verified TLS against a synthetic loopback SMTP server.
 * Certificate/key paths are fixture-only. No live mailbox is contacted. */
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync as readFixture,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
const scratch=mkdtempSync(join(tmpdir(),'growth-delivery-contract-'));
process.env.DATABASE_URL='file:'+join(scratch,'controlled.db');process.env.APP_SECRET_KEY=randomBytes(32).toString('hex');
const seed=new DatabaseSync(join(scratch,'controlled.db'));seed.exec(readFixture(new URL('./db/seed.sql',import.meta.url),'utf8'));seed.close();
import {createServer} from 'node:tls';
import {createServer as plainServer} from 'node:net';
import {readFileSync} from 'node:fs';
const {db}=await import('./src/lib/db');
const {setSetting,getSetting}=await import('./src/lib/settings');
const {sendMail}=await import('./src/lib/mail');
const {deliveryResult}=await import('./src/lib/delivery-state');
const original=await getSetting('email');
let behavior='accepted',messageId='',accepted=0;
const server=createServer({key:readFileSync(process.argv[2]),cert:readFileSync(process.argv[3])},socket=>{
  let buffer='',data=false;
  socket.on('error',()=>{});socket.write('220 controlled SMTP\r\n');
  socket.on('data',chunk=>{buffer+=chunk.toString();for(;;){
    if(data){const end=buffer.indexOf('\r\n.\r\n');if(end<0)return;const message=buffer.slice(0,end);buffer=buffer.slice(end+5);data=false;messageId=message.match(/^Message-ID:\s*(.+)$/mi)?.[1]?.trim()||'';if(behavior==='unknown'){socket.destroy();return;}accepted++;socket.end('250 accepted\r\n');return;}
    const end=buffer.indexOf('\r\n');if(end<0)return;const line=buffer.slice(0,end);buffer=buffer.slice(end+2);
    if(line.startsWith('EHLO'))socket.write('250-controlled\r\n250 AUTH PLAIN\r\n');
    else if(line.startsWith('AUTH'))socket.write('235 authenticated\r\n');
    else if(line.startsWith('MAIL'))socket.write('250 sender\r\n');
    else if(line.startsWith('RCPT'))socket.write(behavior==='rejected'?'550 rejected\r\n':'250 recipient\r\n');
    else if(line==='DATA'){data=true;socket.write('354 message\r\n');}
    else if(line==='QUIT')socket.end('221 bye\r\n');
  }});
});
await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const port=(server.address() as AddressInfo).port;
try{
 await setSetting('email',{enabled:true,host:'127.0.0.1',port,secure:true,user:'synthetic@example.test',pass:'fixture-only',from:'synthetic@example.test',fromName:'Fixture'});
 const result=await sendMail('recipient@example.test','Controlled fixture','<p>Fixture only</p>');assert.equal(result.state,'delivered');assert.equal(result.receiptId,messageId);assert.equal(accepted,1);
 behavior='unknown';assert.equal((await sendMail('recipient@example.test','Unknown fixture','Fixture')).state,'uncertain');
 behavior='rejected';assert.equal((await sendMail('recipient@example.test','Rejected fixture','Fixture')).state,'failed');
 await new Promise<void>(resolve=>server.close(()=>resolve()));assert.equal((await sendMail('recipient@example.test','Closed fixture','Fixture')).state,'pending');
 let authCommands=0;const plain=plainServer(socket=>{socket.on('error',()=>{});socket.write('220 controlled cleartext\r\n');socket.on('data',chunk=>{const command=chunk.toString();if(command.startsWith('EHLO'))socket.write('250-controlled\r\n250 AUTH PLAIN\r\n');else if(command.startsWith('STARTTLS'))socket.end('454 secure transport unavailable\r\n');else if(command.startsWith('AUTH')){authCommands++;socket.end('535 not permitted\r\n');}});});
 await new Promise<void>(resolve=>plain.listen(0,'127.0.0.1',resolve));await setSetting('email',{enabled:true,host:'127.0.0.1',port:(plain.address() as AddressInfo).port,secure:false,user:'synthetic@example.test',pass:'fixture-only',from:'synthetic@example.test'});
 const noTLS=await sendMail('recipient@example.test','TLS required','Fixture');assert.equal(noTLS.ok,false);assert.equal(authCommands,0);await new Promise<void>(resolve=>plain.close(()=>resolve()));
 await setSetting('email',{...original,enabled:false});assert.equal(deliveryResult(await sendMail('recipient@example.test','Disabled','Fixture')).state,'waiting');
 console.log(JSON.stringify({runtime:'actual Node + Nodemailer, certificate-verified synthetic loopback TLS; no live mailbox',status:'PASS',checks:['accepted DATA / lost QUIT','matching Message-ID','lost acceptance uncertain','permanent rejection stops','pre-connect rejection retries','disabled mail waits','credentials never sent without TLS']}));
}finally{server.close();await setSetting('email',original);await db.$disconnect();rmSync(scratch,{recursive:true,force:true});}

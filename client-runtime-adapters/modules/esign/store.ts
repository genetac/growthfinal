/** Simple electronic signatures: the document text and its SHA-256 are frozen when sent, each signer gets a private link,
 * signs by typing their name and confirming consent, and every event is chained by hash. This is not an advanced or qualified signature. */
import type {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {ScopedStore,appendOnly,bad,text,iso,actor,isDate,isEmail,sha,plain,onlyKeys,newId,type Row} from '../../kernel/node/kernel.ts';

type Signer={name:string;email:string};
const linkHash=(k:string)=>sha('esign-link-v1:'+k);
const norm=(s:string)=>s.trim().toLowerCase().normalize('NFKC').replace(/\s+/g,' ');
export class EsignStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS esign_packets (tenant_id TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, body_hash TEXT, state TEXT NOT NULL CHECK(state IN ('draft','sent','completed','declined','cancelled')),
    expires_on TEXT, revision INTEGER NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS esign_signers (tenant_id TEXT NOT NULL, packet_id TEXT NOT NULL, position INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, link_hash TEXT, state TEXT NOT NULL CHECK(state IN ('waiting','signed','declined')), PRIMARY KEY(tenant_id,packet_id,position));
   CREATE UNIQUE INDEX IF NOT EXISTS esign_signer_link ON esign_signers(link_hash) WHERE link_hash IS NOT NULL;
   CREATE TABLE IF NOT EXISTS esign_events (tenant_id TEXT NOT NULL, packet_id TEXT NOT NULL, seq INTEGER NOT NULL, event TEXT NOT NULL, detail_json TEXT NOT NULL, at TEXT NOT NULL, prev_hash TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(tenant_id,packet_id,seq));
   CREATE TRIGGER IF NOT EXISTS esign_body_frozen BEFORE UPDATE OF body,title,body_hash ON esign_packets WHEN OLD.state<>'draft' BEGIN SELECT RAISE(ABORT,'append_only'); END;`);
  appendOnly(this.db,'esign_events');
 }
 private event(id:string,event:string,detail:Record<string,unknown>,at:string){
  const last=this.get('SELECT seq,hash FROM esign_events WHERE tenant_id=? AND packet_id=? ORDER BY seq DESC LIMIT 1',this.tenant,id),seq=last?Number(last.seq)+1:1,prev=last?String(last.hash):'genesis';
  const json=JSON.stringify(detail),hash=sha([prev,id,seq,event,json,at].join('|'));
  this.run('INSERT INTO esign_events(tenant_id,packet_id,seq,event,detail_json,at,prev_hash,hash) VALUES(?,?,?,?,?,?,?,?)',this.tenant,id,seq,event,json,at,prev,hash);
 }
 private row(id:string){const r=this.get('SELECT * FROM esign_packets WHERE tenant_id=? AND id=?',this.tenant,id);if(!r)bad('not_found','Document not found.');return r!;}
 draft(input:unknown,by:string,now:string){
  const who=actor(by),at=iso(now),d=onlyKeys(plain(input,'invalid_document'),['title','body','signers','expiresOn'],'invalid_document');
  if(d.expiresOn!==undefined&&d.expiresOn!==''&&!isDate(d.expiresOn))bad('invalid_document','The expiry date is invalid.');
  if(!Array.isArray(d.signers)||!d.signers.length||d.signers.length>10)bad('invalid_document','Add 1–10 signers.');
  const signers:Signer[]=(d.signers as unknown[]).map(x=>{const s=onlyKeys(plain(x,'invalid_document'),['name','email'],'invalid_document'),email=text(s.email,254,'invalid_document','Signer email').toLowerCase();if(!isEmail(email))bad('invalid_document','A signer email is invalid.');return {name:text(s.name,120,'invalid_document','Signer name'),email};});
  if(new Set(signers.map(s=>s.email)).size!==signers.length)bad('invalid_document','Each signer needs their own email.');
  const id=newId();return this.tx(()=>{this.run("INSERT INTO esign_packets(tenant_id,id,title,body,state,expires_on,revision,created_at,created_by) VALUES(?,?,?,?,'draft',?,1,?,?)",this.tenant,id,text(d.title,200,'invalid_document','Title'),text(d.body,100000,'invalid_document','Document text'),d.expiresOn||null,at,who);
   signers.forEach((s,i)=>this.run("INSERT INTO esign_signers(tenant_id,packet_id,position,name,email,state) VALUES(?,?,?,?,?,'waiting')",this.tenant,id,i+1,s.name,s.email));this.event(id,'drafted',{by:who},at);return {id,revision:1};});
 }
 /** Freeze the text and its hash, and create one private link per signer, returned once. */
 send(id:string,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now);
  return this.tx(()=>{const r=this.row(id);if(r.state!=='draft')bad('invalid_state','Only a draft can be sent.');if(Number(r.revision)!==expectedRevision)bad('stale_revision','The document changed; reload.');
   if(r.expires_on&&String(r.expires_on)<at.slice(0,10))bad('invalid_document','The expiry date has passed.');
   const hash=sha(String(r.body));this.run("UPDATE esign_packets SET body_hash=?,state='sent',revision=revision+1 WHERE tenant_id=? AND id=?",hash,this.tenant,id);
   const links=this.all('SELECT position,name,email FROM esign_signers WHERE tenant_id=? AND packet_id=? ORDER BY position',this.tenant,id).map(s=>{const k=randomBytes(24).toString('base64url');this.run('UPDATE esign_signers SET link_hash=? WHERE tenant_id=? AND packet_id=? AND position=?',linkHash(k),this.tenant,id,Number(s.position));return {name:String(s.name),email:String(s.email),link:k};});
   this.event(id,'sent',{by:who,documentSha256:hash,signers:links.map(l=>l.email)},at);return {documentSha256:hash,links};});
 }
 private signer(link:string){if(typeof link!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(link))bad('not_found','Document not found.');const s=this.get('SELECT * FROM esign_signers WHERE tenant_id=? AND link_hash=?',this.tenant,linkHash(link));if(!s)bad('not_found','Document not found.');return s!;}
 private expired(r:Row,at:string){return !!r.expires_on&&String(r.expires_on)<at.slice(0,10);}
 view(link:string,now:string){const s=this.signer(link),r=this.row(String(s.packet_id)),at=iso(now);
  return {title:String(r.title),body:String(r.body),documentSha256:String(r.body_hash),state:String(r.state),expired:this.expired(r,at),you:{name:String(s.name),state:String(s.state)},statement:'Signing here is a simple electronic signature: you type your name and confirm. It is not an advanced or qualified electronic signature.'};}
 /** Sign: the typed name must match the invited signer, consent must be explicit, and the hash the signer saw must match the frozen one. */
 sign(link:string,input:{typedName:string;consent:boolean;documentSha256:string},now:string){
  const at=iso(now);return this.tx(()=>{const s=this.signer(link),r=this.row(String(s.packet_id));
   if(r.state!=='sent')bad('invalid_state','This document is '+String(r.state)+'.');if(this.expired(r,at))bad('invalid_state','This document has expired.');
   if(s.state==='signed')return {state:'signed',changed:false};if(s.state==='declined')bad('invalid_state','You declined this document.');
   if(input?.consent!==true)bad('invalid_signature','Confirm that you agree to sign electronically.');
   if(input.documentSha256!==r.body_hash)bad('conflict','The document you saw is not the current version.');
   if(norm(text(input.typedName,120,'invalid_signature','Your name'))!==norm(String(s.name)))bad('invalid_signature','Type your name exactly as invited: '+String(s.name)+'.');
   this.run("UPDATE esign_signers SET state='signed' WHERE tenant_id=? AND packet_id=? AND position=?",this.tenant,String(s.packet_id),Number(s.position));
   this.event(String(s.packet_id),'signed',{signer:String(s.email),typedName:input.typedName.trim(),documentSha256:String(r.body_hash),consent:true},at);
   const left=Number(this.get<{n:number}>("SELECT count(*) n FROM esign_signers WHERE tenant_id=? AND packet_id=? AND state<>'signed'",this.tenant,String(s.packet_id))!.n);
   if(!left){this.run("UPDATE esign_packets SET state='completed',revision=revision+1 WHERE tenant_id=? AND id=?",this.tenant,String(s.packet_id));this.event(String(s.packet_id),'completed',{documentSha256:String(r.body_hash)},at);}
   return {state:'signed',changed:true,completed:!left};});
 }
 decline(link:string,reason:string,now:string){const at=iso(now),why=text(reason,500,'invalid_request','A reason');return this.tx(()=>{const s=this.signer(link),r=this.row(String(s.packet_id));if(r.state!=='sent')bad('invalid_state','This document is '+String(r.state)+'.');
  this.run("UPDATE esign_signers SET state='declined' WHERE tenant_id=? AND packet_id=? AND position=?",this.tenant,String(s.packet_id),Number(s.position));this.run("UPDATE esign_packets SET state='declined',revision=revision+1 WHERE tenant_id=? AND id=?",this.tenant,String(s.packet_id));
  this.event(String(s.packet_id),'declined',{signer:String(s.email),reason:why},at);return {state:'declined'};});}
 cancel(id:string,reason:string,expectedRevision:number,by:string,now:string){const who=actor(by),at=iso(now),why=text(reason,500,'invalid_request','A reason');return this.tx(()=>{const r=this.row(id);if(Number(r.revision)!==expectedRevision)bad('stale_revision','The document changed; reload.');
  if(!['draft','sent'].includes(String(r.state)))bad('invalid_state','A finished document cannot be cancelled.');this.run("UPDATE esign_packets SET state='cancelled',revision=revision+1 WHERE tenant_id=? AND id=?",this.tenant,id);this.run('UPDATE esign_signers SET link_hash=NULL WHERE tenant_id=? AND packet_id=?',this.tenant,id);
  this.event(id,'cancelled',{by:who,reason:why},at);return {state:'cancelled'};});}
 /** Evidence: the frozen hash, each signer's state and the full event chain, re-verified link by link. */
 evidence(id:string){const r=this.row(id),events=this.all('SELECT * FROM esign_events WHERE tenant_id=? AND packet_id=? ORDER BY seq',this.tenant,id);let prev='genesis',intact=true;
  for(const e of events){const h=sha([prev,id,Number(e.seq),String(e.event),String(e.detail_json),String(e.at)].join('|'));if(String(e.prev_hash)!==prev||String(e.hash)!==h)intact=false;prev=String(e.hash);}
  return {id,title:String(r.title),state:String(r.state),documentSha256:r.body_hash?String(r.body_hash):null,currentTextMatches:r.body_hash?sha(String(r.body))===String(r.body_hash):null,
   signers:this.all('SELECT name,email,state FROM esign_signers WHERE tenant_id=? AND packet_id=? ORDER BY position',this.tenant,id).map(s=>({name:String(s.name),email:String(s.email),state:String(s.state)})),
   events:events.map(e=>({seq:Number(e.seq),event:String(e.event),detail:JSON.parse(String(e.detail_json)),at:String(e.at),hash:String(e.hash)})),chainIntact:intact,signatureLevel:'simple electronic signature (not advanced or qualified)'};}
 list(){return this.all('SELECT p.*,(SELECT count(*) FROM esign_signers s WHERE s.tenant_id=p.tenant_id AND s.packet_id=p.id AND s.state=\'signed\') signed,(SELECT count(*) FROM esign_signers s WHERE s.tenant_id=p.tenant_id AND s.packet_id=p.id) total FROM esign_packets p WHERE p.tenant_id=? ORDER BY created_at DESC LIMIT 500',this.tenant).map(r=>({id:String(r.id),title:String(r.title),state:String(r.state),signed:Number(r.signed),signers:Number(r.total),expiresOn:r.expires_on?String(r.expires_on):null,revision:Number(r.revision)}));}
}

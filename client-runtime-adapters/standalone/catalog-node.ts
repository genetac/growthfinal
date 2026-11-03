/** Independent product/service catalog. The caller supplies authorization and host operations. */
import {createHash} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';

type Row=Record<string,unknown>;
export type CatalogVariant={id:string;sku:string;label:string;priceMinor:number;currency:string};
export type CatalogDraft={title:string;description:string;variants:CatalogVariant[]};
export class CatalogError extends Error {code:string;constructor(code:string,message:string){super(message);this.name='CatalogError';this.code=code;}}
const bad=(code:string,message:string):never=>{throw new CatalogError(code,message);};
const sha=(value:string)=>createHash('sha256').update(value).digest('hex');
const idValid=(value:unknown)=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,63}$/.test(value);
const timestamp=(value:string)=>{if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))bad('invalid_time','A valid timestamp is required.');return new Date(value).toISOString();};
const staff=(value:string)=>{if(typeof value!=='string'||!value.trim()||value.length>120||/[\u0000-\u001f\u007f]/.test(value))bad('invalid_actor','A valid staff identity is required.');return value.trim();};
const exact=(value:unknown,allowed:readonly string[],label:string):Record<string,unknown>=>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!allowed.includes(k)))bad('invalid_product',label+' contains unsupported fields.');
 return value as Record<string,unknown>;
};
const shortText=(value:unknown,label:string,max:number,optional=false)=>{
 if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)||(!optional&&!value.trim()))bad('invalid_product',label+' is invalid.');
 return (value as string).trim();
};
function draftOf(input:unknown):CatalogDraft {
 const row=exact(input,['title','description','variants'],'Product'),title=shortText(row.title,'Title',120),description=shortText(row.description,'Description',2000,true);
 if(!Array.isArray(row.variants)||row.variants.length<1||row.variants.length>30)bad('invalid_product','Add 1–30 variants.');
 const ids=new Set<string>(),skus=new Set<string>();
 const variants=(row.variants as unknown[]).map(value=>{
  const item=exact(value,['id','sku','label','priceMinor','currency'],'Variant'),id=item.id,sku=typeof item.sku==='string'?item.sku.trim().toUpperCase():'',label=shortText(item.label,'Variant label',120),currency=item.currency,priceMinor=item.priceMinor;
  if(!idValid(id)||ids.has(id as string))bad('invalid_product','Variant identifiers must be unique and valid.');
  if(!/^[A-Z0-9][A-Z0-9._:-]{0,63}$/.test(sku)||skus.has(sku))bad('invalid_product','Variant SKUs must be unique and valid.');
  if(typeof currency!=='string'||!/^[A-Z]{3}$/.test(currency)||!Number.isSafeInteger(priceMinor)||Number(priceMinor)<0||Number(priceMinor)>1_000_000_000_000)bad('invalid_product','Choose a three-letter currency and a nonnegative whole amount in minor units.');
  ids.add(id as string);skus.add(sku);return {id:id as string,sku,label,priceMinor:priceMinor as number,currency:currency as string};
 });
 return {title,description,variants};
}

/** One SQLite file may hold several isolated businesses; no order, stock or payment dependency. */
export class SqliteCatalog {
 private readonly db:DatabaseSync;private readonly tenant:string;private depth=0;
 constructor(db:DatabaseSync,tenant:string){if(typeof tenant!=='string'||!tenant.trim()||tenant.length>120||/[\u0000-\u001f\u007f]/.test(tenant))bad('invalid_tenant','A valid business scope is required.');this.db=db;this.tenant=tenant.trim();}
 migrate(){this.db.exec(`
  CREATE TABLE IF NOT EXISTS catalog_products(tenant_id TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,draft_json TEXT NOT NULL,published_json TEXT,published_revision INTEGER,archived INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,updated_by TEXT NOT NULL,PRIMARY KEY(tenant_id,id));
  CREATE TABLE IF NOT EXISTS catalog_skus(tenant_id TEXT NOT NULL,sku TEXT NOT NULL,product_id TEXT NOT NULL,PRIMARY KEY(tenant_id,sku),FOREIGN KEY(tenant_id,product_id) REFERENCES catalog_products(tenant_id,id));
  CREATE TABLE IF NOT EXISTS catalog_history(tenant_id TEXT NOT NULL,product_id TEXT NOT NULL,revision INTEGER NOT NULL,action TEXT NOT NULL,draft_json TEXT NOT NULL,published_json TEXT,archived INTEGER NOT NULL,at TEXT NOT NULL,actor TEXT NOT NULL,PRIMARY KEY(tenant_id,product_id,revision),FOREIGN KEY(tenant_id,product_id) REFERENCES catalog_products(tenant_id,id));
  CREATE TABLE IF NOT EXISTS catalog_commands(tenant_id TEXT NOT NULL,token_hash TEXT NOT NULL,request_hash TEXT NOT NULL,result_json TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(tenant_id,token_hash));
  CREATE TRIGGER IF NOT EXISTS catalog_history_no_update BEFORE UPDATE ON catalog_history BEGIN SELECT RAISE(ABORT,'catalog history is append-only'); END;
  CREATE TRIGGER IF NOT EXISTS catalog_history_no_delete BEFORE DELETE ON catalog_history BEGIN SELECT RAISE(ABORT,'catalog history is append-only'); END;
 `);}
 private tx<T>(fn:()=>T):T{if(this.depth)return fn();this.db.exec('BEGIN IMMEDIATE');this.depth++;try{const value=fn();this.db.exec('COMMIT');return value;}catch(e){this.db.exec('ROLLBACK');throw e;}finally{this.depth--;}}
 private row(id:string){return this.db.prepare('SELECT * FROM catalog_products WHERE tenant_id=? AND id=?').get(this.tenant,id) as Row|undefined;}
 private command<T extends {id:string;revision:number}>(token:string,body:unknown,at:string,fn:()=>T):T&{replayed:boolean}{
  if(typeof token!=='string'||!/^[A-Za-z0-9_-]{12,128}$/.test(token))bad('invalid_command','A stable command key is required.');
  const tokenHash=sha('catalog-command-v1:'+token),requestHash=sha(JSON.stringify(body));
  return this.tx(()=>{
   const prior=this.db.prepare('SELECT request_hash,result_json FROM catalog_commands WHERE tenant_id=? AND token_hash=?').get(this.tenant,tokenHash) as Row|undefined;
   if(prior){if(prior.request_hash!==requestHash)bad('command_conflict','This command key was already used for different content.');return {...JSON.parse(String(prior.result_json)) as T,replayed:true};}
   const result=fn();this.db.prepare('INSERT INTO catalog_commands(tenant_id,token_hash,request_hash,result_json,created_at) VALUES(?,?,?,?,?)').run(this.tenant,tokenHash,requestHash,JSON.stringify(result),at);return {...result,replayed:false};
  });
 }
 private record(id:string,revision:number,action:string,draft:string,published:string|null,archived:boolean,at:string,by:string){this.db.prepare('INSERT INTO catalog_history(tenant_id,product_id,revision,action,draft_json,published_json,archived,at,actor) VALUES(?,?,?,?,?,?,?,?,?)').run(this.tenant,id,revision,action,draft,published,archived?1:0,at,by);}
 private reserveSkus(id:string,draft:CatalogDraft,published:CatalogDraft|null=null){
  this.db.prepare('DELETE FROM catalog_skus WHERE tenant_id=? AND product_id=?').run(this.tenant,id);
  // A published snapshot remains authoritative while the next draft is edited.
  // Reserve the union until the old snapshot is replaced or unpublished.
  const skus=new Set([...draft.variants,...(published?.variants||[])].map(variant=>variant.sku));
  for(const sku of skus){const existing=this.db.prepare('SELECT product_id FROM catalog_skus WHERE tenant_id=? AND sku=?').get(this.tenant,sku) as Row|undefined;if(existing&&existing.product_id!==id)bad('sku_conflict','A SKU is already in use.');this.db.prepare('INSERT INTO catalog_skus(tenant_id,sku,product_id) VALUES(?,?,?)').run(this.tenant,sku,id);}
 }
 save(id:string,input:unknown,expectedRevision:number,token:string,by:string,now:string){
  if(!idValid(id)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)bad('invalid_request','A valid product identifier and revision are required.');
  const draft=draftOf(input),who=staff(by),at=timestamp(now),serialized=JSON.stringify(draft);
  return this.command(token,{action:'save',id,expectedRevision,draft,by:who},at,()=>{
   const previous=this.row(id);if(Number(previous?.revision||0)!==expectedRevision)bad('stale_revision','The product changed; reload it before saving.');
   if(previous?.archived)bad('archived_product','Restore the product before editing it.');
   const revision=expectedRevision+1,published=previous?.published_json?String(previous.published_json):null;
   if(previous)this.db.prepare('UPDATE catalog_products SET revision=?,draft_json=?,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?').run(revision,serialized,at,who,this.tenant,id);
   else this.db.prepare('INSERT INTO catalog_products(tenant_id,id,revision,draft_json,published_json,published_revision,archived,created_at,updated_at,updated_by) VALUES(?,?,?,?,NULL,NULL,0,?,?,?)').run(this.tenant,id,revision,serialized,at,at,who);
   this.reserveSkus(id,draft,published?draftOf(JSON.parse(published)):null);this.record(id,revision,'save',serialized,published,false,at,who);return {id,revision};
  });
 }
 change(id:string,action:'publish'|'unpublish'|'archive'|'restore',expectedRevision:number,token:string,by:string,now:string){
  if(!idValid(id)||!['publish','unpublish','archive','restore'].includes(action)||!Number.isSafeInteger(expectedRevision)||expectedRevision<1)bad('invalid_request','A valid product, action and revision are required.');
  const who=staff(by),at=timestamp(now);
  return this.command(token,{action,id,expectedRevision,by:who},at,()=>{
   const previous=this.row(id);if(!previous)bad('not_found','Product not found.');
   if(Number(previous!.revision)!==expectedRevision)bad('stale_revision','The product changed; reload it before continuing.');
   const archived=!!previous!.archived;if(action==='restore'?!archived:archived)bad('invalid_state',action==='restore'?'This product is not archived.':'Restore the product before changing it.');
   const draft=String(previous!.draft_json),oldPublished=previous!.published_json?String(previous!.published_json):null,revision=expectedRevision+1;
   const published=action==='publish'?draft:action==='unpublish'||action==='archive'||action==='restore'?null:oldPublished;
   const nextArchived=action==='archive';
   if(action==='archive')this.db.prepare('DELETE FROM catalog_skus WHERE tenant_id=? AND product_id=?').run(this.tenant,id);
   if(action==='restore'||action==='publish'||action==='unpublish')this.reserveSkus(id,draftOf(JSON.parse(draft)));
   this.db.prepare('UPDATE catalog_products SET revision=?,published_json=?,published_revision=?,archived=?,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?').run(revision,published,published?revision:null,nextArchived?1:0,at,who,this.tenant,id);
   this.record(id,revision,action,draft,published,nextArchived,at,who);return {id,revision};
  });
 }
 getAdmin(id:string){if(!idValid(id))bad('invalid_request','A valid product identifier is required.');const row=this.row(id);if(!row)return null;return {id:String(row.id),revision:Number(row.revision),draft:JSON.parse(String(row.draft_json)) as CatalogDraft,publishedRevision:row.published_revision===null?null:Number(row.published_revision),archived:!!row.archived,updatedAt:String(row.updated_at),updatedBy:String(row.updated_by)};}
 getPublic(id:string){if(!idValid(id))bad('invalid_request','A valid product identifier is required.');const row=this.row(id);if(!row||row.archived||!row.published_json)return null;const d=JSON.parse(String(row.published_json)) as CatalogDraft;return {id,revision:Number(row.published_revision),title:d.title,description:d.description,variants:d.variants.map(({id,label,priceMinor,currency})=>({id,label,priceMinor,currency}))};}
 listPublic(after='',limit=50){if(after&&!idValid(after)||!Number.isSafeInteger(limit)||limit<1||limit>100)bad('invalid_request','A valid catalog cursor and page size are required.');const rows=this.db.prepare('SELECT id FROM catalog_products WHERE tenant_id=? AND id>? AND archived=0 AND published_json IS NOT NULL ORDER BY id LIMIT ?').all(this.tenant,after,limit+1) as Row[];const page=rows.slice(0,limit).map(row=>this.getPublic(String(row.id)));return {items:page,nextAfter:rows.length>limit?String(rows[limit-1].id):null};}
 listAdmin(after='',limit=50){if(after&&!idValid(after)||!Number.isSafeInteger(limit)||limit<1||limit>100)bad('invalid_request','A valid catalog cursor and page size are required.');const rows=this.db.prepare('SELECT id FROM catalog_products WHERE tenant_id=? AND id>? ORDER BY id LIMIT ?').all(this.tenant,after,limit+1) as Row[];const page=rows.slice(0,limit).map(row=>this.getAdmin(String(row.id)));return {items:page,nextAfter:rows.length>limit?String(rows[limit-1].id):null};}
 history(id:string){if(!idValid(id))bad('invalid_request','A valid product identifier is required.');return (this.db.prepare('SELECT revision,action,draft_json,published_json,archived,at,actor FROM catalog_history WHERE tenant_id=? AND product_id=? ORDER BY revision DESC LIMIT 100').all(this.tenant,id) as Row[]).map(row=>({revision:Number(row.revision),action:String(row.action),draft:JSON.parse(String(row.draft_json)) as CatalogDraft,published:row.published_json?JSON.parse(String(row.published_json)) as CatalogDraft:null,archived:!!row.archived,at:String(row.at),actor:String(row.actor)}));}
}

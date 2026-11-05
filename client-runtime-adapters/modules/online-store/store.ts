/** Online store: products, a public storefront, server-priced orders, optional stock counts, pickup or delivery, manual payment modes.
 * Prices always come from the server. A gateway is optional (payment-requests pack); without it an order is never shown as paid until staff record it. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,ModuleError,bad,text,optionalText,whole,id as validId,iso,actor,isEmail,currency,minor,plain,onlyKeys,oneOf,newId,sha,requestKey,inclusiveTotals,stockHoldsSchema,paymentAsksSchema,type Row} from '../../kernel/node/kernel.ts';

type Settings={currency:string;open:boolean;notice:string;pickup:boolean;delivery:boolean;deliveryFeeMinor:number;paymentModes:string[];prefix:string;stockAuthority?:'inventory'};
const modes=['pay-on-pickup','pay-on-delivery','bank-transfer','payment-link'] as const;
const keyHash=(k:string)=>sha('store-order-v1:'+k);

export class OnlineStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS store_settings (tenant_id TEXT PRIMARY KEY, settings_json TEXT NOT NULL, revision INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS store_products (tenant_id TEXT NOT NULL, id TEXT NOT NULL, sku TEXT NOT NULL, name TEXT NOT NULL, description TEXT, price_minor INTEGER NOT NULL CHECK(price_minor>=0), tax_bp INTEGER NOT NULL,
    active INTEGER NOT NULL, track_stock INTEGER NOT NULL, stock INTEGER NOT NULL DEFAULT 0 CHECK(stock>=0), revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,sku));
   CREATE TABLE IF NOT EXISTS store_orders (tenant_id TEXT NOT NULL, id TEXT NOT NULL, number TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('placed','confirmed','ready','completed','cancelled')),
    payment_state TEXT NOT NULL CHECK(payment_state IN ('unpaid','paid','refunded')), payment_mode TEXT NOT NULL, fulfilment TEXT NOT NULL, customer_json TEXT, customer_email TEXT, snapshot_json TEXT NOT NULL,
    total_minor INTEGER NOT NULL, currency TEXT NOT NULL, request_hash TEXT NOT NULL, link_hash TEXT NOT NULL, payment_evidence TEXT, revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,number), UNIQUE(tenant_id,link_hash));
   ${stockHoldsSchema}
   ${paymentAsksSchema}
   DROP VIEW IF EXISTS growth_store_orders_v1; CREATE VIEW growth_store_orders_v1 AS SELECT tenant_id, id order_id, number, state, currency FROM store_orders; DROP VIEW IF EXISTS growth_store_order_lines_v1; CREATE VIEW growth_store_order_lines_v1 AS SELECT o.tenant_id, o.id order_id, o.number, CAST(j.key AS INTEGER)+1 line_no, json_extract(j.value,'$.sku') sku, json_extract(j.value,'$.quantity') quantity FROM store_orders o, json_each(o.snapshot_json,'$.lines') j;
   CREATE TRIGGER IF NOT EXISTS store_orders_snapshot_fixed BEFORE UPDATE ON store_orders WHEN NEW.snapshot_json IS NOT OLD.snapshot_json OR NEW.total_minor<>OLD.total_minor OR NEW.number<>OLD.number BEGIN SELECT RAISE(ABORT,'append_only'); END;`);
 }
 protected translate(e:unknown){if(e instanceof Error&&/CHECK constraint failed: stock/.test(e.message))return new ModuleError('insufficient','Not enough stock.');return super.translate(e);}
 saveSettings(input:unknown,expectedRevision:number){
  const s=onlyKeys(plain(input,'invalid_settings'),['currency','open','notice','pickup','delivery','deliveryFeeMinor','paymentModes','prefix','stockAuthority'],'invalid_settings');
  for(const k of ['open','pickup','delivery'])if(typeof s[k]!=='boolean')bad('invalid_settings',k+' must be true or false.');
  if(!Array.isArray(s.paymentModes)||!s.paymentModes.length||s.paymentModes.some(m=>!modes.includes(m)))bad('invalid_settings','Choose supported payment modes.');
  if(!s.pickup&&!s.delivery)bad('invalid_settings','Offer pickup, delivery or both.');
  const prefix=text(s.prefix,10,'invalid_settings','Prefix');if(!/^[A-Z0-9-]+$/.test(prefix))bad('invalid_settings','The prefix uses capital letters and digits.');
  const authority=s.stockAuthority===undefined?'store':oneOf(s.stockAuthority,['store','inventory'] as const,'invalid_settings','Stock authority');
  if(authority==='inventory'&&!this.inventoryReady())bad('unavailable','Select and set up the inventory module before making it the stock authority.');
  const value:Settings={currency:currency(s.currency),open:s.open as boolean,notice:text(s.notice,2000,'invalid_settings','A privacy notice'),pickup:s.pickup as boolean,delivery:s.delivery as boolean,deliveryFeeMinor:minor(s.deliveryFeeMinor??0,'Delivery fee'),paymentModes:[...new Set(s.paymentModes as string[])],prefix,...(authority==='inventory'?{stockAuthority:'inventory' as const}:{})};
  return this.tx(()=>{const old=this.get('SELECT revision FROM store_settings WHERE tenant_id=?',this.tenant);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','Settings changed; reload.');
   if(old)this.run('UPDATE store_settings SET settings_json=?,revision=revision+1 WHERE tenant_id=?',JSON.stringify(value),this.tenant);else this.run('INSERT INTO store_settings(tenant_id,settings_json,revision) VALUES(?,?,1)',this.tenant,JSON.stringify(value));return {revision:expectedRevision+1};});
 }
 private inventoryReady(){return this.integration('inventory','growth_inventory_available_v1');}
 /** True when inventory is this shop's stock authority; fails safely when it was chosen but is no longer available. */
 private inventoryAuthority(s:Settings|null){if(s?.stockAuthority!=='inventory')return false;if(!this.inventoryReady())bad('unavailable','Stock is managed by the inventory module, which is not available.');return true;}
 private optionalSettings():Settings|null{const r=this.get('SELECT settings_json FROM store_settings WHERE tenant_id=?',this.tenant);return r?JSON.parse(String(r.settings_json)):null;}
 /** Sellable units by SKU from inventory, after active reservations and unapplied holds. */
 private inventoryAvailable(sku:string){return Number(this.get('SELECT coalesce(sum(available),0) a FROM growth_inventory_available_v1 WHERE tenant_id=? AND sku=?',this.tenant,sku)!.a);}
 private paymentsReady(){return this.integration('payment-requests','growth_payment_status_v1');}
 /** Withdraw the order's payment ask, if any (payment requests then cancels an unpaid payment or flags a paid one). */
 private withdrawAsk(r:Row,at:string){this.run("UPDATE growth_payment_asks SET state='withdrawn',updated_at=? WHERE tenant_id=? AND source='online-store' AND reference=? AND state IN ('asked','taken')",at,this.tenant,String(r.number));}
 settings():Settings{const r=this.get('SELECT settings_json FROM store_settings WHERE tenant_id=?',this.tenant);if(!r)bad('unavailable','The store is not configured.');return JSON.parse(String(r!.settings_json));}
 saveProduct(productId:string,input:unknown,expectedRevision:number){
  validId(productId);const p=onlyKeys(plain(input,'invalid_product'),['sku','name','description','priceMinor','taxBasisPoints','active','trackStock'],'invalid_product');
  for(const k of ['active','trackStock'])if(typeof p[k]!=='boolean')bad('invalid_product',k+' must be true or false.');
  const v={sku:text(p.sku,64,'invalid_product','SKU'),name:text(p.name,200,'invalid_product','Name'),description:optionalText(p.description,2000,'invalid_product')??null,price:minor(p.priceMinor,'Price'),tax:whole(p.taxBasisPoints,0,10000,'invalid_product','Tax rate')};
  return this.tx(()=>{const old=this.get('SELECT revision FROM store_products WHERE tenant_id=? AND id=?',this.tenant,productId);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The product changed; reload.');
   if(this.get('SELECT 1 FROM store_products WHERE tenant_id=? AND sku=? AND id<>?',this.tenant,v.sku,productId))bad('conflict','Another product uses this SKU.');
   if(old)this.run('UPDATE store_products SET sku=?,name=?,description=?,price_minor=?,tax_bp=?,active=?,track_stock=?,revision=revision+1 WHERE tenant_id=? AND id=?',v.sku,v.name,v.description,v.price,v.tax,p.active?1:0,p.trackStock?1:0,this.tenant,productId);
   else this.run('INSERT INTO store_products(tenant_id,id,sku,name,description,price_minor,tax_bp,active,track_stock,stock,revision) VALUES(?,?,?,?,?,?,?,?,?,0,1)',this.tenant,productId,v.sku,v.name,v.description,v.price,v.tax,p.active?1:0,p.trackStock?1:0);
   return {id:productId,revision:expectedRevision+1};});
 }
 /** Set the sellable count of a tracked product (after a delivery or count). */
 setStock(productId:string,count:number){const n=whole(count,0,1e9,'invalid_product','Stock');return this.tx(()=>{if(this.optionalSettings()?.stockAuthority==='inventory')bad('invalid_state','Stock is managed in the inventory module.');const r=this.get('SELECT track_stock FROM store_products WHERE tenant_id=? AND id=?',this.tenant,productId);if(!r)bad('not_found','Product not found.');if(!Number(r!.track_stock))bad('invalid_state','This product does not track stock.');this.run('UPDATE store_products SET stock=? WHERE tenant_id=? AND id=?',n,this.tenant,productId);return {stock:n};});}
 products(includeInactive=false){const fromInventory=this.inventoryAuthority(this.optionalSettings());return this.all(`SELECT * FROM store_products WHERE tenant_id=? ${includeInactive?'':'AND active=1'} ORDER BY name`,this.tenant).map(r=>({id:String(r.id),sku:String(r.sku),name:String(r.name),description:r.description?String(r.description):null,priceMinor:Number(r.price_minor),taxBasisPoints:Number(r.tax_bp),active:!!Number(r.active),trackStock:!!Number(r.track_stock),available:Number(r.track_stock)?(fromInventory?Math.max(0,this.inventoryAvailable(String(r.sku))):Number(r.stock)):null,revision:Number(r.revision)}));}
 storefront(){const s=this.settings();if(!s.open)bad('unavailable','The shop is closed.');return {currency:s.currency,notice:s.notice,pickup:s.pickup,delivery:s.delivery,deliveryFeeMinor:s.deliveryFeeMinor,paymentModes:s.paymentModes,products:this.products().map(({revision:_r,active:_a,...p})=>p)};}
 /** Place an order from server prices. The caller's key makes retries safe and is the customer's private link. */
 place(input:unknown,now:string){
  const o=onlyKeys(plain(input,'invalid_order'),['items','fulfilment','paymentMode','customer','key'],'invalid_order'),key=requestKey(o.key),at=iso(now);
  const c=onlyKeys(plain(o.customer,'invalid_order'),['name','email','phone','address','note'],'invalid_order'),email=text(c.email,254,'invalid_order','Email').toLowerCase();if(!isEmail(email))bad('invalid_order','The email is invalid.');
  const customer={name:text(c.name,120,'invalid_order','Name'),email,phone:optionalText(c.phone,40,'invalid_order')??null,address:optionalText(c.address,300,'invalid_order')??null,note:optionalText(c.note,1000,'invalid_order')??null};
  if(!Array.isArray(o.items)||!o.items.length||o.items.length>50)bad('invalid_order','Choose 1–50 items.');
  const items=(o.items as unknown[]).map(x=>{const i=onlyKeys(plain(x,'invalid_order'),['productId','quantity'],'invalid_order');return {productId:validId(i.productId,'invalid_order'),quantity:whole(i.quantity,1,1000,'invalid_order','Quantity')};});
  if(new Set(items.map(i=>i.productId)).size!==items.length)bad('invalid_order','List each product once.');
  const requestHash=sha(JSON.stringify([items,o.fulfilment,o.paymentMode,customer]));
  return this.tx(()=>{
   const prior=this.get('SELECT id,number,state,request_hash FROM store_orders WHERE tenant_id=? AND link_hash=?',this.tenant,keyHash(key));
   if(prior){if(prior.request_hash!==requestHash)bad('request_conflict','This order key was used for a different order.');return {id:String(prior.id),number:String(prior.number),state:String(prior.state),replayed:true};}
   const s=this.settings();if(!s.open)bad('unavailable','The shop is closed.');
   const fulfilment=oneOf(o.fulfilment,['pickup','delivery'] as const,'invalid_order','Fulfilment');if(!s[fulfilment])bad('invalid_order','That fulfilment option is not offered.');
   if(fulfilment==='delivery'&&!customer.address)bad('invalid_order','Delivery needs an address.');
   const mode=oneOf(o.paymentMode,modes,'invalid_order','Payment mode');if(!s.paymentModes.includes(mode))bad('invalid_order','That payment mode is not offered.');
   if((mode==='pay-on-pickup'&&fulfilment!=='pickup')||(mode==='pay-on-delivery'&&fulfilment!=='delivery'))bad('invalid_order','That payment mode does not match the fulfilment.');
   const fromInventory=this.inventoryAuthority(s),id=newId();
   const lines=items.map(i=>{const p=this.get('SELECT * FROM store_products WHERE tenant_id=? AND id=? AND active=1',this.tenant,i.productId);if(!p)bad('unavailable','A product is no longer available.');
    if(Number(p!.track_stock)&&fromInventory){if(this.inventoryAvailable(String(p!.sku))<i.quantity)bad('insufficient','Not enough stock for '+String(p!.name)+'.');
     this.run("INSERT INTO growth_stock_holds(tenant_id,source,reference,sku,quantity,state,applied,created_at,updated_at) VALUES(?,'online-store',?,?,?,'held',0,?,?)",this.tenant,id,String(p!.sku),i.quantity,at,at);}
    else if(Number(p!.track_stock)){const r=this.run('UPDATE store_products SET stock=stock-? WHERE tenant_id=? AND id=? AND stock>=?',i.quantity,this.tenant,i.productId,i.quantity);if(!Number(r.changes))bad('insufficient','Not enough stock for '+String(p!.name)+'.');}
    return {productId:i.productId,sku:String(p!.sku),description:String(p!.name),quantity:i.quantity,unitMinor:Number(p!.price_minor),taxBasisPoints:Number(p!.tax_bp)};});
   if(fulfilment==='delivery'&&s.deliveryFeeMinor)lines.push({productId:'delivery',sku:'DELIVERY',description:'Delivery',quantity:1,unitMinor:s.deliveryFeeMinor,taxBasisPoints:lines[0].taxBasisPoints});
   const t=inclusiveTotals(lines),number=`${s.prefix}-${String(this.nextNumber('store:order')).padStart(5,'0')}`;
   const snapshot={number,currency:s.currency,fulfilment,paymentMode:mode,...t,lines:t.lines.map((l,i)=>({...l,productId:lines[i].productId,sku:lines[i].sku})),notice:s.notice,placedAt:at};
   this.run("INSERT INTO store_orders(tenant_id,id,number,state,payment_state,payment_mode,fulfilment,customer_json,customer_email,snapshot_json,total_minor,currency,request_hash,link_hash,revision,created_at,updated_at) VALUES(?,?,?,'placed','unpaid',?,?,?,?,?,?,?,?,?,1,?,?)",this.tenant,id,number,mode,fulfilment,JSON.stringify(customer),email,JSON.stringify(snapshot),t.totalMinor,s.currency,requestHash,keyHash(key),at,at);
   // A payment-link order asks payment requests for a payment (and a checkout when a gateway is configured).
   const asked=mode==='payment-link'&&this.paymentsReady();
   if(asked)this.run("INSERT INTO growth_payment_asks(tenant_id,source,reference,amount_minor,currency,description,state,payment_id,created_at,updated_at) VALUES(?,'online-store',?,?,?,?,'asked',NULL,?,?)",this.tenant,number,t.totalMinor,s.currency,'Order '+number,at,at);
   return {id,number,state:'placed',totalMinor:t.totalMinor,currency:s.currency,paymentMode:mode,...(asked?{paymentRequested:true}:{})};
  });
 }
 private row(id:string){const r=this.get('SELECT * FROM store_orders WHERE tenant_id=? AND id=?',this.tenant,id);if(!r)bad('not_found','Order not found.');return r!;}
 /** Cancelling returns stock to whichever authority held it: a line with an inventory hold releases the hold, others restock the store count. */
 private restock(r:Row,at:string){for(const l of JSON.parse(String(r.snapshot_json)).lines){if(l.productId==='delivery')continue;
  if(this.get("SELECT 1 FROM growth_stock_holds WHERE tenant_id=? AND source='online-store' AND reference=? AND sku=?",this.tenant,String(r.id),l.sku))this.run("UPDATE growth_stock_holds SET state='released',updated_at=? WHERE tenant_id=? AND source='online-store' AND reference=? AND sku=? AND state='held'",at,this.tenant,String(r.id),l.sku);
  else this.run('UPDATE store_products SET stock=stock+? WHERE tenant_id=? AND id=? AND track_stock=1',l.quantity,this.tenant,l.productId);}}
 private static flow:Record<string,string[]>={placed:['confirmed','cancelled'],confirmed:['ready','cancelled'],ready:['completed','cancelled'],completed:[],cancelled:[]};
 move(id:string,state:string,expectedRevision:number,now:string){
  const at=iso(now);return this.tx(()=>{const r=this.row(id);if(Number(r.revision)!==expectedRevision)bad('stale_revision','The order changed; reload.');
   if(!(OnlineStore.flow[String(r.state)]??[]).includes(state))bad('invalid_state',`An order cannot move from ${String(r.state)} to ${state}.`);
   if(state==='completed'&&r.payment_state!=='paid')bad('invalid_state','Record the payment before completing the order.');
   if(state==='completed')this.run("UPDATE growth_stock_holds SET state='sold',updated_at=? WHERE tenant_id=? AND source='online-store' AND reference=? AND state='held'",at,this.tenant,id);
   if(state==='cancelled'){this.restock(r,at);this.withdrawAsk(r,at);if(r.payment_state==='paid')this.run("UPDATE store_orders SET payment_state='refunded' WHERE tenant_id=? AND id=?",this.tenant,id);}
   this.run('UPDATE store_orders SET state=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?',state,at,this.tenant,id);return {state,revision:expectedRevision+1};});
 }
 /** Payment is confirmed by staff with evidence (or by a separately verified gateway). */
 markPaid(id:string,evidence:string,expectedRevision:number,by:string,now:string){
  actor(by);const at=iso(now),ev=text(evidence,300,'invalid_request','Evidence');
  return this.tx(()=>{const r=this.row(id);if(Number(r.revision)!==expectedRevision)bad('stale_revision','The order changed; reload.');if(r.state==='cancelled')bad('invalid_state','The order is cancelled.');if(r.payment_state==='paid')return {paymentState:'paid',changed:false};
   this.run("UPDATE store_orders SET payment_state='paid',payment_evidence=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?",ev,at,this.tenant,id);return {paymentState:'paid',changed:true,revision:expectedRevision+1};});
 }
 /** Applies paid payment requests (payments pack, reference = order number) to unpaid orders. Only an exact single match is
  * applied; several payments, a different amount or currency, or a refund are reported for staff and never applied. */
 reconcilePayments(by:string,now:string){
  actor(by);const at=iso(now);if(!this.integration('payment-requests','growth_payment_status_v1'))bad('unavailable','The payment requests module is not available.');
  return this.tx(()=>{const applied:string[]=[],issues:{number:string;problem:string}[]=[];
   for(const o of this.all("SELECT id,number,total_minor,currency FROM store_orders WHERE tenant_id=? AND state<>'cancelled' AND payment_state='unpaid' ORDER BY number",this.tenant)){
    const pays=this.all("SELECT payment_id,currency,paid_minor,refunded_minor FROM growth_payment_status_v1 WHERE tenant_id=? AND reference=? AND state IN ('succeeded','partially_refunded','refunded') ORDER BY payment_id",this.tenant,String(o.number));
    if(!pays.length)continue;if(pays.length>1){issues.push({number:String(o.number),problem:'Several paid payment requests use this order number.'});continue;}
    const p=pays[0];if(String(p.currency)!==String(o.currency)||Number(p.paid_minor)!==Number(o.total_minor)){issues.push({number:String(o.number),problem:'The paid amount or currency differs from the order total.'});continue;}
    if(Number(p.refunded_minor)>0){issues.push({number:String(o.number),problem:'The payment was refunded.'});continue;}
    this.run("UPDATE store_orders SET payment_state='paid',payment_evidence=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?",'payment-request:'+String(p.payment_id),at,this.tenant,String(o.id));applied.push(String(o.number));}
   for(const o of this.all("SELECT number,payment_evidence FROM store_orders WHERE tenant_id=? AND payment_state='paid' AND payment_evidence LIKE 'payment-request:%' ORDER BY number",this.tenant)){
    const p=this.get('SELECT refunded_minor FROM growth_payment_status_v1 WHERE tenant_id=? AND payment_id=?',this.tenant,String(o.payment_evidence).slice(16));
    if(p&&Number(p.refunded_minor)>0)issues.push({number:String(o.number),problem:'The payment was refunded after the order was marked paid.'});}
   return {applied,issues};});
 }
 /** The customer's order view; with payment requests enabled it also shows the payment and its checkout link. */
 view(key:string){const r=this.get('SELECT * FROM store_orders WHERE tenant_id=? AND link_hash=?',this.tenant,keyHash(requestKey(key)));if(!r)bad('not_found','Order not found.');
  const out:Record<string,unknown>={number:String(r!.number),state:String(r!.state),paymentState:String(r!.payment_state),order:JSON.parse(String(r!.snapshot_json))};
  if(String(r!.payment_mode)==='payment-link'&&this.paymentsReady()){const p=this.get("SELECT state,checkout_url FROM growth_payment_status_v1 WHERE tenant_id=? AND reference=? AND state<>'cancelled' ORDER BY payment_id LIMIT 1",this.tenant,String(r!.number));
   out.payment=p?{state:String(p.state),checkoutUrl:p.checkout_url?String(p.checkout_url):null}:{state:'requested',checkoutUrl:null};}
  return out;}
 cancelByKey(key:string,now:string){const at=iso(now);return this.tx(()=>{const r=this.get('SELECT * FROM store_orders WHERE tenant_id=? AND link_hash=?',this.tenant,keyHash(requestKey(key)));if(!r)bad('not_found','Order not found.');
  if(r!.state==='cancelled')return {state:'cancelled',changed:false};if(r!.state!=='placed')bad('invalid_state','The shop has started this order; contact them to change it.');
  this.restock(r!,at);this.withdrawAsk(r!,at);this.run("UPDATE store_orders SET state='cancelled',revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?",at,this.tenant,String(r!.id));return {state:'cancelled',changed:true};});}
 orders(state?:string){if(state)oneOf(state,['placed','confirmed','ready','completed','cancelled'] as const);
  return (state?this.all('SELECT * FROM store_orders WHERE tenant_id=? AND state=? ORDER BY created_at DESC LIMIT 500',this.tenant,state):this.all('SELECT * FROM store_orders WHERE tenant_id=? ORDER BY created_at DESC LIMIT 500',this.tenant)).map(r=>{const c=r.customer_json?JSON.parse(String(r.customer_json)):null;
   return {id:String(r.id),number:String(r.number),state:String(r.state),paymentState:String(r.payment_state),paymentMode:String(r.payment_mode),fulfilment:String(r.fulfilment),customer:c?.name??null,email:c?.email??null,phone:c?.phone??null,address:c?.address??null,totalMinor:Number(r.total_minor),currency:String(r.currency),createdAt:String(r.created_at),revision:Number(r.revision)};});}
 order(id:string){const r=this.row(id);return {...this.orders().find(o=>o.id===id)!,order:JSON.parse(String(r.snapshot_json)),customerDetails:r.customer_json?JSON.parse(String(r.customer_json)):null,paymentEvidence:r.payment_evidence?String(r.payment_evidence):null};}
 exportFor(email:string){const e=text(email,254).toLowerCase();return this.all('SELECT id FROM store_orders WHERE tenant_id=? AND customer_email=?',this.tenant,e).map(r=>this.order(String(r.id)));}
 /** Erasure removes customer details from finished orders; open orders must be completed or cancelled first. Sales lines stay for the accounts. */
 eraseCustomer(email:string){const e=text(email,254).toLowerCase();return this.tx(()=>{
  if(this.get("SELECT 1 FROM store_orders WHERE tenant_id=? AND customer_email=? AND state NOT IN ('completed','cancelled')",this.tenant,e))bad('invalid_state','Finish or cancel this customer’s open orders first.');
  return {erased:Number(this.run('UPDATE store_orders SET customer_json=NULL,customer_email=NULL WHERE tenant_id=? AND customer_email=?',this.tenant,e).changes)};});}
}

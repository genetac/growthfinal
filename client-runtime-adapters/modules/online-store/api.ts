import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {OnlineStore} from './store.ts';

export const store=()=>moduleStore('online-store',(db,tenant)=>new OnlineStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<OnlineStore>={
 module:'online-store',permission:'orders',publicLimit:20,
 queries:{
  orders:{run:({store},p)=>({orders:store.orders(p.get('state')||undefined)})},
  order:{run:({store},p)=>store.order(String(p.get('id')||''))},
  products:{run:({store})=>({products:store.products(true)})},
  export:{owner:true,run:({store},p)=>({orders:store.exportFor(String(p.get('email')||''))})},
 },
 commands:{
  'save-settings':{owner:true,fields:['settings','revision'],run:({store},b:B)=>store.saveSettings(b.settings,b.revision as number)},
  'save-product':{owner:true,fields:['id','product','revision'],run:({store},b:B)=>store.saveProduct(String(b.id),b.product,b.revision as number)},
  'set-stock':{fields:['id','stock'],run:({store},b:B)=>store.setStock(String(b.id),b.stock as number)},
  move:{fields:['id','state','revision'],run:({store,now},b:B)=>store.move(String(b.id),String(b.state),b.revision as number,now)},
  'mark-paid':{fields:['id','evidence','revision'],run:({store,actor,now},b:B)=>store.markPaid(String(b.id),String(b.evidence),b.revision as number,actor,now)},
  'reconcile-payments':{fields:[],run:({store,actor,now})=>store.reconcilePayments(actor,now)},
  'erase-customer':{owner:true,fields:['email'],run:({store},b:B)=>store.eraseCustomer(String(b.email))},
 },
 publicQueries:{storefront:{run:({store})=>store.storefront()}},
 publicCommands:{
  place:{fields:['items','fulfilment','paymentMode','customer','key'],run:({store,now},b:B)=>{const {action:_a,...rest}=b;return store.place(rest,now);}},
  view:{fields:['key'],run:({store},b:B)=>store.view(String(b.key))},
  cancel:{fields:['key'],run:({store,now},b:B)=>store.cancelByKey(String(b.key),now)},
 },
 publicUi:{title:'Shop',intro:'Prices and availability are confirmed when you order. You pay as chosen at checkout; the order is not paid until the shop confirms it.',
  views:[{query:'storefront',title:'Products',columns:[{key:'name',label:'Product'},{key:'description',label:'Details'},{key:'priceMinor',label:'Price',money:'currency'},{key:'available',label:'Available'}]}],
  forms:[{command:'place',title:'Order',intro:'Items as JSON: [{"productId":"bread","quantity":2}]',fields:[{name:'items',label:'Items',kind:'json',required:true},{name:'fulfilment',label:'Fulfilment',kind:'select',options:['pickup','delivery'],required:true},{name:'paymentMode',label:'Payment',kind:'select',options:['pay-on-pickup','pay-on-delivery','bank-transfer','payment-link'],required:true},{name:'customer.name',label:'Name',kind:'text',required:true},{name:'customer.email',label:'Email',kind:'email',required:true},{name:'customer.phone',label:'Phone',kind:'text'},{name:'customer.address',label:'Delivery address',kind:'textarea'},{name:'customer.note',label:'Note',kind:'textarea'},{name:'key',label:'',kind:'key'}],submit:'Place order',done:'Order placed'}]},
 ui:{title:'Online store',intro:'Orders are priced by the server from your product list; stock counts cannot be oversold. With inventory as the stock authority, each order holds stock in inventory, a cancellation releases it, and inventory records the sale when you apply completed orders there. Reconcile payments to apply exactly matching paid payment requests; any difference is listed for you. An order is completed only after its payment is recorded. No message is sent; contact the customer from the order details.',
  views:[{query:'orders',title:'Orders',params:[{name:'state',label:'State',kind:'select',options:['placed','confirmed','ready','completed','cancelled']}],columns:[{key:'number',label:'Order'},{key:'state',label:'State'},{key:'paymentState',label:'Payment'},{key:'paymentMode',label:'Mode'},{key:'fulfilment',label:'Fulfilment'},{key:'customer',label:'Customer'},{key:'phone',label:'Phone'},{key:'totalMinor',label:'Total',money:'currency'}],
   rowActions:[{command:'move',label:'Move',fields:[{name:'state',label:'New state',kind:'select',options:['confirmed','ready','completed','cancelled'],required:true}],map:{id:'id',revision:'revision'}},{command:'mark-paid',label:'Mark paid',fields:[{name:'evidence',label:'Evidence',kind:'text',required:true}],map:{id:'id',revision:'revision'}}]},
   {query:'products',title:'Products',columns:[{key:'sku',label:'SKU'},{key:'name',label:'Name'},{key:'priceMinor',label:'Price'},{key:'active',label:'Active'},{key:'available',label:'Stock'}],rowActions:[{command:'set-stock',label:'Set stock',fields:[{name:'stock',label:'Count',kind:'number',required:true}],map:{id:'id'}}]}],
  forms:[{command:'save-product',owner:true,title:'Product (owner)',fields:[{name:'id',label:'Product ID',kind:'text',required:true},{name:'product.sku',label:'SKU',kind:'text',required:true},{name:'product.name',label:'Name',kind:'text',required:true},{name:'product.description',label:'Description',kind:'textarea'},{name:'product.priceMinor',label:'Price',kind:'money',required:true},{name:'product.taxBasisPoints',label:'Tax (basis points, 2100 = 21%)',kind:'number',required:true},{name:'product.active',label:'For sale',kind:'checkbox'},{name:'product.trackStock',label:'Track stock',kind:'checkbox'},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}]},
   {command:'reconcile-payments',title:'Reconcile payments',fields:[],submit:'Reconcile'},
   {command:'save-settings',owner:true,title:'Shop settings (owner)',fields:[{name:'settings.currency',label:'Currency',kind:'text',required:true,hint:'EUR'},{name:'settings.prefix',label:'Order prefix',kind:'text',required:true,hint:'WEB'},{name:'settings.open',label:'Shop open',kind:'checkbox'},{name:'settings.pickup',label:'Pickup',kind:'checkbox'},{name:'settings.delivery',label:'Delivery',kind:'checkbox'},{name:'settings.deliveryFeeMinor',label:'Delivery fee',kind:'money'},{name:'settings.paymentModes',label:'Payment modes',kind:'list',required:true,hint:'pay-on-pickup, bank-transfer'},{name:'settings.notice',label:'Privacy notice',kind:'textarea',required:true},{name:'settings.stockAuthority',label:'Stock authority',kind:'select',options:['store','inventory'],hint:'inventory: stock is held and sold in the inventory module'},{name:'revision',label:'Current revision (0 first time)',kind:'number',required:true}]}]},
};

import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {InventoryStore} from './store.ts';

export const store=()=>moduleStore('inventory',(db,tenant)=>new InventoryStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<InventoryStore>={
 module:'inventory',permission:'orders',
 queries:{
  stock:{run:({store,now})=>({stock:store.stock(now)})},
  items:{run:({store})=>({items:store.listItems(),locations:store.listLocations()})},
  movements:{run:({store},p)=>({movements:store.movements(String(p.get('itemId')||''))})},
  reservations:{run:({store,now},p)=>{store.expire(now);return {reservations:store.reservations(p.get('state')||'active')};}},
  reconcile:{owner:true,run:({store})=>store.reconcile()},
  holds:{run:({store})=>({holds:store.holds()})},
 },
 commands:{
  'save-item':{owner:true,fields:['id','item','revision'],run:({store,actor,now},b:B)=>store.saveItem(String(b.id),b.item as never,b.revision as number,actor,now)},
  'save-location':{owner:true,fields:['id','name','revision'],run:({store,now},b:B)=>store.saveLocation(String(b.id),String(b.name),b.revision as number,now)},
  record:{fields:['itemId','locationId','kind','quantity','reason','reference','requestKey'],run:({store,actor,now},b:B)=>store.record(b as never,actor,now)},
  transfer:{fields:['itemId','from','to','quantity','requestKey'],run:({store,actor,now},b:B)=>store.transfer(b as never,actor,now)},
  count:{fields:['itemId','locationId','counted','requestKey'],run:({store,actor,now},b:B)=>store.count(b as never,actor,now)},
  reserve:{fields:['itemId','locationId','quantity','minutes','reference','requestKey'],run:({store,now},b:B)=>store.reserve(b as never,now)},
  consume:{fields:['id'],run:({store,actor,now},b:B)=>store.consume(String(b.id),actor,now)},
  release:{fields:['id'],run:({store,actor,now},b:B)=>store.release(String(b.id),actor,now)},
  'apply-holds':{fields:['locationId','requestKey'],run:({store,actor,now},b:B)=>store.applyHolds(b as never,actor,now)},
 },
 ui:{title:'Inventory',intro:'Stock is changed only by recorded movements. Reservations hold stock for an order until it is consumed, released or expires. No POS, payment or catalog is required. When the online store uses inventory as its stock authority, its open orders hold stock here; apply completed orders at the location they shipped from to record the sales once.',
  views:[
   {query:'stock',title:'Stock by location',columns:[{key:'sku',label:'SKU'},{key:'name',label:'Item'},{key:'locationName',label:'Location'},{key:'onHand',label:'On hand'},{key:'reserved',label:'Reserved'},{key:'available',label:'Available'},{key:'lowStock',label:'Low'}],
    rowActions:[{command:'count',label:'Count',fields:[{name:'counted',label:'Counted quantity',kind:'number',required:true},{name:'requestKey',label:'',kind:'key'}],map:{itemId:'itemId',locationId:'locationId'}}]},
   {query:'reservations',title:'Active reservations',columns:[{key:'itemId',label:'Item'},{key:'locationId',label:'Location'},{key:'quantity',label:'Qty'},{key:'reference',label:'Reference'},{key:'expiresAt',label:'Expires'}],
    rowActions:[{command:'consume',label:'Fulfil',map:{id:'id'}},{command:'release',label:'Release',confirm:'Release this reservation?',map:{id:'id'}}]},
   {query:'movements',title:'Movement history',params:[{name:'itemId',label:'Item ID',kind:'text',required:true}],columns:[{key:'at',label:'When'},{key:'kind',label:'Kind'},{key:'quantity',label:'Qty'},{key:'locationId',label:'Location'},{key:'reason',label:'Reason'},{key:'reference',label:'Reference'},{key:'by',label:'By'}]},
   {query:'holds',title:'Online-store holds',columns:[{key:'reference',label:'Order'},{key:'sku',label:'SKU'},{key:'quantity',label:'Qty'},{key:'state',label:'State'},{key:'createdAt',label:'Since'}]},
   {query:'reconcile',title:'Reconciliation (owner)',columns:[{key:'itemId',label:'Item'},{key:'locationId',label:'Location'},{key:'onHand',label:'Balance'},{key:'movementSum',label:'Movements'},{key:'reserved',label:'Reserved'},{key:'activeHolds',label:'Holds'}]},
  ],
  forms:[
   {command:'record',title:'Record a movement',fields:[{name:'itemId',label:'Item ID',kind:'text',required:true},{name:'locationId',label:'Location ID',kind:'text',required:true},{name:'kind',label:'Kind',kind:'select',options:['receive','sell','return','adjust'],required:true},{name:'quantity',label:'Quantity (adjust may be negative)',kind:'number',required:true},{name:'reason',label:'Adjustment reason',kind:'select',options:['damaged','expired','lost','found','correction','other']},{name:'reference',label:'Reference',kind:'text'},{name:'requestKey',label:'',kind:'key'}],submit:'Record',done:'Movement recorded'},
   {command:'apply-holds',title:'Record completed online orders',fields:[{name:'locationId',label:'Shipped from location ID',kind:'text',required:true},{name:'requestKey',label:'',kind:'key'}],submit:'Record sales',done:'Completed orders recorded'},
   {command:'transfer',title:'Transfer between locations',fields:[{name:'itemId',label:'Item ID',kind:'text',required:true},{name:'from',label:'From location',kind:'text',required:true},{name:'to',label:'To location',kind:'text',required:true},{name:'quantity',label:'Quantity',kind:'number',required:true},{name:'requestKey',label:'',kind:'key'}],submit:'Transfer',done:'Transfer recorded'},
   {command:'reserve',title:'Reserve stock',fields:[{name:'itemId',label:'Item ID',kind:'text',required:true},{name:'locationId',label:'Location ID',kind:'text',required:true},{name:'quantity',label:'Quantity',kind:'number',required:true},{name:'minutes',label:'Hold minutes',kind:'number',required:true},{name:'reference',label:'Order reference',kind:'text'},{name:'requestKey',label:'',kind:'key'}],submit:'Reserve',done:'Stock reserved'},
   {command:'save-item',owner:true,title:'Item (owner)',fields:[{name:'id',label:'Item ID',kind:'text',required:true},{name:'item.sku',label:'SKU',kind:'text',required:true},{name:'item.name',label:'Name',kind:'text',required:true},{name:'item.unit',label:'Unit',kind:'text',required:true,hint:'pcs'},{name:'item.reorderLevel',label:'Reorder level',kind:'number',required:true},{name:'item.active',label:'Active',kind:'checkbox'},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}]},
   {command:'save-location',owner:true,title:'Location (owner)',fields:[{name:'id',label:'Location ID',kind:'text',required:true},{name:'name',label:'Name',kind:'text',required:true},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}]},
  ]},
};

import {DatabaseSync} from 'node:sqlite';import {SqliteCatalog} from '../../../client-runtime-adapters/standalone/catalog-node.ts';
export const now='2026-11-03T10:00:00.000Z';
export const draft=(price=1299,sku='SERVICE-1')=>({title:'Consultation',description:'A service.',variants:[{id:'standard',sku,label:'Standard',priceMinor:price,currency:'EUR'}]});
export function fixture(t){const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');const store=new SqliteCatalog(db,'business-a');store.migrate();t.after(()=>db.close());return {db,store};}

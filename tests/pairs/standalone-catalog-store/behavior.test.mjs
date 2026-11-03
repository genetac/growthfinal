import test from 'node:test';import assert from 'node:assert/strict';import {fixture,draft,now} from './helpers.mjs';

test('a standalone catalog publishes an immutable price snapshot separately from later draft changes',t=>{
 const {store}=fixture(t);assert.deepEqual(store.save('consult',draft(),0,'catalog-save-0001','owner',now),{id:'consult',revision:1,replayed:false});assert.equal(store.getPublic('consult'),null);
 assert.equal(store.change('consult','publish',1,'catalog-publish-0001','owner',now).revision,2);const published=store.getPublic('consult');assert.equal(published.variants[0].priceMinor,1299);assert.equal('sku' in published.variants[0],false);
 store.save('consult',draft(1599),2,'catalog-save-0002','owner',now);assert.equal(store.getAdmin('consult').draft.variants[0].priceMinor,1599);assert.equal(store.getPublic('consult').variants[0].priceMinor,1299);
 store.change('consult','publish',3,'catalog-publish-0002','owner',now);assert.equal(store.getPublic('consult').variants[0].priceMinor,1599);assert.equal(store.history('consult').find(h=>h.revision===2).published.variants[0].priceMinor,1299);
});
test('same-key retries return the same revision and archived products can be restored privately',t=>{
 const {store}=fixture(t),first=store.save('consult',draft(),0,'catalog-save-0001','owner',now);assert.deepEqual(store.save('consult',draft(),0,'catalog-save-0001','owner',now),{...first,replayed:true});
 store.change('consult','publish',1,'catalog-publish-0001','owner',now);store.change('consult','archive',2,'catalog-archive-0001','owner',now);assert.equal(store.getPublic('consult'),null);assert.equal(store.getAdmin('consult').archived,true);
 store.change('consult','restore',3,'catalog-restore-0001','owner',now);assert.equal(store.getAdmin('consult').archived,false);assert.equal(store.getPublic('consult'),null);assert.deepEqual(store.history('consult').map(x=>x.action),['restore','archive','publish','save']);
});
test('public and staff listings paginate independently without exposing drafts or staff metadata',t=>{
 const {store}=fixture(t);for(const id of ['alpha','bravo','charlie'])store.save(id,draft(1000,'SKU-'+id),0,'create-'+id+'-0001','owner',now);
 store.change('alpha','publish',1,'publish-alpha-01','owner',now);store.change('charlie','publish',1,'publish-charlie-1','owner',now);
 const first=store.listPublic('',1);assert.deepEqual(first.items.map(x=>x.id),['alpha']);assert.equal(first.nextAfter,'alpha');assert.deepEqual(store.listPublic(first.nextAfter,1).items.map(x=>x.id),['charlie']);assert.equal('updatedBy' in first.items[0],false);
 assert.deepEqual(store.listAdmin('',2).items.map(x=>x.id),['alpha','bravo']);assert.equal(store.listAdmin('',2).nextAfter,'bravo');
});

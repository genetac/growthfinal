import test from 'node:test';import assert from 'node:assert/strict';
import {detectBusinessType,typePrice,moduleFits,moduleRecommended,typeScope,businessTypes,moduleBasePrice} from '../../../lib/module-business-pricing.ts';
test('the first page category is read in Lithuanian and English',()=>{
 const cases=[['Sporto klubas ir jogos studija','fitness'],['Grožio salonas, manikiūras','beauty'],['Stogų ir apdailos darbai','trades'],['Libano virtuvės restoranas','restaurant'],['Dental clinic','health'],['Viešbutis prie ežero','accommodation'],['Advokatų kontora','services'],['Online shop for books','retail'],['Anglų kalbos kursai','education']];
 for(const [category,type] of cases)assert.equal(detectBusinessType({category}).type,type,category);
 assert.deepEqual(detectBusinessType({category:'',name:'Kavinė Ąžuolas'}),{type:'restaurant',matched:'Kavin',source:'name'});
});
test('each module is priced per business type: its own price where it fits, a custom quote where it does not, the owner override above both',()=>{
 assert.deepEqual(typePrice('loyalty','fitness',590),{amount:590,source:'module',fits:true,recommended:false},'loyalty now fits every business type');
 assert.deepEqual(typePrice('restaurant-menu','fitness',290),{amount:null,source:'custom-quote',fits:false,recommended:false});
 assert.equal(typePrice('restaurant-menu','restaurant',290).recommended,true);
 assert.deepEqual(typePrice('loyalty','fitness',590,{amount:690}),{amount:690,source:'override',fits:true,recommended:false});
 assert.equal(typePrice('loyalty','beauty',590,{amount:null}).amount,null,'an owner can make any type a custom quote');
 assert.equal(moduleBasePrice('crm',1200),1200,'a saved welcome price wins over the proposal');assert.equal(moduleBasePrice('crm',null),1490);
 assert.equal(businessTypes.length,12);assert.equal(moduleFits('memberships','fitness'),true);assert.equal(moduleRecommended('memberships','fitness'),true);
});
test('loyalty scope per business type comes from the same presets the Node kit uses',()=>{
 const gym=typeScope('loyalty','fitness','en').join(' '),health=typeScope('loyalty','health','en').join(' ');
 assert.match(gym,/Visit \/ check-in \(\+2, 1 stamp\)/);assert.match(gym,/at risk after 10 d/);assert.match(health,/Points start switched off/);
 assert.match(typeScope('restaurant-menu','fitness','en').join(' '),/separate quote/);
});

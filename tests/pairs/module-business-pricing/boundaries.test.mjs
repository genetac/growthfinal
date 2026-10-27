import test from 'node:test';import assert from 'node:assert/strict';
import {detectBusinessType,validateTypePriceInput,typePrice} from '../../../lib/module-business-pricing.ts';
test('price input is validated: known module, known type, a bounded number, null or reset',()=>{
 assert.deepEqual(validateTypePriceInput({moduleId:'crm',businessType:'beauty',amount:990}),{moduleId:'crm',businessType:'beauty',amount:990});
 assert.equal(validateTypePriceInput({moduleId:'crm',businessType:'beauty',amount:null}).amount,null);
 assert.equal(validateTypePriceInput({moduleId:'crm',businessType:'beauty',amount:'reset'}).amount,'reset');
 for(const bad of [{moduleId:'nope',businessType:'beauty',amount:1},{moduleId:'crm',businessType:'casino',amount:1},{moduleId:'crm',businessType:'beauty',amount:-1},{moduleId:'crm',businessType:'beauty',amount:2e6},{moduleId:'crm',businessType:'beauty',amount:'12'},{moduleId:'crm',businessType:'beauty',amount:Number.NaN},null])assert.throws(()=>validateTypePriceInput(bad));
});
test('detection never guesses from nothing and ignores oversized input',()=>{
 assert.deepEqual(detectBusinessType({}),{type:'general',matched:null,source:'none'});
 assert.equal(detectBusinessType({category:'Mūsų įmonė'}).type,'general');
 assert.equal(detectBusinessType({category:'x'.repeat(600)+' restoranas'}).type,'general','only the first 500 characters are read');
 assert.equal(detectBusinessType({category:'Sporto klubas',name:'Kavinė'}).type,'fitness','the category wins over the name');
});
test('a module without a base price never shows an invented amount',()=>{
 assert.deepEqual(typePrice('crm','beauty',null),{amount:null,source:'custom-quote',fits:true,recommended:true});
});

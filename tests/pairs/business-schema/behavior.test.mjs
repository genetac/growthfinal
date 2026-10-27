import test from 'node:test';import assert from 'node:assert/strict';import {buildBusinessSchema} from '../../../lib/business-schema.ts';
const base={kind:'restaurant',name:'Example Restaurant',url:'https://example.invalid/',phone:'+37060000000',street:'Sample 1',city:'Example',postal:'00100',country:'LT',publicAddress:true,factsConfirmed:true};
test('confirmed restaurant data becomes a bounded JSON-LD draft',()=>{
 const result=buildBusinessSchema(base);assert.equal(result.ok,true);const data=JSON.parse(result.json);assert.equal(data['@type'],'Restaurant');assert.equal(data.name,base.name);assert.deepEqual(data.address,{'@type':'PostalAddress',streetAddress:'Sample 1',addressLocality:'Example',postalCode:'00100',addressCountry:'LT'});assert.match(result.script,/application\/ld\+json/);assert.equal('aggregateRating' in data,false);assert.equal('openingHoursSpecification' in data,false);
});
test('different industries receive suitable types and non-public addresses remain absent',()=>{
 for(const [kind,type] of [['construction','GeneralContractor'],['carpentry','HomeAndConstructionBusiness'],['logistics','LocalBusiness'],['general','LocalBusiness']])assert.equal(JSON.parse(buildBusinessSchema({...base,kind}).json)['@type'],type);
 const result=buildBusinessSchema({...base,publicAddress:false});const data=JSON.parse(result.json);assert.equal(data['@type'],'Organization');assert.equal('address' in data,false);
});

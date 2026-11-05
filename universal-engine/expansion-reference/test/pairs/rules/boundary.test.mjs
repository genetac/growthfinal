import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateRule} from '../../../src/rules.mjs';
import {reviewAdapter} from '../../../src/adapters.mjs';
test('unknown, stale and unit mismatch never display a successful evaluation',()=>{
 const rule={id:'stock',operator:'lt',threshold:'5',unit:'pieces'};
 assert.equal(evaluateRule(rule,null,10).status,'unknown');
 assert.equal(evaluateRule(rule,{quality:'fresh',freshUntilMs:5,value:'4',unit:'pieces'},10).status,'unknown');
 assert.equal(evaluateRule(rule,{quality:'fresh',freshUntilMs:20,value:'4',unit:'boxes'},10).status,'unknown');
 assert.throws(()=>evaluateRule({...rule,operator:'eval'},null,10),/invalid rule/);
});
test('unknown providers and untrusted account data cannot be registered',()=>{
 assert.throws(()=>reviewAdapter({id:'made-up',mode:'write',operations:['send'],accountRef:'demo'}));
 assert.throws(()=>reviewAdapter({id:'stripe',mode:'write',operations:[],accountRef:'demo'}));
});

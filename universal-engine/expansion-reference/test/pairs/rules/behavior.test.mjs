import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateRule} from '../../../src/rules.mjs';
import {reviewAdapter,simulateProviderOutcome} from '../../../src/adapters.mjs';
test('a threshold can propose review but cannot execute an action',()=>{
 const out=evaluateRule({id:'open-issues',operator:'gt',threshold:'2',unit:'items'},{quality:'fresh',freshUntilMs:2000,unit:'items',value:'3'},1000);
 assert.equal(out.status,'triggered');assert.equal(out.action,'propose-review');
});
test('provider descriptors and simulations never activate a connection',()=>{
 assert.equal(reviewAdapter({id:'stripe',mode:'write',operations:['payment.review'],accountRef:'demo'}).activationReady,false);
 assert.equal(simulateProviderOutcome('timeout-after-possible-acceptance').state,'uncertain');
});

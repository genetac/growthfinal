import test from 'node:test';
import assert from 'node:assert/strict';
import {parseModuleCsv} from '../../../src/csv-import.mjs';
import {harness} from '../../../fixtures/workflow-harness.mjs';
test('CSV parser handles quoting, escaped quotes, semicolon choices and exact minor-unit strings',()=>{
 const result=parseModuleCsv({moduleId:'goals-feedback',delimiter:';',csv:'goalId;ownerId;title;reviewDate\r\ng1;owner;"A; goal with ""quotes""";2026-11-20\r\n'});assert.equal(result.records[0].title,'A; goal with "quotes"');const cash=parseModuleCsv({moduleId:'cash-flow',csv:'scenarioId,currency,openingMinor,asOf,horizon\ns1,EUR,9007199254740993000,2026-01-01,2026-12-01\n'});assert.equal(cash.records[0].openingMinor,'9007199254740993000');
});
test('CSV import is all-or-nothing and identical retry cannot duplicate imported records',()=>{const h=harness('cash-flow');try{const a={...h.command(),moduleId:'cash-flow',delimiter:',',csv:'scenarioId,currency,openingMinor,asOf,horizon\ns1,EUR,100,2026-01-01,2026-12-01\ns2,EUR,200,2026-01-01,2026-12-01'};assert.equal(h.w.importCsv(a).imported,2);assert.deepEqual(h.w.importCsv(a).items.map(x=>x.recordId),['s1','s2']);assert.equal(h.w.listRecords(h.scope).items.length,3);}finally{h.w.close();}});

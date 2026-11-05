import test from 'node:test';
import assert from 'node:assert/strict';
import {parseModuleCsv} from '../../../src/csv-import.mjs';
import {harness} from '../../../fixtures/workflow-harness.mjs';
test('CSV rejects mismatched headers, malformed quoting, fractional quantities and oversized files',()=>{
 for(const csv of ['unknown,title\nx,y','goalId,ownerId,title,reviewDate\ng1,owner,"Unclosed,2026-11-20','goalId,ownerId,title,reviewDate\ng1,owner,"Title"outside,2026-11-20','x'.repeat(30001)])assert.throws(()=>parseModuleCsv({moduleId:'goals-feedback',csv}),/CSV/);
 assert.throws(()=>parseModuleCsv({moduleId:'fx-exposure',csv:'exposureId,sourceCurrency,targetCurrency,sourceMinor,rateNumerator,rateDenominator\nx,EUR,USD,100,1.5,1'}),/whole-number/);
});
test('an existing identity rolls back every earlier row of an import and leaves no batch receipt',()=>{const h=harness('cash-flow');try{const a={...h.command(),moduleId:'cash-flow',delimiter:',',csv:'scenarioId,currency,openingMinor,asOf,horizon\nnew1,EUR,100,2026-01-01,2026-12-01\nsample,EUR,100,2026-01-01,2026-12-01'};assert.throws(()=>h.w.importCsv(a),/stale record revision/);assert.equal(h.w.listRecords(h.scope).items.length,1);assert.equal(h.w.db.prepare('SELECT COUNT(*) AS n FROM mw_commands WHERE command_key=?').get(a.commandKey).n,0);}finally{h.w.close();}});

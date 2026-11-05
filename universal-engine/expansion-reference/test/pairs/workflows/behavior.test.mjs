import test from 'node:test';
import assert from 'node:assert/strict';
import {stories} from '../../../fixtures/workflow-stories.mjs';
import {harness} from '../../../fixtures/workflow-harness.mjs';
for(const [id,s] of Object.entries(stories))test(`${id}: evidence-backed domain workflow reaches ${s.state}`,()=>{
 const h=harness(id);try{const result=h.run();assert.equal(result.state,s.state);assert.equal(result.revision,s.steps.length+1);assert.equal(result.assurance.evidenceCurrent,true);assert.equal(result.assurance.providerVerified,false);const events=h.f.listWorkflowEvents({...h.scope,limit:100});assert.equal(events.items.length,s.steps.length+1);assert.equal(events.items.at(-1).to,s.state);
  if(id==='cash-flow')assert.equal(result.facts.varianceMinor,'-10');
  if(id==='spend-control')assert.equal(result.facts.position.availableMinor,'8550');
  if(id==='supplier-management'){assert.equal(result.facts.quotedTotalMinor,'375');assert.equal(result.facts.receivedUnits,3);}
  if(id==='process-insights')assert.equal(result.facts.elapsedMs,3600000);
  if(id==='logistics')assert.equal(result.facts.onTimeInFull,true);
  if(id==='demand-planning'){assert.equal(result.facts.models.naive.backtest.sampleSize,2);assert.equal(result.facts.models.naive.backtest.bias,'-4');}
  if(id==='sustainability-records')assert.equal(result.facts.result.roundedUnits,'6250');
  if(id==='risk-register')assert.equal(result.facts.residualScore,6);
  if(id==='continuity')assert.equal(result.facts.targetsMet,true);
 }finally{h.w.close();}
});

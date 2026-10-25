import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {buildClientReportDefinition}=await import('../../lib/content-intelligence/generators/client-report.ts');
test('CSI10: unmeasured report metrics cannot contain invented numeric values',()=>{assert.throws(()=>buildClientReportDefinition({workspaceId:'a',businessId:'b',businessName:'Synthetic',language:'en',audience:'Owner',requestedBy:'owner',reportPeriod:'October',groundingContext:{workspaceId:'a',businessId:'b'},items:[{id:'x',state:'not-measured',label:'Traffic',text:'Unknown',value:500}]}),/NOT_MEASURED/);});

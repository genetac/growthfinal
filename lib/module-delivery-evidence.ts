/** Operator-recorded evidence, scoped to one project/module/build/configuration. */
import {moduleContract} from './module-contract.ts';
import {requiredText,text,timestamp,type ProjectEvent} from './project-operations-contract.ts';
export const moduleEvidenceKinds=['controlled','intended-runtime','provider'] as const;
const integrationPattern=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
function integrationRequirements(value:unknown):string[]{
 if(!Array.isArray(value)||value.length>20||value.some(v=>typeof v!=='string'||!integrationPattern.test(v))||new Set(value).size!==value.length)throw Error('Choose up to 20 unique integration identifiers without credentials.');
 return [...value].sort();
}
function recordedRequirements(value:unknown):string[]|null{try{return integrationRequirements(value);}catch{return null;}}
function latestEvent(events:ProjectEvent[]){return events.reduce<ProjectEvent|undefined>((latest,event)=>!latest||event.revision>latest.revision?event:latest,undefined);}
export function normalizeModuleQualification(raw:Record<string,unknown>){
 const moduleId=requiredText(raw.moduleId,'Module',100),c=moduleContract(moduleId),runtime=String(raw.runtime||'');
 if(!['node','php','external-service'].includes(runtime))throw Error('Choose a qualification runtime.');
 if(c.deferred)throw Error('General AI OS modules remain reference-only.');
 // Absence preserves old command fingerprints. An old provider qualification is
 // retained as history but cannot satisfy the new per-integration gate.
 const declared=Object.hasOwn(raw,'providerRequirements'),requirements=declared?integrationRequirements(raw.providerRequirements):undefined;
 if(declared&&c.requiresProviderEvidence&&!requirements?.length)throw Error('List each required provider integration before qualification.');
 return {moduleId,contractVersion:c.version,scopeVersion:c.scopeVersion,runtime,build:requiredText(raw.build,'Build/source revision',160),configuration:requiredText(raw.configuration,'Configuration revision',160),system:requiredText(raw.system,'Client system / environment',200),presetReference:c.presetRequired?requiredText(raw.presetReference,'Working supported preset evidence',600):text(raw.presetReference,600),capacityReference:requiredText(raw.capacityReference,'Delivery capacity / approved scope reference',600),isolationReference:requiredText(raw.isolationReference,'Client identity, data and permission isolation evidence',600),recoveryReference:requiredText(raw.recoveryReference,'Recovery and handover reference',600),status:'operator-qualified',verification:'Recorded references require review; this is not provider or client acceptance.',...(requirements?{providerRequirements:requirements}:{})};
}
export function normalizeModuleCheck(raw:Record<string,unknown>,at:string){const moduleId=requiredText(raw.moduleId,'Module',100),c=moduleContract(moduleId),check=c.checks.find(row=>row.id===raw.checkId);if(!check)throw Error('Choose a check in the current module contract.');if(raw.contractVersion!==c.version||raw.scopeVersion!==c.scopeVersion)throw Error('Module scope changed. Reload the checks.');if(c.deferred)throw Error('General AI OS modules remain reference-only.');const result=String(raw.result),kind=String(raw.kind),runtime=String(raw.runtime);if(!['passed','failed','blocked'].includes(result))throw Error('Choose passed, failed or blocked.');if(!moduleEvidenceKinds.includes(kind as typeof moduleEvidenceKinds[number]))throw Error('Choose the evidence environment.');if(!['node','php','external-service'].includes(runtime))throw Error('Choose the tested runtime.');const observedAt=timestamp(raw.observedAt);if(Date.parse(observedAt)>Date.parse(at)+300000)throw Error('A result cannot be observed in the future.');return {moduleId,checkId:check.id,contractVersion:c.version,scopeVersion:c.scopeVersion,expected:check.expected,actual:requiredText(raw.actual,'Actual observed result',1800),result,kind,runtime,build:requiredText(raw.build,'Tested build',160),configuration:requiredText(raw.configuration,'Tested configuration',160),system:requiredText(raw.system,'Tested client system / environment',200),observedAt,sourceReference:requiredText(raw.sourceReference,'Source or execution receipt',700),providerReference:kind==='provider'?requiredText(raw.providerReference,'Provider receipt',700):text(raw.providerReference,700),exceptions:result==='passed'?text(raw.exceptions,1200):requiredText(raw.exceptions,'Failure / blocked disposition',1200),failureOwner:requiredText(raw.failureOwner,'Result / recovery owner',254),recheckAfter:timestamp(raw.recheckAfter,true),verification:'Operator-recorded observation; a controlled result does not establish intended-runtime or provider acceptance.'};}

/** Record one integration result against the exact immutable qualification. */
export function normalizeModuleProviderCheck(raw:Record<string,unknown>,at:string,qualification:ProjectEvent,businessId:string,commandId:string){
 const allowed=['moduleId','qualificationId','integrationId','result','observedAt','sourceReference','providerReference','actual','exceptions','failureOwner','recheckAfter'];
 if(Object.keys(raw).some(k=>!allowed.includes(k)))throw Error('Provider check contains unsupported fields.');
 const q=qualification.payload,moduleId=requiredText(raw.moduleId,'Module',100),qualificationId=requiredText(raw.qualificationId,'Qualification',200),integrationId=typeof raw.integrationId==='string'?raw.integrationId:'',requirements=recordedRequirements(q.providerRequirements);
 if(!integrationPattern.test(integrationId))throw Error('Choose a valid integration identifier.');
 if(qualification.type!=='module-qualification'||qualification.id!==qualificationId||q.moduleId!==moduleId||q.businessId!==businessId||!requirements?.includes(integrationId))throw Error('Choose an integration in this business and qualification.');
 const result=String(raw.result||'');if(!['passed','failed','blocked'].includes(result))throw Error('Choose passed, failed or blocked.');
 const observedAt=timestamp(raw.observedAt),recheckAfter=timestamp(raw.recheckAfter,true);
 if(Date.parse(observedAt)>Date.parse(at)+300000)throw Error('A result cannot be observed in the future.');
 if(recheckAfter&&recheckAfter<=observedAt)throw Error('A recheck must follow the observation.');
 return {moduleId,qualificationId,integrationId,commandId,businessId,contractVersion:q.contractVersion,scopeVersion:q.scopeVersion,runtime:q.runtime,build:q.build,configuration:q.configuration,system:q.system,result,observedAt,
  sourceReference:requiredText(raw.sourceReference,'Source or execution receipt',700),providerReference:result==='passed'?requiredText(raw.providerReference,'Provider receipt',700):text(raw.providerReference,700),
  actual:requiredText(raw.actual,'Actual observation',1800),exceptions:result==='passed'?text(raw.exceptions,1200):requiredText(raw.exceptions,'Failure / blocked disposition',1200),failureOwner:requiredText(raw.failureOwner,'Result / recovery owner',254),recheckAfter,
  verification:'Operator-recorded provider result for the declared integration; the receipt is not independently verified.'};
}
export function moduleEvidenceState(events:ProjectEvent[],moduleId:string,at=new Date().toISOString(),businessId?:string){
 const contract=moduleContract(moduleId),qualifications=events.filter(e=>e.type==='module-qualification'&&e.payload.moduleId===moduleId),qualification=latestEvent(qualifications),q=qualification?.payload;
 const current=!!q&&q.contractVersion===contract.version&&q.scopeVersion===contract.scopeVersion&&(!businessId||q.businessId===businessId);
 const matches=(e:ProjectEvent)=>current&&e.payload.contractVersion===contract.version&&e.payload.scopeVersion===contract.scopeVersion&&['businessId','runtime','build','configuration','system'].every(k=>e.payload[k]===q?.[k]);
 const records=events.filter(e=>e.type==='module-check'&&e.payload.moduleId===moduleId),checks=contract.checks.map(check=>{const record=latestEvent(records.filter(e=>e.payload.checkId===check.id&&matches(e))),expired=!!record?.payload.recheckAfter&&String(record.payload.recheckAfter)<=at;return {...check,record:record||null,state:expired?'recheck-due':record?String(record.payload.result):'not-run'};});
 const requirements=recordedRequirements(q?.providerRequirements),providerRecords=events.filter(e=>e.type==='module-provider-check'&&e.payload.moduleId===moduleId);
 const providers=(requirements||[]).map(integrationId=>{const record=latestEvent(providerRecords.filter(e=>e.payload.integrationId===integrationId&&e.payload.qualificationId===qualification?.id&&matches(e))),expired=!!record?.payload.recheckAfter&&String(record.payload.recheckAfter)<=at;return {integrationId,record:record||null,state:expired?'recheck-due':record?String(record.payload.result):'not-run'};});
 const malformedRequirements=!!q&&Object.hasOwn(q,'providerRequirements')&&requirements===null;
 const providerEvidenceSatisfied=!malformedRequirements&&(!contract.requiresProviderEvidence||!!requirements?.length)&&providers.every(p=>p.state==='passed'&&!!p.record?.payload.providerReference&&!p.record?.payload.exceptions);
 const ready=current&&providerEvidenceSatisfied&&checks.every(c=>c.state==='passed'&&c.record?.payload.kind==='intended-runtime'&&!c.record?.payload.exceptions);
 const acceptance=latestEvent(events.filter(e=>e.type==='module-client-acceptance'&&e.payload.moduleId===moduleId&&e.payload.qualificationId===qualification?.id));
 const accepted=ready&&!!acceptance&&checks.every(c=>c.record!.revision<acceptance.revision)&&providers.every(p=>p.record!.revision<acceptance.revision);
 return {moduleId,contract,qualification:qualification||null,qualificationCurrent:current,providerRequirementsDeclared:requirements!==null,providers,providerEvidenceSatisfied,checks,staleRecords:records.filter(e=>!matches(e)).length,readyForClientReview:ready,clientAcceptance:acceptance||null,clientAccepted:accepted,state:accepted?'client acceptance recorded':ready?'runtime evidence recorded; client review pending':current?'qualified source; checks pending':'qualification required',boundary:'These records report an operator’s observations and declared integrations. No provider is executed or independently certified, and the list is not automatically compared with the running configuration.'};
}

/** Candidate Node 24 API. Compile these declarations against the integrating host before accepting its build. */
import type {Buffer} from 'node:buffer';
import type {Server} from 'node:http';
export type MinorUnits = string;
export type Runtime = 'node' | 'php';
export type PlannedMode = 'manual' | 'import' | 'connected';
export type FindingState = 'new' | 'assigned' | 'in_progress' | 'verification_pending' | 'closed' | 'reopened';
export interface TrustedHostContext { tenantId: string; actorId: string }
export interface CareObservation {
 installationId: string; checkId: string; sourceId: string;
 result: 'pass' | 'fail' | 'unknown'; observedAt: string;
 maxAgeSeconds: number; summary: string;
}
export interface Finding {tenant: string; installation_id: string; check_id: string; status: FindingState; assigned_to: string | null; latest_observation_id: string; verification_after_ms: number | null; revision: number}
export interface Blueprint {id: string; record: string; fields: Record<string,string>; events: string[]; checks: string[]; invariants: string[]; proof: string[]; calculations: string[]; status:'manual-workflow-candidate'; runtimeImplementation:'node-manual-workflows';fullBusinessCapabilityImplemented:false}
export declare function listBlueprints(): Array<{id:string;record:string;status:'manual-workflow-candidate'}>;
export declare function getBlueprint(id:string): Blueprint;
export declare function validateBlueprintInput(id:string,input:Record<string,unknown>):{valid:boolean;errors:string[];status:'design-input-check-only';businessRulesVerified:false;providerVerified:false};
export declare function evaluateRule(rule:{id:string;operator:'gt'|'gte'|'eq'|'lt'|'lte';threshold:string;unit:string},observation:{quality:'fresh'|'stale'|'unknown';freshUntilMs:number;value:string;unit:string}|null,nowMs?:number):Record<string,unknown>;
export declare function reviewAdapter(input:{id:string;mode:'read'|'write';operations:string[];accountRef:string}):Record<string,unknown>;
export declare function simulateProviderOutcome(scenario:'accepted'|'rejected-before-send'|'timeout-after-possible-acceptance'):Record<string,unknown>;
export declare function getCatalog():{existingAreas:string[];candidateCapabilities:Array<Record<string,unknown>>;engines:Array<Record<string,unknown>>};
export declare function planSelection(input:{selected:Array<{id:string;mode:PlannedMode}>;connections?:Array<{from:string;to:string}>;runtime?:Runtime}):{runtime:Runtime;selected:Array<Record<string,unknown>>;connections:Array<Record<string,unknown>>;autoSelectedBusinessModules:string[];technicalFoundations:string[];activationReady:false;blockers:string[]};
export declare function documentTotals(input:{unitMinor:MinorUnits;quantity:number;discountBps:number;taxBps:number;currency:string}):{currency:string;rawMinor:MinorUnits;discountMinor:MinorUnits;netMinor:MinorUnits;taxMinor:MinorUnits;grossMinor:MinorUnits;policy:string};
export declare function integer(value:unknown,name?:string,limits?:{min?:number|string|null;max?:number|string|null}):bigint;
export declare function remainingDue(input:{invoiceMinor:MinorUnits;creditsMinor:MinorUnits;paidMinor:MinorUnits;currency:string}):{currency:string;dueMinor:MinorUnits;overpaymentMinor:MinorUnits};
export declare function settlement(input:{capturedMinor:MinorUnits;refundsMinor:MinorUnits;feesMinor:MinorUnits;adjustmentsMinor?:MinorUnits;currency:string}):{currency:string;expectedNetMinor:MinorUnits;note:string};
export declare function cashScenario(input:{currency:string;openingMinor:MinorUnits;asOf:string;horizon:string;flows:Array<{id:string;economicEventId:string;date:string;currency:string;direction:'in'|'out';kind:'actual'|'committed'|'forecast';quality:'fresh'|'stale'|'unknown';amountMinor:MinorUnits}>}):Record<string,unknown>;
export declare function convertFx(input:{sourceMinor:MinorUnits;sourceExponent:number;targetExponent:number;sourcePerTargetNumerator:MinorUnits;sourcePerTargetDenominator:MinorUnits;sourceCurrency:string;targetCurrency:string}):{sourceCurrency:string;targetCurrency:string;targetMinor:MinorUnits;rateDirection:string;quality:'scenario'};
export declare function budgetAvailability(input:{budgetMinor:MinorUnits;actualMinor:MinorUnits;commitmentsMinor:MinorUnits;currency:string}):{currency:string;availableMinor:MinorUnits};
export declare function inventoryPosition(input:{opening:number;receipts:number;consumption:number;adjustment?:number;reserved:number;unusable:number}):{onHand:string;available:string};
export declare function replenishment(input:{dailyDemand:number;leadDays:number;safetyStock:number;inventoryPosition:number;targetLevel:number;packSize:number;minOrder?:number}):{reorderPoint:string;triggered:boolean;proposedUnits:string;status:'review-required'};
export declare function forecastAccuracy(input:{actual:number[];forecast:number[]}):{wapePercent:string|null;wapeStatus:string;mae:string;bias:string;sampleSize:number};
export declare function utilization(input:{occupied:number;capacity:number}):{percent:string};
export declare function onTimeInFull(input:{met:number;eligible:number}):{percent:string;met:string;eligible:string};
export interface CalendarInput {start:string;end:string;timeZone:string;workingDays?:number[];startMinute?:number;endMinute?:number;holidays?:string[]}
export declare function businessDuration(input:CalendarInput):{elapsedMinutes:number;businessMinutes:number;timeZone:string;resolution:string;note:string};
export declare const staffedResponseDuration:typeof businessDuration;
export declare function serviceObjective(input:{total:number;bad:number;targetBps:number}):{successPercent:string;allowedBadEvents:string;remainingBadEvents:string;burnRate:string};
export declare function riskEstimate(input:{likelihoodScore:number;impactScore:number;probabilityNumerator:number;probabilityDenominator:number;lossMinor:MinorUnits;currency:string}):{ordinalScore:string;expectedLossMinor:MinorUnits;currency:string;classification:string};
export declare function recovery(input:{incident:string;checkpoint:string;verified:string}):{dataGapMilliseconds:number;recoveryMilliseconds:number};
export declare function carePriceFloor(input:{costMinor:MinorUnits;targetMarginBps:number;currency:string}):{currency:string;minimumPriceMinor:MinorUnits;classification:string};
export declare function realizedRoi(input:{contributionMinor:MinorUnits;savingsMinor:MinorUnits;costMinor:MinorUnits;currency:string}):{currency:string;netBenefitMinor:MinorUnits;roiPercent:string;classification:string};
export declare function monitoringCoverage(input:{passed:number;failed:number;missing:number}):Record<string,unknown>;
export declare function smsEstimate(input:{message:string;currency:string;segmentPriceMinor?:MinorUnits;gsmSingle?:number;gsmMulti?:number;unicodeSingle?:number;unicodeMulti?:number}):{encoding:string;units:number;segments:number;estimatedCostMinor:MinorUnits;currency:string;classification:string};
export declare const calculationIds:readonly string[];
export declare class CareStore {
 constructor(path?:string,options?:{clock?:()=>number});
 close():void;
 createInstallation(tenant:string,commandKey:string,input:{installationId:string;name:string}):Record<string,unknown>;
 recordObservation(tenant:string,commandKey:string,input:CareObservation & {actor:string}):Record<string,unknown>;
 assign(tenant:string,commandKey:string,input:{installationId:string;checkId:string;assignee:string;actor:string}):Finding;
 startWork(tenant:string,commandKey:string,input:{installationId:string;checkId:string;actor:string}):Finding;
 requestVerification(tenant:string,commandKey:string,input:{installationId:string;checkId:string;actor:string;remedy:string}):Finding;
 verify(tenant:string,commandKey:string,input:{installationId:string;checkId:string;observationId:string;actor:string}):Finding;
 getFinding(tenant:string,installationId:string,checkId:string):Finding|null;
 getCheckStatus(tenant:string,installationId:string,checkId:string):Record<string,unknown>;
 listObservations(tenant:string,installationId:string,checkId:string):Array<Record<string,unknown>>;
 listEvents(tenant:string,installationId:string):Array<Record<string,unknown>>;
 claimEvent(tenant:string,eventId:string,options?:{leaseMs?:number}):Record<string,unknown>|null;
 markEventResult(tenant:string,eventId:string,leaseToken:string,result:'confirmed'|'failed'|'uncertain'):Record<string,unknown>;
 expireLeases(tenant:string):{uncertain:number|bigint};
}
export declare function createReviewBridge(input:{store:CareStore;authorize:(ctx:TrustedHostContext,action:string,installationId:string|null,resource:{installationId:string|null;checkId:string|null})=>boolean|Promise<boolean>;isEnabled:(ctx:TrustedHostContext,moduleId:string,installationId:string|null)=>boolean|Promise<boolean>}):Record<string,Function>;
/** Sandbox manual-record prototype; actual host authentication, retention and production approval remain open. */
export interface WorkspaceScope {tenant:string;installationId:string}
export interface WorkspaceCommand extends WorkspaceScope {actor:string;commandKey:string}
export interface ModuleResource {installationId:string;moduleIds:readonly string[];recordRefs:readonly {moduleId:string;recordId:string}[];collection:boolean}
export declare function recordIdentity(moduleId:string,record:Record<string,unknown>):string;
export declare class ModuleWorkspace {
 listRecordHistory(input:RecordScope & {after?:number;limit?:number}):Record<string,unknown>;
 readonly codec:StorageCodec;
 importCsv(input:WorkspaceCommand & {moduleId:string;csv:string;delimiter?:','|';'}):{imported:number;items:Array<{recordId:string;revision:number}>;sourceSha256:string;providerVerified:false};
 constructor(path?:string,options?:{clock?:()=>number;codec?:StorageCodec}); close():void;
 createInstallation(input:WorkspaceCommand & {name:string}):Record<string,unknown>;
 configureModule(input:WorkspaceCommand & {moduleId:string;enabled:boolean;expectedRevision:number}):Record<string,unknown>;
 listModules(input:WorkspaceScope):Array<Record<string,unknown>>;
 putRecord(input:WorkspaceCommand & {moduleId:string;record:Record<string,unknown>;expectedRevision:number}):Record<string,unknown>;
 archiveRecord(input:WorkspaceCommand & {moduleId:string;recordId:string;expectedRevision:number}):Record<string,unknown>;
 getRecord(input:WorkspaceScope & {moduleId:string;recordId:string}):Record<string,unknown>;
 listRecords(input:WorkspaceScope & {moduleId:string;after?:string;limit?:number}):Record<string,unknown>;
 configureConnection(input:WorkspaceCommand & {moduleA:string;moduleB:string;enabled:boolean;expectedRevision:number}):Record<string,unknown>;
 getConnection(input:WorkspaceScope & {moduleA:string;moduleB:string}):Record<string,unknown>|null;
 linkRecords(input:WorkspaceCommand & {fromModule:string;fromRecord:string;toModule:string;toRecord:string;relation:string}):Record<string,unknown>;
 getLinked(input:WorkspaceScope & {fromModule:string;fromRecord:string;toModule:string;toRecord:string;relation:string}):Record<string,unknown>;
 unlinkRecords(input:WorkspaceCommand & {fromModule:string;fromRecord:string;toModule:string;toRecord:string;relation:string}):Record<string,unknown>;
 listLinks(input:WorkspaceScope & {moduleA:string;moduleB:string;after?:number;limit?:number}):Record<string,unknown>;
 saveCashFlow(input:WorkspaceCommand & {scenarioId:string;flow:Record<string,unknown>;expectedRevision:number}):Record<string,unknown>;
 voidCashFlow(input:WorkspaceCommand & {scenarioId:string;flowId:string;expectedRevision:number}):Record<string,unknown>;
 listCashFlows(input:WorkspaceScope & {scenarioId:string;after?:string;limit?:number;includeVoided?:boolean}):Record<string,unknown>;
 preview(input:WorkspaceScope & {moduleId:string;recordId:string;options?:Record<string,unknown>}):Record<string,unknown>;
 listEvents(input:WorkspaceScope & {after?:number;limit?:number}):Record<string,unknown>;
}
export declare function createModuleBridge(input:{workspace:ModuleWorkspace;workflows?:WorkflowStore;authorize:(ctx:TrustedHostContext,action:string,resource:ModuleResource)=>boolean|Promise<boolean>;isEnabled:(ctx:TrustedHostContext,moduleId:string,installationId:string)=>boolean|Promise<boolean>}):Record<string,Function>;
export declare function prepareCareObservation(input:{workspace:ModuleWorkspace;tenant:string;installationId:string;moduleId:'cash-flow'|'spend-control';recordId:string;checkId:string;observedAt:string;maxAgeSeconds:number;floorMinor?:string}):Record<string,unknown>;
export declare function prepareReplenishment(input:{workspace:ModuleWorkspace;tenant:string;installationId:string;seriesId:string;offerId:string;confirmedItemId:string;confirmedUnit:string;mappingApprovedBy:string;inventoryPosition:string;safetyStock:string;targetLevel:string;packSize:string;minOrder?:string}):Record<string,unknown>;
export interface ManualCapabilityPort {readonly id:string;readonly readiness:'manual-workflow-candidate';readonly workflowDefinition:WorkflowDefinition;history:Function;proposeAmendment:Function;approveAmendment:Function;rejectAmendment:Function;getAmendment:Function;listAmendments:Function;configureMonitor:Function;listMonitors:Function;configure:Function;importCsv:Function;startWorkflow:Function;act:Function;getWorkflow:Function;workflowEvents:Function;addEvidence:Function;verifyEvidence:Function;revokeEvidence:Function;getEvidence:Function;listEvidence:Function;put:Function;archive:Function;get:Function;list:Function;preview:Function;saveFlow?:Function;voidFlow?:Function;listFlows?:Function}
export declare function bindManualCapability(bridge:Record<string,Function>,moduleId:string):ManualCapabilityPort;

export interface StorageCodec {readonly encrypted:boolean;readonly keyId:string;encode(value:unknown,scope:string[]):string;decode(value:string,scope:string[]):unknown;fingerprint(value:string):string}
export declare const plainCodec:StorageCodec;
export declare function createEncryptedCodec(input:{keyId:string;keys:Record<string,Buffer>;fingerprintKey:Buffer}):StorageCodec;
export declare function rotateStorageCodec(workspace:ModuleWorkspace,codec:StorageCodec):{convertedFields:number;keyId:string;legacyReplayDisabled:boolean};
export declare function validateProtectedStorage(workspace:ModuleWorkspace):{validatedFields:number};
export interface RecordScope extends WorkspaceScope {moduleId:string;recordId:string}
export interface RecordCommand extends WorkspaceCommand {moduleId:string;recordId:string}
export interface WorkflowDefinition {id:string;version:1;mode:'manual-evidence-workflow';initialState:string;sourceAmendments:{supported:true;scope:string;independentApproval:true;historyRetained:true};configFields:string[];evidenceReplacementStates:string[];actions:Array<{action:string;from:string[];to:string;inputFields:string[];requiredEvidenceKinds:string[];independentActor:boolean;startsEvidenceCycle:boolean}>;externalEffectsEnabled:false;providerVerified:false}
export interface WorkflowSnapshot {moduleId:string;recordId:string;state:string;revision:number;createdBy:string;updatedAtMs:number;sourceRecordRevision:number;generationActionCount?:number;retiredEvidenceCycles?:Array<{revision:number;state:string;evidenceIds:string[]}>;config:Record<string,unknown>;facts:Record<string,unknown>;appliedEvidence:string[];assurance:{evidenceCurrent:boolean;invalidEvidenceIds:string[];assessedAtMs:number;providerVerified:false;classification:'manual-human-attestation'}}
export type EvidenceKind='document'|'measurement'|'checklist'|'execution'|'receipt'|'approval'|'recovery-test';
export interface EvidenceInput {kind:EvidenceKind;content:string;description:string;observedAt:string;validUntil:string}
export declare function getWorkflowDefinition(moduleId:string):WorkflowDefinition;
export declare function listWorkflowDefinitions():WorkflowDefinition[];
export declare class WorkflowStore {
 constructor(workspace:ModuleWorkspace);
 createWorkflow(input:RecordCommand & {config:Record<string,unknown>;expectedRevision:0}):WorkflowSnapshot;
 actWorkflow(input:RecordCommand & {action:string;input:Record<string,unknown>;evidenceIds:string[];expectedRevision:number}):WorkflowSnapshot;
 getWorkflow(input:RecordScope):WorkflowSnapshot;
 listWorkflowEvents(input:RecordScope & {after?:number;limit?:number}):Record<string,unknown>;
 addEvidence(input:RecordCommand & {evidenceId:string;evidence:EvidenceInput;expectedRevision:0}):Record<string,unknown>;
 verifyEvidence(input:RecordCommand & {evidenceId:string;expectedRevision:number}):Record<string,unknown>;
 revokeEvidence(input:RecordCommand & {evidenceId:string;expectedRevision:number;reason:string}):Record<string,unknown>;
 getEvidence(input:RecordScope & {evidenceId:string}):Record<string,unknown>;
 listEvidence(input:RecordScope & {after?:string;limit?:number}):Record<string,unknown>;
}
export interface AccessGrants {operations:string[];modules:string[];records:'all'|Record<string,string[]>;installationAdmin:boolean;workflowActions:Record<string,string[]>}
export interface ServiceRequest {operation:string;commandKey:string|null;input:Record<string,unknown>}
export declare class AccessError extends Error {constructor(code:string,status:number);readonly code:string;readonly status:number}
export declare class AccessController {
 constructor(workspace:ModuleWorkspace);
 issueToken(input:WorkspaceScope & {actor:string;grants:AccessGrants;expiresAtMs:number}):{token:string;tokenId:string;expiresAtMs:number};
 authenticate(token:string):WorkspaceScope & {actor:string;grants:AccessGrants;tokenId:string};
 revokeToken(tokenId:string):{revoked:boolean};
}
export declare class SecureRuntime {
 constructor(input:{workspace:ModuleWorkspace;ledger?:ErasureLedger|null;privacy?:PrivacyService;monitors?:MonitorService});
 reconcile():{applied:number;sequence?:number};
 readonly access:AccessController;
 handle(token:string,request:ServiceRequest):unknown;
}
export declare function allOperatorGrants():AccessGrants;
export type MonitorRule={kind:'workflow_state';expectedState:string}|{kind:'workflow_evidence'}|{kind:'cash_reserve'|'spend_available';floorMinor:string}|{kind:'review_due';reviewAt:string};
export declare class MonitorService {
 constructor(workspace:ModuleWorkspace);
 listMonitors(input:WorkspaceScope & {moduleId:string;recordId?:string;after?:string;limit?:number;findingState?:'all'|'open'|'closed'}):Record<string,unknown>;
 configureMonitor(input:RecordCommand & {monitorId:string;enabled:boolean;rule:MonitorRule;intervalMinutes:number;freshnessMinutes:number;dueAt:string;expectedRevision:number}):Record<string,unknown>;
 getMonitor(input:WorkspaceScope & {monitorId:string}):Record<string,unknown>;
 runDue(input?:{limit?:number}):{evaluated:number;results:Array<Record<string,unknown>>};
 requestFindingVerification(input:WorkspaceCommand & {monitorId:string;expectedRevision:number}):Record<string,unknown>;
 verifyFinding(input:WorkspaceCommand & {monitorId:string;expectedRevision:number}):Record<string,unknown>;
 listMonitorEvents(input:WorkspaceScope & {monitorId:string;after?:number;limit?:number}):Record<string,unknown>;
}
export interface ReviewedRecordRef {moduleId:string;recordId:string;revision:number}
export interface ErasureJournal {body:{format:'gf-erasure-journal-1';instanceId:string;journalId?:string;exportedAtMs:number;sequence:number;rows:Array<Record<string,unknown>>};signature:string}
export declare class PrivacyService {
 constructor(workspace:ModuleWorkspace,options?:{ledger?:ErasureLedger|null;requireDurable?:boolean});
 recoverPendingErasures(options?:{deferReceiptFor?:WorkspaceCommand|null}):{applied:number;sequence?:number};
 registerSubject(input:RecordCommand & {subjectRef:string}):{registered:boolean};
 setRetentionHold(input:RecordCommand & {until:string;reasonRef:string;expectedRevision:number}):Record<string,unknown>;
 exportSubject(input:WorkspaceScope & {subjectRef:string;after?:string;limit?:number}):Record<string,unknown>;
 exportRecord(input:RecordScope & {section:'source'|'workflow'|'evidence'|'workflow-events'|'cash-flows'|'links'|'monitors'|'monitor-events'|'record-history'|'amendments';after?:number;limit?:number}):Record<string,unknown>;
 eraseSubject(input:WorkspaceCommand & {subjectRef:string;requestRef:string;expectedRecords:ReviewedRecordRef[]}):Record<string,unknown>;
 exportErasureJournal():ErasureJournal;
 applyErasureJournal(journal:ErasureJournal,options:{minimumSequence:number}):{applied:number;sequence:number};
}
export declare function backupWorkspace(input:{workspace:ModuleWorkspace;destination:string;backupKey:Buffer;keyId:string}):Record<string,unknown>;
export declare function restoreWorkspace(input:{source:string;destination:string;backupKey:Buffer;codec:StorageCodec;erasureJournal:ErasureJournal;minimumErasureSequence:number}):Record<string,unknown>;
export declare function createHttpService(input:{runtime:SecureRuntime;maxBodyBytes?:number;maxConcurrent?:number;requestsPerMinute?:number;healthy?:()=>boolean;log?:(event:Record<string,unknown>)=>void}):Server;
export declare function parseModuleCsv(input:{moduleId:string;csv:string;delimiter?:','|';'}):{moduleId:string;records:Array<Record<string,unknown>>;sourceSha256:string;mode:'manual-reviewed-file';providerVerified:false};
export interface HostActorContext {actor:string}
export interface HostUiField {name:string;label:string;kind:'text'|'textarea'|'number'|'date'|'datetime'|'email'|'select'|'checkbox'|'list'|'json'|'money'|'lines'|'key';options?:string[];required?:boolean;hint?:string}
export interface ModuleApiCompat {module:string;permission:string;commands:Record<string,{owner:boolean;fields:string[];run:(ctx:HostActorContext,body:Record<string,unknown>)=>Promise<unknown>}>;queries:Record<string,{owner:boolean;run:(ctx:HostActorContext,params:URLSearchParams)=>Promise<unknown>}>;ui:{title:string;intro:string;views:Array<{query:string;title:string;columns:Array<{key:string;label:string}>;params:HostUiField[]}>;forms:Array<{command:string;title:string;owner:boolean;fields:HostUiField[]}>}}
export declare function createGrowthfinalModuleApi(input:{moduleId:string;permission:string;runtime:SecureRuntime;tenant:string;installationId:string;credentialForActor:(scope:{actor:string;tenant:string;installationId:string;moduleId:string})=>string|Promise<string>;ownerOnly?:boolean;errorFactory?:(code:string)=>Error}):ModuleApiCompat;
export declare function createHostRuntime(input:{databasePath:string;keyfile:string;credentialsDirectory:string;tenant:string;installationId:string;erasureLedgerPath?:string|null}):{runtime:SecureRuntime;credentialForActor:(scope:{actor:string;tenant:string;installationId:string;moduleId?:string})=>string;monitorTick:()=>{evaluated:number;results:Array<Record<string,unknown>>};close:()=>void};
export declare function evaluateReleaseReadiness(input:{moduleId:string;mode:'manual'|'import'|'connected';context:{codeSha256:string;hostBuildSha256:string;configurationSha256:string;runtimeProfile:string;jurisdictionRef:string};receipts?:Array<Record<string,unknown>>;nowMs?:number}):{readyForSelectedFiniteScope:boolean;fullBusinessCapabilityImplemented:false;activationPerformed:false;blockers:string[];gates:Array<Record<string,unknown>>};

export declare class AmendmentStore {
 constructor(workspace:ModuleWorkspace);
 proposeAmendment(input:RecordCommand & {amendmentId:string;record:Record<string,unknown>;config:Record<string,unknown>;reason:string;expectedRevision:0;expectedSourceRevision:number;expectedWorkflowRevision:number}):Record<string,unknown>;
 approveAmendment(input:RecordCommand & {amendmentId:string;evidenceIds:string[];expectedRevision:number}):{amendment:Record<string,unknown>;record:Record<string,unknown>;workflow:WorkflowSnapshot};
 rejectAmendment(input:RecordCommand & {amendmentId:string;reason:string;expectedRevision:number}):Record<string,unknown>;
 getAmendment(input:RecordScope & {amendmentId:string}):Record<string,unknown>;
 listAmendments(input:RecordScope & {after?:string;limit?:number}):Record<string,unknown>;
}
export declare class ErasureLedger {
 constructor(workspace:ModuleWorkspace,path:string);
 readonly path:string;readonly journalId:string;
 close():void;
 head():{journalId:string;sequence:number;hash:string};
 exportJournal():ErasureJournal;
 rotateCodec(codec:StorageCodec):{journalId:string;sequence:number;keyId:string};
}
export declare function spendLedgerPosition(record:Record<string,unknown>,facts:Record<string,unknown>):{currency:string;availableMinor:string;actualMinor:string;commitmentsMinor:string;creditMinor:string};

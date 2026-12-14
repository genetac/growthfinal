/**
 * Business Case store (engine M3). One case per business per workspace.
 * Every accepted command bumps the case revision and writes one append-only
 * receipt in the same atomic batch; a stale revision is refused with 409.
 * Callers pass an already-authorized context (see app/api/business-cases).
 */
import {env} from 'cloudflare:workers';
import {ensureRuntimeSchema} from '@/db/bootstrap';
import {loadCanonicalBusinessEvidenceSnapshot} from './canonical-business-engine';
import {persistAnalysisArtifact} from './versioned-analysis-artifacts';
import {atlasRecommend,ATLAS_BOUNDARY} from './atlas';
import {atlasIntakeFit} from './atlas-workspace';
import {
  BusinessCaseError,CASE_ATTRIBUTIONS,CASE_BOUNDARY,CASE_DIRECTIONS,caseSelectionKey,caseStageTargets,deriveCaseStages,
  normalizeCaseSelection,parseStoredSelection,type CaseAttribution,type CaseDirection,type CaseRuntime,type CaseSelection,
} from './business-case-model';

export {BusinessCaseError};

export type BusinessCaseContext={workspaceId:string;actor:string;businessIds:string[]|null;canOperate:boolean};
type Row=Record<string,unknown>;

const sql=(query:string,...args:unknown[])=>env.DB.prepare(query).bind(...args);
const now=()=>new Date().toISOString();
async function sha256(value:string){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');}
const text=(value:unknown)=>typeof value==='string'?value:'';

function inScope(ctx:BusinessCaseContext,businessId:string){
  if(ctx.businessIds!==null&&!ctx.businessIds.includes(businessId))throw new BusinessCaseError('This business is outside your assigned access scope.',403,'forbidden');
}
function businessIdOf(value:unknown){
  if(typeof value!=='string'||!/^[A-Za-z0-9_.:-]{1,200}$/.test(value))throw new BusinessCaseError('Choose a saved business.',400);
  return value;
}

async function businessRow(workspaceId:string,businessId:string){
  return sql('SELECT id,name,category,city,country,website FROM businesses WHERE workspace_id=? AND id=?',workspaceId,businessId).first<Row>();
}
async function caseRow(workspaceId:string,businessId:string){
  return sql('SELECT * FROM business_cases WHERE workspace_id=? AND business_id=?',workspaceId,businessId).first<Row>();
}
async function identityRef(workspaceId:string,businessId:string){
  const row=await sql("SELECT id,confirmed_at FROM research_requests WHERE workspace_id=? AND selected_business_id=? AND identity_state='confirmed' ORDER BY confirmed_at DESC,id LIMIT 1",workspaceId,businessId).first<Row>();
  return row?`${text(row.id)}@${text(row.confirmed_at)}`:'';
}
async function researchState(workspaceId:string,businessId:string):Promise<'none'|'running'|'failed'>{
  const row=await sql('SELECT status FROM research_jobs WHERE workspace_id=? AND business_id=? ORDER BY updated_at DESC LIMIT 1',workspaceId,businessId).first<Row>();
  const status=text(row?.status);
  return ['queued','running','leased'].includes(status)?'running':['failed','error','cancelled'].includes(status)?'failed':'none';
}
async function evidence(businessId:string){
  const snapshot=await loadCanonicalBusinessEvidenceSnapshot(businessId);
  return {hash:snapshot.evidenceHash,claims:snapshot.totalClaimCount};
}

function caseRecord(row:Row){
  return {
    id:text(row.id),businessId:text(row.business_id),revision:Number(row.revision),
    direction:text(row.direction) as CaseDirection,runtime:(text(row.runtime)==='php'?'php':'node') as CaseRuntime,
    selection:parseStoredSelection(text(row.selection_json)),
    assessment:{artifactId:text(row.assessment_artifact_id),evidenceHash:text(row.assessment_evidence_hash),identityRef:text(row.assessment_identity_ref)},
    proposal:{artifactId:text(row.proposal_artifact_id),evidenceHash:text(row.proposal_evidence_hash),identityRef:text(row.proposal_identity_ref),selectionKey:text(row.proposal_selection_hash)},
    createdBy:text(row.created_by),createdAt:text(row.created_at),updatedAt:text(row.updated_at),
  };
}

async function view(ctx:BusinessCaseContext,businessId:string){
  const business=await businessRow(ctx.workspaceId,businessId);
  if(!business)throw new BusinessCaseError('This business is not saved in this workspace.',404,'not-found');
  const [row,identity,research,current]=await Promise.all([caseRow(ctx.workspaceId,businessId),identityRef(ctx.workspaceId,businessId),researchState(ctx.workspaceId,businessId),evidence(businessId)]);
  const record=row?caseRecord(row):null;
  const selection=record?.selection??{explicit:[],existing:[]},runtime=record?.runtime??'node';
  const derived=deriveCaseStages({
    businessExists:true,identityRef:identity,evidenceClaims:current.claims,evidenceHash:current.hash,research,
    direction:record?.direction??'',selectionKey:caseSelectionKey(selection,runtime),explicitCount:selection.explicit.length,
    assessment:record?.assessment??{artifactId:'',evidenceHash:'',identityRef:''},
    proposal:record?.proposal??{artifactId:'',evidenceHash:'',identityRef:'',selectionKey:''},
  });
  const events=record?(await sql('SELECT revision,command,actor,attribution,created_at FROM business_case_events WHERE workspace_id=? AND case_id=? ORDER BY revision DESC LIMIT 20',ctx.workspaceId,record.id).all<Row>()).results.map(e=>({revision:Number(e.revision),command:text(e.command),actor:text(e.actor),attribution:text(e.attribution),at:text(e.created_at)})):[];
  const next=derived.current?{stage:derived.current,...caseStageTargets[derived.current],why:derived.stages.find(s=>s.id===derived.current)!.why}:null;
  return {
    business:{id:businessId,name:text(business.name),category:text(business.category),city:text(business.city),country:text(business.country),website:text(business.website)},
    case:record,stages:derived.stages,current:derived.current,next,identityConfirmed:!!identity,
    evidence:{claims:current.claims,hash:current.hash},intake:atlasIntakeFit(selection.explicit),
    events,canOperate:ctx.canOperate,boundary:CASE_BOUNDARY,
  };
}
export type BusinessCaseView=Awaited<ReturnType<typeof view>>;

export async function getBusinessCase(ctx:BusinessCaseContext,businessIdInput:unknown){
  await ensureRuntimeSchema();
  const businessId=businessIdOf(businessIdInput);inScope(ctx,businessId);
  return view(ctx,businessId);
}

export async function listBusinessCases(ctx:BusinessCaseContext){
  await ensureRuntimeSchema();
  const scope=ctx.businessIds===null?'':' AND c.business_id IN (SELECT value FROM json_each(?))';
  const rows=(await sql(`SELECT c.business_id,c.revision,c.updated_at,c.selection_json,b.name FROM business_cases c JOIN businesses b ON b.workspace_id=c.workspace_id AND b.id=c.business_id WHERE c.workspace_id=?${scope} ORDER BY c.updated_at DESC LIMIT 50`,ctx.workspaceId,...(ctx.businessIds===null?[]:[JSON.stringify(ctx.businessIds)])).all<Row>()).results;
  return rows.map(r=>({businessId:text(r.business_id),name:text(r.name),revision:Number(r.revision),updatedAt:text(r.updated_at),chosen:parseStoredSelection(text(r.selection_json)).explicit.length}));
}

type Command=
  |{command:'open';businessId:string}
  |{command:'save-selection';businessId:string;revision:number;selection:CaseSelection;runtime:CaseRuntime;direction:CaseDirection}
  |{command:'record-assessment';businessId:string;revision:number;assessment:AssessmentSummary}
  |{command:'record-proposal';businessId:string;revision:number};
type AssessmentSummary={version:string;sourceKind:'url'|'zip';sourceLabel:string;pages:number;direction:string;features:{id:string;state:string;label:string}[]};

const COMMAND_KEYS:Record<string,string[]>={
  open:['command','businessId','attribution'],
  'save-selection':['command','businessId','revision','selection','runtime','direction','attribution'],
  'record-assessment':['command','businessId','revision','assessment','attribution'],
  'record-proposal':['command','businessId','revision','attribution'],
};

function parseAssessment(value:unknown):AssessmentSummary{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new BusinessCaseError('Send the assessment summary.');
  const r=value as Row;
  const features=Array.isArray(r.features)?r.features:null;
  if(typeof r.version!=='string'||!/^[\w.:-]{1,120}$/.test(r.version)||!['url','zip'].includes(String(r.sourceKind))||typeof r.sourceLabel!=='string'||r.sourceLabel.length>300
    ||!Number.isInteger(r.pages)||Number(r.pages)<0||Number(r.pages)>500||typeof r.direction!=='string'||r.direction.length>40||!features||features.length>61)
    throw new BusinessCaseError('The assessment summary is incomplete or too large.');
  return {version:r.version,sourceKind:r.sourceKind as 'url'|'zip',sourceLabel:r.sourceLabel,pages:Number(r.pages),direction:r.direction,
    features:features.map(f=>{const row=(f&&typeof f==='object'?f:{}) as Row;if(typeof row.id!=='string'||typeof row.state!=='string'||typeof row.label!=='string'||row.id.length>80||row.state.length>40||row.label.length>120)throw new BusinessCaseError('Each assessed area needs an id, state and label.');return {id:row.id,state:row.state,label:row.label};})};
}

export function parseBusinessCaseCommand(input:unknown):Command&{attribution:CaseAttribution}{
  if(!input||typeof input!=='object'||Array.isArray(input))throw new BusinessCaseError('Send one Business Case command.');
  const r=input as Row,command=String(r.command);
  const allowed=COMMAND_KEYS[command];
  if(!allowed)throw new BusinessCaseError('Unknown Business Case command.');
  for(const key of Object.keys(r))if(!allowed.includes(key))throw new BusinessCaseError(`Unexpected field: ${key.slice(0,40)}.`);
  const businessId=businessIdOf(r.businessId);
  const attribution=(r.attribution??'worker') as CaseAttribution;
  if(!CASE_ATTRIBUTIONS.includes(attribution))throw new BusinessCaseError('Attribution must be owner, creator or worker.');
  if(command==='open')return {command,businessId,attribution};
  if(!Number.isInteger(r.revision)||Number(r.revision)<1)throw new BusinessCaseError('Send the case revision you are changing.');
  const revision=Number(r.revision);
  if(command==='save-selection'){
    const runtime=r.runtime===undefined?'node':r.runtime,direction=r.direction===undefined?'':r.direction;
    if(runtime!=='node'&&runtime!=='php')throw new BusinessCaseError('Runtime must be node or php.');
    if(!CASE_DIRECTIONS.includes(direction as CaseDirection))throw new BusinessCaseError('Choose visibility, rebuild or details only.');
    return {command,businessId,revision,selection:normalizeCaseSelection(r.selection),runtime,direction:direction as CaseDirection,attribution};
  }
  if(command==='record-assessment')return {command,businessId,revision,assessment:parseAssessment(r.assessment),attribution};
  return {command:'record-proposal',businessId,revision,attribution};
}

/** Apply one change under the revision check and write its receipt in the same atomic batch. */
async function commit(ctx:BusinessCaseContext,caseId:string,revision:number,command:string,attribution:CaseAttribution,set:Record<string,string>,payload:Row){
  const at=now(),payloadJson=JSON.stringify(payload),payloadHash=await sha256(payloadJson);
  const columns=Object.keys(set);
  const update=sql(`UPDATE business_cases SET ${columns.map(c=>c+'=?').join(',')}${columns.length?',':''}revision=revision+1,updated_at=? WHERE workspace_id=? AND id=? AND revision=?`,
    ...columns.map(c=>set[c]),at,ctx.workspaceId,caseId,revision);
  const receipt=sql('INSERT INTO business_case_events (id,workspace_id,case_id,revision,command,actor,attribution,payload_hash,payload_json,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE changes()=1',
    'bce_'+crypto.randomUUID(),ctx.workspaceId,caseId,revision+1,command,ctx.actor,attribution,payloadHash,payloadJson,at);
  const [result]=await env.DB.batch([update,receipt]);
  if(Number(result?.meta?.changes??0)!==1)throw new BusinessCaseError('This case changed since you loaded it. Reload it and apply your change again.',409,'conflict');
}

export async function runBusinessCaseCommand(ctx:BusinessCaseContext,input:unknown){
  await ensureRuntimeSchema();
  const cmd=parseBusinessCaseCommand(input);
  inScope(ctx,cmd.businessId);
  if(!ctx.canOperate)throw new BusinessCaseError('This workspace role is read-only.',403,'forbidden');
  if(!await businessRow(ctx.workspaceId,cmd.businessId))throw new BusinessCaseError('This business is not saved in this workspace.',404,'not-found');
  const row=await caseRow(ctx.workspaceId,cmd.businessId);
  if(cmd.command==='open'){
    if(!row){
      const id='case_'+crypto.randomUUID(),at=now(),payload={businessId:cmd.businessId};
      await env.DB.batch([
        sql('INSERT INTO business_cases (id,workspace_id,business_id,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(workspace_id,business_id) DO NOTHING',id,ctx.workspaceId,cmd.businessId,ctx.actor,at,at),
        sql('INSERT INTO business_case_events (id,workspace_id,case_id,revision,command,actor,attribution,payload_hash,payload_json,created_at) SELECT ?,?,?,1,?,?,?,?,?,? WHERE changes()=1',
          'bce_'+crypto.randomUUID(),ctx.workspaceId,id,'open',ctx.actor,cmd.attribution,await sha256(JSON.stringify(payload)),JSON.stringify(payload),at),
      ]);
    }
    return view(ctx,cmd.businessId);
  }
  if(!row)throw new BusinessCaseError('Open the case for this business first.',404,'not-found');
  const record=caseRecord(row);
  if(cmd.command==='save-selection'){
    await commit(ctx,record.id,cmd.revision,cmd.command,cmd.attribution,{selection_json:JSON.stringify(cmd.selection),runtime:cmd.runtime,direction:cmd.direction},{selection:cmd.selection,runtime:cmd.runtime,direction:cmd.direction});
    return view(ctx,cmd.businessId);
  }
  const identity=await identityRef(ctx.workspaceId,cmd.businessId);
  if(!identity)throw new BusinessCaseError('Confirm the exact business identity before recording an assessment or a proposal.',409,'identity-unconfirmed');
  if(record.revision!==cmd.revision)throw new BusinessCaseError('This case changed since you loaded it. Reload it and apply your change again.',409,'conflict');
  const current=await evidence(cmd.businessId);
  if(cmd.command==='record-assessment'){
    const artifactId=await persistAnalysisArtifact({workspaceId:ctx.workspaceId,businessId:cmd.businessId,artifactType:'website-assessment',evidenceHash:current.hash,
      providerId:'website-assessment',model:cmd.assessment.version,sourceRef:'business-case:'+record.id,createdBy:ctx.actor,replaceExisting:true,
      input:{source:cmd.assessment.sourceKind,label:cmd.assessment.sourceLabel,direction:cmd.assessment.direction},
      output:{pages:cmd.assessment.pages,features:cmd.assessment.features},
      validation:{origin:'workspace-ui',summaryVerifiedServerSide:false,note:'Summary of a website plan built in the workspace from the server website review. Scan states are observations of the reviewed pages, not proof of outcomes.'}});
    await commit(ctx,record.id,cmd.revision,cmd.command,cmd.attribution,{assessment_artifact_id:artifactId,assessment_evidence_hash:current.hash,assessment_identity_ref:identity},{artifactId,version:cmd.assessment.version,pages:cmd.assessment.pages,areas:cmd.assessment.features.length});
    return view(ctx,cmd.businessId);
  }
  if(!record.selection.explicit.length)throw new BusinessCaseError('Choose at least one area before saving a proposal.',409,'empty-selection');
  const kit=atlasRecommend({selected:record.selection.explicit,existing:record.selection.existing,runtime:record.runtime});
  const selectionKey=caseSelectionKey(record.selection,record.runtime);
  const artifactId=await persistAnalysisArtifact({workspaceId:ctx.workspaceId,businessId:cmd.businessId,artifactType:'module-proposal',evidenceHash:current.hash,
    providerId:'atlas',model:'growth-atlas/1:'+(await sha256(selectionKey)).slice(0,16),sourceRef:'business-case:'+record.id,createdBy:ctx.actor,replaceExisting:true,
    input:{selection:record.selection,runtime:record.runtime,direction:record.direction},
    output:{explicit:kit.explicit.map(r=>r.key),auto:kit.auto.map(r=>({key:r.key,because:r.because})),coveredByExisting:kit.coveredByExisting.map(r=>r.key),
      neededUnlessExisting:kit.neededUnlessExisting.map(r=>r.key),connections:kit.connections.map(r=>r.key),price:kit.price,intake:atlasIntakeFit(record.selection.explicit),build:kit.build},
    validation:{atlasBoundary:ATLAS_BOUNDARY,existingMarkedBy:'workspace user, unverified'}});
  await commit(ctx,record.id,cmd.revision,cmd.command,cmd.attribution,{proposal_artifact_id:artifactId,proposal_evidence_hash:current.hash,proposal_identity_ref:identity,proposal_selection_hash:selectionKey},{artifactId,explicit:record.selection.explicit.length,total:kit.price.total});
  return view(ctx,cmd.businessId);
}

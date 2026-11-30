/**
 * Business Case model (engine M3): pure rules shared by the store, the API
 * and the Case bar. A stage is "done" only because a persisted record says
 * so: a business row, a confirmed identity, evidence claims, a recorded
 * assessment artifact and a recorded proposal artifact. Changed evidence,
 * identity or selection makes a recorded result "stale"; it is never
 * silently treated as current.
 */
import {atlasKnownKeys} from './atlas-workspace.ts';

export const CASE_STAGES=['discover','confirm','research','assess','propose','build'] as const;
export type CaseStage=typeof CASE_STAGES[number];
export type CaseStageState='not-started'|'running'|'needs-you'|'done'|'stale';
export type CaseDirection=''|'visibility'|'rebuild'|'details-only';
export type CaseRuntime='node'|'php';
export type CaseSelection={explicit:string[];existing:string[]};
export type CaseAttribution='owner'|'creator'|'worker';

export const CASE_DIRECTIONS:readonly CaseDirection[]=['','visibility','rebuild','details-only'];
export const CASE_ATTRIBUTIONS:readonly CaseAttribution[]=['owner','creator','worker'];
export const CASE_BOUNDARY='A Business Case records what was confirmed, observed, assessed and proposed for one business. Stage states are derived from those records. It does not send messages, quote prices, start a build, configure providers or prove client acceptance.';

export const caseStageTitles:Record<CaseStage,string>={discover:'Discover',confirm:'Confirm',research:'Research',assess:'Assess',propose:'Propose',build:'Build'};

export class BusinessCaseError extends Error{status:number;code:string;constructor(message:string,status=400,code='invalid'){super(message);this.status=status;this.code=code;}}

/** Strict selection check for stored cases: unknown areas are refused, not dropped. */
export function normalizeCaseSelection(value:unknown):CaseSelection{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new BusinessCaseError('Send the selection as {explicit, existing}.');
  const row=value as Record<string,unknown>,out:CaseSelection={explicit:[],existing:[]};
  for(const key of ['explicit','existing'] as const){
    const list=row[key]??[];
    if(!Array.isArray(list)||list.length>61||list.some(item=>typeof item!=='string'||item.length>80))throw new BusinessCaseError('Choose up to 61 catalog areas.');
    const known=atlasKnownKeys(list);
    if(known.length!==new Set(list).size)throw new BusinessCaseError('The selection names an area that is not in the catalog.');
    out[key]=known;
  }
  out.existing=out.existing.filter(key=>!out.explicit.includes(key));
  return out;
}

export function parseStoredSelection(json:string):CaseSelection{
  try{return normalizeCaseSelection(JSON.parse(json||'{}'));}catch{return {explicit:[],existing:[]};}
}

/** Order-independent fingerprint of a selection, used to tell when a proposal no longer matches it. */
export function caseSelectionKey(selection:CaseSelection,runtime:CaseRuntime){
  return JSON.stringify({explicit:[...selection.explicit].sort(),existing:[...selection.existing].sort(),runtime});
}

export type CaseFacts={
  businessExists:boolean;
  identityRef:string;
  evidenceClaims:number;
  evidenceHash:string;
  research:'none'|'running'|'failed';
  direction:CaseDirection;
  selectionKey:string;
  explicitCount:number;
  assessment:{artifactId:string;evidenceHash:string;identityRef:string};
  proposal:{artifactId:string;evidenceHash:string;identityRef:string;selectionKey:string};
};

export type CaseStageView={id:CaseStage;title:string;state:CaseStageState;why:string};

function recorded(kind:'assessment'|'proposal',facts:CaseFacts):{state:CaseStageState;why:string}|null{
  const row=facts[kind];
  if(!row.artifactId)return null;
  if(row.identityRef!==facts.identityRef)return {state:'stale',why:`The confirmed identity changed after this ${kind} was recorded. Record it again.`};
  if(row.evidenceHash!==facts.evidenceHash)return {state:'stale',why:`Evidence changed after this ${kind} was recorded. Review it and record it again.`};
  if(kind==='proposal'&&facts.proposal.selectionKey!==facts.selectionKey)return {state:'stale',why:'The selection changed after this proposal was saved. Save the proposal again.'};
  return {state:'done',why:kind==='assessment'?'Assessment recorded against the current evidence.':'Proposal saved for the current selection and evidence.'};
}

/** Derive every stage from persisted facts. The first stage that is not done is the current one. */
export function deriveCaseStages(facts:CaseFacts):{stages:CaseStageView[];current:CaseStage|null}{
  const s:Record<CaseStage,{state:CaseStageState;why:string}>={
    discover:facts.businessExists?{state:'done',why:'The business is saved in this workspace.'}:{state:'needs-you',why:'Find or add the business first.'},
    confirm:facts.identityRef?{state:'done',why:'The exact business identity is confirmed.'}:{state:'needs-you',why:'Confirm the exact business before research, assessment or a proposal.'},
    research:{state:'not-started',why:'Research starts after the identity is confirmed.'},
    assess:{state:'not-started',why:'Assess the website, a source ZIP, or choose details only.'},
    propose:{state:'not-started',why:'Choose areas on the Atlas, then save them as a proposal.'},
    build:{state:'not-started',why:'Review the build preview after a current proposal.'},
  };
  if(facts.identityRef){
    s.research=facts.research==='running'?{state:'running',why:'Research is running for this business.'}
      :facts.evidenceClaims>0?{state:'done',why:`${facts.evidenceClaims} evidence ${facts.evidenceClaims===1?'record':'records'} saved for this business.`}
      :facts.research==='failed'?{state:'needs-you',why:'The last research run did not finish. Review it and run it again.'}
      :{state:'needs-you',why:'No evidence is saved yet. Run research for the confirmed business.'};
    const assessment=recorded('assessment',facts);
    s.assess=assessment??(facts.direction==='details-only'?{state:'done',why:'Details only: no website was scanned, so nothing is claimed from a scan.'}:{state:'needs-you',why:'Scan the website or a source ZIP, or choose details only when there is no website.'});
    const proposal=recorded('proposal',facts);
    s.propose=proposal??(facts.explicitCount?{state:'needs-you',why:`${facts.explicitCount} chosen ${facts.explicitCount===1?'area is':'areas are'} not saved as a proposal yet.`}:{state:'needs-you',why:'Choose areas on the Atlas, then save them as a proposal.'});
    if(s.propose.state==='done')s.build={state:'needs-you',why:'Review the build preview and hand the scope to priced intake. Builds are not recorded in the case yet.'};
  }
  const stages=CASE_STAGES.map(id=>({id,title:caseStageTitles[id],...s[id]}));
  return {stages,current:stages.find(row=>row.state!=='done')?.id??null};
}

/** Where the Case bar's Next step leads in the existing workspace. */
export const caseStageTargets:Record<CaseStage,{label:string;view:'scan'|'analysis'|'assess'|'map'|'review'}>={
  discover:{label:'Find the business',view:'scan'},
  confirm:{label:'Confirm the business',view:'analysis'},
  research:{label:'Open the research dossier',view:'analysis'},
  assess:{label:'Assess the website',view:'assess'},
  propose:{label:'Choose areas on the Atlas',view:'map'},
  build:{label:'Review the build',view:'review'},
};

/** Manual projection-to-care seam. The caller separately authorizes and records the observation. */
import {integer} from './calculations.mjs';
export function prepareCareObservation({workspace,tenant,installationId,moduleId,recordId,checkId,observedAt,maxAgeSeconds,floorMinor='0'}){
 if(!workspace||!['cash-flow','spend-control'].includes(moduleId))throw new Error('supported manual projection required');
 const floor=integer(floorMinor,'floorMinor');
 const projection=workspace.preview({tenant,installationId,moduleId,recordId});
 const value=moduleId==='cash-flow'?projection.endingMinor:projection.availableMinor;
 const unknown=value===undefined||value===null;
 const result=unknown?'unknown':integer(value,'computed value')<floor?'fail':'pass';
 return {projectionStatus:projection.status??projection.classification,result,valueMinor:unknown?null:String(value),floorMinor:String(floor),
  observation:{installationId,checkId,sourceId:moduleId,result,observedAt,maxAgeSeconds,summary:unknown?'Projection has missing or stale inputs.':result==='fail'?'Computed value is below the configured floor.':'Computed value meets the configured floor.'},
  authorization:'requires separate care authorization and recording',crossDatabaseAtomic:false};
}

import {migratedD1} from '../../helpers/migrated-d1.mjs';

export {migratedD1};
let n=0;
/** Insert activity events at a given time, as the app's writers do. */
export function addEvents(shim,count,createdAt='2026-12-01T09:00:00.000Z',action='business.updated'){
  const ids=[];
  for(let i=0;i<count;i++){
    n+=1;const id='ev_'+String(n).padStart(4,'0');
    shim.sqlite.prepare('INSERT INTO activity_events (id,workspace_id,business_id,actor,action,detail,created_at) VALUES (?,?,?,?,?,?,?)').run(id,'ws','b1','owner@example.test',action,'detail '+n,createdAt);
    ids.push(id);
  }
  return ids;
}
export const now=new Date('2026-12-01T10:00:00.000Z');
/** Simulate someone with direct database access who first removes the guards. */
export function dropGuards(shim){
  for(const name of ['activity_events_no_update','activity_events_sealed_no_delete','activity_event_seals_no_update','activity_event_seals_no_delete','activity_event_chain_no_update','activity_event_chain_no_delete'])
    shim.sqlite.exec(`DROP TRIGGER IF EXISTS ${name}`);
}

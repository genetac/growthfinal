import {DatabaseSync} from 'node:sqlite';
import {SqliteAppointments} from '../../../client-runtime-adapters/standalone/appointments-node.ts';
export const now='2026-11-03T10:00:00.000Z';
export const settings={timeZone:'Europe/Vilnius',slotStepMin:15,minNoticeMin:60,horizonDays:60,notice:'We use these details only to manage your appointment.',published:true};
export const chair={name:'Chair 1',active:true,weekly:{mon:[['09:00','12:00']],tue:[['09:00','12:00']]},closedDates:['2026-11-10']};
export const cut={title:'Haircut',durationMin:30,bufferBeforeMin:0,bufferAfterMin:0,resourceIds:['chair-1'],published:true};
export const customer={name:'Ada',email:'Ada@Example.test',phone:'+370 600 00000'};
export const token=(n=1)=>'booking-token-'+String(n).padStart(10,'0');
// Monday 9 November 2026, Vilnius is UTC+2: 09:00 local = 07:00Z.
export const monday='2026-11-09';
export function configure(store,service=cut,resource=chair){store.saveSettings(settings,0,'owner',now);store.saveResource('chair-1',resource,0,'owner',now);store.saveService('cut',service,0,'owner',now);}
export function fixture(t,tenant='business-a'){const db=new DatabaseSync(':memory:'),store=new SqliteAppointments(db,tenant);store.migrate();t.after(()=>db.close());return {db,store};}

/** Business-local time: DST-safe conversion between a zone's wall clock and instants. Stored values are UTC milliseconds. */
import {bad,isDate} from './kernel.ts';

const formatters=new Map<string,Intl.DateTimeFormat>();
const DAY=86_400_000;
export function validZone(zone:unknown):string{
 if(typeof zone!=='string'||zone.length>64)bad('invalid_zone','A valid time zone is required.');
 try{new Intl.DateTimeFormat('en-US',{timeZone:zone as string});}catch{bad('invalid_zone','A valid time zone is required.');}
 return zone as string;
}
function offsetAt(zone:string,instant:number):number {
 let f=formatters.get(zone);
 if(!f){f=new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});if(formatters.size<64)formatters.set(zone,f);}
 const parts=f.formatToParts(new Date(instant)),n=(t:string)=>Number(parts.find(p=>p.type===t)!.value);
 return Date.UTC(n('year'),n('month')-1,n('day'),n('hour'),n('minute'),n('second'))-Math.floor(instant/1000)*1000;
}
export const clockMinutes=(v:unknown)=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):-1;
/** Like Temporal "compatible": a skipped time moves forward, a repeated time takes the earlier instant. */
export function zonedInstant(zone:string,date:string,time:string):number {
 if(!isDate(date)||clockMinutes(time)<0)bad('invalid_time','A valid local date and time are required.');
 const [y,m,d]=date.split('-').map(Number),[hh,mm]=time.split(':').map(Number),wall=Date.UTC(y,m-1,d,hh,mm);
 const matches=[...new Set([offsetAt(zone,wall-DAY),offsetAt(zone,wall),offsetAt(zone,wall+DAY)])].map(o=>wall-o).filter(i=>i+offsetAt(zone,i)===wall).sort((a,b)=>a-b);
 return matches.length?matches[0]:wall-offsetAt(zone,wall-DAY);
}
export function localParts(zone:string,instant:number){
 const wall=instant+offsetAt(zone,instant),iso=new Date(wall).toISOString();
 return {date:iso.slice(0,10),time:iso.slice(11,16),weekday:['sun','mon','tue','wed','thu','fri','sat'][new Date(wall).getUTCDay()],offsetMin:Math.round((wall-instant)/60000)};
}
export const addDays=(date:string,n:number)=>new Date(Date.parse(date+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
export const weekdayOf=(date:string)=>['sun','mon','tue','wed','thu','fri','sat'][new Date(date+'T12:00:00Z').getUTCDay()];

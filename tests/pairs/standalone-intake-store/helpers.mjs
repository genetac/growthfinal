import {DatabaseSync} from 'node:sqlite';
import {SqliteIntake} from '../../../client-runtime-adapters/standalone/intake-node.ts';
export const now='2026-11-03T10:00:00.000Z';
export const definition={title:'Ask for a service',notice:'We use this information to respond to your request.',published:true,fields:[
 {key:'name',label:'Name',kind:'text',required:true,maxLength:100},
 {key:'email',label:'Email',kind:'email',required:true},
 {key:'service',label:'Service',kind:'select',required:true,options:['Consultation','Repair']},
 {key:'notice',label:'I have read the notice',kind:'checkbox',required:true},
]};
export const answers={name:'Ada',email:'ada@example.test',service:'Repair',notice:true};
export function fixture(t){const db=new DatabaseSync(':memory:'),store=new SqliteIntake(db,'business-a');store.migrate();t.after(()=>db.close());return {db,store};}

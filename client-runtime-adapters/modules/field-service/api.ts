import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {FieldServiceStore,fieldConfig} from './store.ts';

export const store=()=>moduleStore('field-service',(db,tenant)=>new FieldServiceStore(db,tenant));
export const api=queueModule('field-service','orders',fieldConfig,store,{title:'Field jobs',itemLabel:'Job',
 intro:'Take each job from request to completion. A job must be assigned before dispatch and needs work notes and a named confirmation to complete. Two people editing the same job get a conflict instead of overwriting each other.',
 extraQueries:{'run-sheet':{run:({store,now},p)=>({items:(store as FieldServiceStore).runSheet(String(p.get('assignee')||''),String(p.get('date')||''),now)})}}});
api.ui!.views.push({query:'run-sheet',title:'Run sheet',params:[{name:'assignee',label:'Technician',kind:'text',required:true},{name:'date',label:'Date',kind:'date',required:true}],columns:[{key:'data.window',label:'Window'},{key:'title',label:'Job'},{key:'data.customerName',label:'Customer'},{key:'data.address',label:'Address'},{key:'state',label:'State'}],rowActions:[{command:'move',label:'Move',fields:[{name:'state',label:'New state',kind:'select',options:fieldConfig.states,required:true}],map:{id:'id',revision:'revision'}}]});

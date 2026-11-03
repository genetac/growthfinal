import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {AccessibilityStore,accessibilityConfig} from './store.ts';

export const store=()=>moduleStore('accessibility-review',(db,tenant)=>new AccessibilityStore(db,tenant));
export const api=queueModule('accessibility-review','content',accessibilityConfig,store,{title:'Accessibility review',itemLabel:'Finding',
 intro:'Review each important journey by keyboard, screen reader, zoom and contrast. A finding is resolved only with retest evidence; only the owner can accept a non-blocking risk. This is a review record, not a conformance certificate.',
 extraQueries:{summary:{run:({store})=>(store as AccessibilityStore).summary()}},
 extraCommands:{'start-journey':{fields:['journey','dueDate'],run:({store,actor,now},b)=>(store as AccessibilityStore).startJourney(String(b.journey),actor,now,b.dueDate as string|undefined)}}});
api.ui!.forms.unshift({command:'start-journey',title:'Review a journey',fields:[{name:'journey',label:'Journey',kind:'text',required:true,hint:'Book an appointment'},{name:'dueDate',label:'Due',kind:'date'}],submit:'Create checks',done:'Checks created'});

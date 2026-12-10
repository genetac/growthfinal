import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi,UiField} from '../../kernel/node/http.ts';
import {WorkshopStore} from './store.ts';

export const store=()=>moduleStore('workshop',(db,tenant)=>new WorkshopStore(db,tenant));
type B=Record<string,unknown>;
const project:UiField={name:'project',label:'Project number',kind:'number',required:true};
const revision:UiField={name:'revision',label:'Revision (empty for the current one)',kind:'number'};
export const api:ModuleApi<WorkshopStore>={
 module:'workshop',permission:'orders',
 queries:{
  projects:{run:({store})=>({projects:store.projects()})},
  revisions:{run:({store},p)=>({revisions:store.revisions(p)})},
  modules:{run:({store},p)=>store.modules(p)},
  'cut-list':{run:({store},p)=>store.cutList(p)},
  sheets:{run:({store},p)=>store.sheets(p)},
  hardware:{run:({store},p)=>store.hardware(p)},
  estimate:{run:({store},p)=>store.estimate(p)},
  export:{run:({store},p)=>store.exportRevision(p)},
  calibration:{run:({store},p)=>store.calibration(p)},
 },
 commands:{
  'import-project':{fields:['file','currency','project','revision','requestKey'],run:({store,actor,now},b:B)=>store.importProject(b,actor,now)},
  'resize-module':{fields:['project','revision','module','width','height','depth','shift','requestKey'],run:({store,actor,now},b:B)=>store.resizeModule(b,actor,now)},
 },
 ui:{title:'Furniture workshop',intro:'Import a project file exported from the furniture configurator. Each import or size change is saved as a numbered revision that cannot be changed later; the cut list, sheet plans, hardware and estimate belong to that exact revision. Lengths are in millimetres. Customer details in the file are not stored. Edge banding, CNC files, offcut stock and links to quotes or inventory are not included yet.',
  views:[
   {query:'projects',title:'Projects',columns:[{key:'project',label:'No.'},{key:'name',label:'Project'},{key:'revision',label:'Revision'},{key:'boardSheets',label:'Board sheets'},{key:'hdfSheets',label:'HDF sheets'},{key:'total',label:'Estimate'},{key:'ready',label:'All parts planned'},{key:'updatedAt',label:'Updated'}]},
   {query:'modules',title:'Modules',params:[project,revision],columns:[{key:'module',label:'ID'},{key:'name',label:'Module'},{key:'type',label:'Type'},{key:'width',label:'Width (mm)'},{key:'height',label:'Height (mm)'},{key:'depth',label:'Depth (mm)'},{key:'quantity',label:'Qty'},{key:'x',label:'From left (mm)'},{key:'y',label:'From floor (mm)'}],
    rowActions:[{command:'resize-module',label:'Change size',fields:[{name:'width',label:'New width (mm)',kind:'number'},{name:'height',label:'New height (mm)',kind:'number'},{name:'depth',label:'New depth (mm)',kind:'number'},
     {name:'shift',label:'Move the modules to its right in the same row',kind:'checkbox'},{name:'requestKey',label:'',kind:'key'}],map:{project:'project',revision:'revision',module:'module'}}]},
   {query:'cut-list',title:'Cut list',params:[project,revision],columns:[{key:'material',label:'Material'},{key:'name',label:'Part'},{key:'length',label:'Length (mm)'},{key:'width',label:'Width (mm)'},{key:'quantity',label:'Qty'},{key:'thickness',label:'Thickness (mm)'},{key:'parts',label:'Part IDs'}]},
   {query:'sheets',title:'Sheet plans',params:[project,revision],columns:[{key:'material',label:'Material'},{key:'sheet',label:'Sheet'},{key:'pieces',label:'Pieces'},{key:'used',label:'Used'},{key:'largestOffcut',label:'Largest offcut (mm)'},{key:'offcuts',label:'Offcuts'},{key:'cuts',label:'Cuts'}]},
   {query:'hardware',title:'Hardware',params:[project,revision],columns:[{key:'item',label:'Item'},{key:'size',label:'Size'},{key:'quantity',label:'Qty'}]},
   {query:'estimate',title:'Estimate',params:[project,revision],columns:[{key:'item',label:'Item'},{key:'quantity',label:'Quantity'},{key:'unit',label:'Unit price'},{key:'amount',label:'Amount'}]},
   {query:'revisions',title:'Revisions',params:[project],columns:[{key:'revision',label:'Revision'},{key:'source',label:'Made by'},{key:'change',label:'Change'},{key:'createdAt',label:'Saved'},{key:'createdBy',label:'By'},{key:'total',label:'Estimate'},{key:'ready',label:'All parts planned'},{key:'resultSha256',label:'Result SHA-256'}]},
   {query:'calibration',title:'Calibration check',params:[{...project,required:false,label:'Project number (empty for the default rules)'},revision],columns:[{key:'part',label:'Part'},{key:'expected',label:'Measured'},{key:'actual',label:'Calculated'},{key:'ok',label:'Match'}]},
  ],
  forms:[
   {command:'import-project',title:'Import a configurator project',intro:'Paste the project file exported from the configurator. To add a revision to an existing project, give its number and its current revision.',
    fields:[{name:'file',label:'Project file (JSON)',kind:'json',required:true},{name:'currency',label:'Currency of the prices in the file',kind:'text',required:true,hint:'EUR'},
     {name:'project',label:'Existing project number',kind:'number'},{name:'revision',label:'Its current revision',kind:'number'},{name:'requestKey',label:'',kind:'key'}],submit:'Import',done:'Revision saved'},
  ]},
};

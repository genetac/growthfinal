/** Furniture workshop: imports a furniture configurator project (format "Baldų projektuoklė", schema 3) as numbered,
 * immutable revisions and calculates parts, hardware counts, a grouped cut list, guillotine sheet plans and an estimate
 * for that exact revision. Lengths are integer tenths of a millimetre, money is integer minor units and percentages are
 * basis points, so the result and its SHA-256 are reproducible and identical in the PHP twin. The part formulas follow
 * the configurator (calibrated against a measured chest of drawers); the sheet search is a fixed sweep of its guillotine
 * strategies instead of its timed random search. Edge banding, CNC/DXF output, offcut stock and production tracking are
 * not included. Customer details in the file's meta block are not stored. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,appendOnly,bad,currency,exponentOf,share,sha,iso,actor,whole,requestKey,formatMinor,type Row} from '../../kernel/node/kernel.ts';

export const ENGINE='growth-workshop/1.0.0';
const SOURCE_FORMAT='Baldų projektuoklė',SOURCE_SCHEMA=3;
const MAX_PIECES=1000,MAX_TOTAL=10_000_000_000_000;

type Mat={T:number;BT:number;plW:number;plH:number;hdfW:number;hdfH:number;kerf:number;minLeft:number;trim:{t:number;b:number;l:number;r:number};grain:'yes'|'no'};
type ModuleType='drawers'|'doors'|'open'|'panel';
type Mod={id:string;name:string;type:ModuleType;x:number;y:number;w:number;h:number;d:number;legH:number;ovS:number;ovF:number;nDr:number;nDoor:number;nSh:number;qty:number};
type Material='board'|'hdf';
type Extra={id:string;name:string;material:Material;a:number;b:number;qty:number};
type Pricing={boardSheetMinor:number;hdfSheetMinor:number;hardwareMinor:number;labourCentiHours:number;hourlyRateMinor:number;otherMinor:number;markupBp:number;vatBp:number};
export type WorkshopInput={format:'growth-workshop-input/1';units:{length:'0.1mm';money:'minor';percent:'basis-points';hours:'0.01h'};currency:string;material:Mat;rules:Record<string,number>;modules:Mod[];extras:Extra[];pricing:Pricing};

/** Configurator defaults, converted to tenths of a millimetre. */
const DEF_MAT:Mat={T:160,BT:30,plW:28000,plH:20700,hdfW:28000,hdfH:20700,kerf:30,minLeft:1500,trim:{t:10,b:10,l:0,r:0},grain:'no'};
const RULE_IDS=['frGapS','frGapEdge','frGapMid','backGapH','backGapW','drShort','drLow','slide','fbLow','groove','shGap','shBack','doorMid','topOvS','topOvF','legDef'] as const;
const DEF_RULES:Record<string,number>={frGapS:35,frGapEdge:30,frGapMid:40,backGapH:10,backGapW:70,drShort:200,drLow:480,slide:70,fbLow:150,groove:75,shGap:10,shBack:100,doorMid:30,topOvS:10,topOvF:200,legDef:1040};
const TYPES=['drawers','doors','open','panel'] as const;
const META_KEYS=['shopName','shopContact','quoteNumber','quoteDate','validUntil','clientName','clientContact','deliveryAddress','dueDate','notes','terms'];
const PRICING_KEYS=['boardSheetPrice','hdfSheetPrice','hardwareCost','labourHours','hourlyRate','otherCost','markupPct','vatPct'];
/** Stable part keys, their English names and the configurator's names (used for grouping, as the configurator does). */
const NAMES:Record<string,[string,string]>={top:['Top','Viršus'],side:['Side','Šoninė'],bottom:['Bottom','Dugnas'],back:['Back panel','Nugarėlė'],shelf:['Shelf','Lentyna'],
 'drawer-front':['Drawer front','Stalčiaus fasadas'],'drawer-side':['Drawer side','Stalčiaus šonas'],'drawer-end':['Drawer front/back','Stalčiaus priekis / galas'],
 'drawer-bottom':['Drawer bottom','Stalčiaus dugnas'],door:['Door','Durelės'],panel:['Panel','Panelė'],extra:['Extra part','Papildoma detalė']};
/** The configurator's calibration: two measured chests of drawers (CAL_MOD and CAL_EXPECT), in tenths of a millimetre. */
const CAL_EXPECT:[string,number,number,number][]=[['top',5020,3800,2],['side',3640,3600,4],['bottom',5000,3570,2],['back',3950,4860,2],['drawer-front',4930,1930,4],['drawer-side',3400,1450,8],['drawer-end',4220,1300,8],['drawer-bottom',3400,4370,4]];

const invalid=(message:string):never=>bad('invalid_project',message);
const isNum=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
/** A decimal from the file as an exact integer of 1/scale units; anything finer is refused rather than rounded. */
function scaled(v:unknown,scale:number,min:number,max:number,label:string):number{
 if(!isNum(v)||v<min||v>max)invalid(`${label} must be a number from ${min} to ${max}.`);
 const x=(v as number)*scale,r=Math.round(x);if(Math.abs(x-r)>1e-6)invalid(`${label} has more decimals than allowed.`);return r===0?0:r;
}
function count(v:unknown,min:number,max:number,label:string):number{if(!Number.isSafeInteger(v)||(v as number)<min||(v as number)>max)invalid(`${label} must be a whole number from ${min} to ${max}.`);return v as number;}
function label(v:unknown,max:number,what:string):string{
 if(v===undefined||v===null)return '';if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029]/.test(v))invalid(`${what} must be text of up to ${max} characters.`);return (v as string).trim();
}
function keys(v:Record<string,unknown>,allowed:readonly string[],what:string){for(const k of Object.keys(v))if(!allowed.includes(k))invalid(`${what} has an unsupported field: ${k}.`);return v;}
const object=(v:unknown,what:string)=>{if(!v||typeof v!=='object'||Array.isArray(v))invalid(what+' must be an object.');return v as Record<string,unknown>;};
const partId=(v:unknown,what:string)=>{if(typeof v!=='string'||!/^[a-z][a-z0-9_-]{0,63}$/.test(v))invalid(what+' must be lowercase letters, digits, - or _.');return v as string;};

/** Validates a configurator export and converts it to exact integers. Mirrors the configurator's own import checks
 * (validateProjectData), refuses unknown fields and values finer than its units, and lists what is not stored. */
export function normalizeProject(file:unknown,currencyCode:unknown){
 const code=currency(currencyCode),exp=exponentOf(code),o=object(file,'The project file');
 keys(o,['format','schemaVersion','exportedAt','name','mods','extras','mat','rules','meta','pricing'],'The project file');
 if(o.format!==SOURCE_FORMAT||o.schemaVersion!==SOURCE_SCHEMA)invalid(`Use a project file exported by the configurator (format "${SOURCE_FORMAT}", schema ${SOURCE_SCHEMA}).`);
 const notStored:string[]=[];if(o.exportedAt!==undefined)notStored.push('exportedAt');
 const name=label(o.name,120,'The project name');
 if(!Array.isArray(o.mods)||o.mods.length>500)invalid('The module list is missing or has more than 500 modules.');
 const m0=o.mat===undefined?{}:object(o.mat,'The material settings');
 keys(m0,['T','BT','plW','plH','hdfW','hdfH','kerf','minLeft','trim','grain','colBody','colFront'],'The material settings');
 for(const k of ['colBody','colFront'])if(m0[k]!==undefined)notStored.push('mat.'+k);
 const t0=m0.trim===undefined?{}:object(m0.trim,'The sheet trim');keys(t0,['t','b','l','r'],'The sheet trim');
 const mm=(src:Record<string,unknown>,k:string,def:number,min:number,max:number,what:string)=>src[k]===undefined?def:scaled(src[k],10,min,max,what);
 const material:Mat={T:mm(m0,'T',DEF_MAT.T,0,50000,'Board thickness'),BT:mm(m0,'BT',DEF_MAT.BT,0,50000,'Back panel thickness'),plW:mm(m0,'plW',DEF_MAT.plW,0,50000,'Board sheet length'),plH:mm(m0,'plH',DEF_MAT.plH,0,50000,'Board sheet width'),
  hdfW:mm(m0,'hdfW',DEF_MAT.hdfW,0,50000,'HDF sheet length'),hdfH:mm(m0,'hdfH',DEF_MAT.hdfH,0,50000,'HDF sheet width'),kerf:mm(m0,'kerf',DEF_MAT.kerf,0,50000,'Saw kerf'),minLeft:mm(m0,'minLeft',DEF_MAT.minLeft,0,50000,'Minimum offcut'),
  trim:{t:mm(t0,'t',DEF_MAT.trim.t,0,10000,'Sheet trim'),b:mm(t0,'b',DEF_MAT.trim.b,0,10000,'Sheet trim'),l:mm(t0,'l',DEF_MAT.trim.l,0,10000,'Sheet trim'),r:mm(t0,'r',DEF_MAT.trim.r,0,10000,'Sheet trim')},
  grain:m0.grain===undefined?DEF_MAT.grain:m0.grain==='yes'||m0.grain==='no'?m0.grain:invalid('Grain must be "yes" or "no".')};
 for(const k of ['T','BT','plW','plH','hdfW','hdfH','kerf'] as const)if(material[k]<=0)invalid('Material sizes and the saw kerf must be greater than zero.');
 const tr=material.trim;if(tr.l+tr.r>=material.plW||tr.t+tr.b>=material.plH||tr.l+tr.r>=material.hdfW||tr.t+tr.b>=material.hdfH)invalid('The sheet trim cannot remove the whole sheet.');
 const r0=o.rules===undefined?{}:object(o.rules,'The workshop rules');keys(r0,RULE_IDS,'The workshop rules');
 const rules:Record<string,number>={};for(const k of RULE_IDS)rules[k]=r0[k]===undefined?DEF_RULES[k]:scaled(r0[k],10,0,10000,'Workshop rule '+k);
 const ids=new Set<string>();
 const modules:Mod[]=(o.mods as unknown[]).map((raw,i)=>{
  const n=object(raw,`Module ${i+1}`);keys(n,['id','name','type','x','y','w','h','d','legH','ovS','ovF','nDr','nDoor','nSh','qty'],`Module ${i+1}`);
  if(!TYPES.includes(n.type as ModuleType))invalid(`Module ${i+1} has an unknown type.`);
  const id=n.id===undefined?'m'+(i+1):partId(n.id,`Module ${i+1} ID`);if(ids.has(id))invalid(`Module ID ${id} is used twice.`);ids.add(id);
  const v=(k:string,def:number)=>n[k]===undefined?def:n[k];
  return {id,name:label(n.name,120,`Module ${i+1} name`),type:n.type as ModuleType,x:scaled(v('x',0),10,-50000,50000,`Module ${i+1} position`),y:scaled(v('y',0),10,0,50000,`Module ${i+1} position`),
   w:scaled(v('w',600),10,0.1,30000,`Module ${i+1} width`),h:scaled(v('h',720),10,0.1,30000,`Module ${i+1} height`),d:scaled(v('d',560),10,0.1,30000,`Module ${i+1} depth`),
   legH:scaled(v('legH',0),10,0,50000,`Module ${i+1} leg height`),ovS:scaled(v('ovS',0),10,0,50000,`Module ${i+1} side overhang`),ovF:scaled(v('ovF',0),10,0,50000,`Module ${i+1} front overhang`),
   nDr:count(v('nDr',2),1,1000,`Module ${i+1} drawers`),nDoor:count(v('nDoor',1),1,1000,`Module ${i+1} doors`),nSh:count(v('nSh',1),0,1000,`Module ${i+1} shelves`),qty:count(v('qty',1),1,1000,`Module ${i+1} quantity`)};
 });
 if(o.extras!==undefined&&(!Array.isArray(o.extras)||o.extras.length>1000))invalid('The extra parts list is invalid or has more than 1000 rows.');
 const extras:Extra[]=((o.extras??[]) as unknown[]).map((raw,j)=>{
  const x=object(raw,`Extra part ${j+1}`);keys(x,['id','name','mat','a','b','q'],`Extra part ${j+1}`);
  const id=x.id===undefined?'x'+(j+1):partId(x.id,`Extra part ${j+1} ID`);if(ids.has(id))invalid(`Part ID ${id} is used twice.`);ids.add(id);
  if(x.mat!=='Plokštė'&&x.mat!=='HDF')invalid(`Extra part ${j+1} must use "Plokštė" or "HDF".`);
  return {id,name:label(x.name,120,`Extra part ${j+1} name`),material:x.mat==='HDF'?'hdf' as const:'board' as const,a:scaled(x.a,10,0.1,30000,`Extra part ${j+1} length`),b:scaled(x.b,10,0.1,30000,`Extra part ${j+1} width`),qty:count(x.q,1,10000,`Extra part ${j+1} quantity`)};
 });
 if(o.meta!==undefined){const meta=object(o.meta,'The meta block');for(const k of Object.keys(meta)){if(!META_KEYS.includes(k))invalid('The meta block has an unsupported field: '+k+'.');if(meta[k]!==''&&meta[k]!==null&&meta[k]!==undefined)notStored.push('meta.'+k);}}
 const p0=o.pricing===undefined?{}:object(o.pricing,'The pricing');keys(p0,PRICING_KEYS,'The pricing');
 const money=(k:string,what:string)=>p0[k]===undefined?0:scaled(p0[k],10**exp,0,10_000_000,what);
 const pricing:Pricing={boardSheetMinor:money('boardSheetPrice','The board sheet price'),hdfSheetMinor:money('hdfSheetPrice','The HDF sheet price'),hardwareMinor:money('hardwareCost','The hardware cost'),
  labourCentiHours:p0.labourHours===undefined?0:scaled(p0.labourHours,100,0,100_000,'Labour hours'),hourlyRateMinor:money('hourlyRate','The hourly rate'),otherMinor:money('otherCost','Other costs'),
  markupBp:p0.markupPct===undefined?0:scaled(p0.markupPct,100,0,1000,'The markup percentage'),vatBp:p0.vatPct===undefined?0:scaled(p0.vatPct,100,0,100,'The VAT percentage')};
 const input:WorkshopInput={format:'growth-workshop-input/1',units:{length:'0.1mm',money:'minor',percent:'basis-points',hours:'0.01h'},currency:code,material,rules,modules,extras,pricing};
 return {input,name,notStored};
}

const floorDiv=(a:number,b:number)=>Math.floor(a/b);
type PartLine={id:string;module:string;key:string;name:string;source:string;material:Material;a:number;b:number;perModule:number;moduleQty:number;total:number;role:string};
type Warning={module:string;code:string;message:string};

/** One module's parts, exactly as the configurator's modParts, in tenths of a millimetre. */
function moduleParts(m:Mod,R:Record<string,number>,M:Mat){
 const T=M.T,BT=M.BT,parts:PartLine[]=[],warnings:Warning[]=[],info={runner:0,drawers:0,doorH:0,doors:0};
 const add=(key:string,a:number,b:number,q:number,role:string,material:Material='board',own=false)=>{
  if(q<=0)return;const [english,source]=NAMES[key],name=own&&m.name?m.name:english,src=own&&m.name?m.name:source;
  parts.push({id:m.id+'.'+key,module:m.id,key,name,source:src,material,a,b,perModule:q,moduleQty:m.qty,total:q*m.qty,role});
  if(!(a>0&&b>0))warnings.push({module:m.id,code:'non_positive',message:`${name}: a dimension is zero or negative.`});
 };
 const w=m.w,h=m.h,d=m.d;
 if(m.type==='panel'){add('panel',h,w,1,'front','board',true);return {parts,warnings,info};}
 const leg=Math.max(0,m.legH),Hb=h-leg,sideD=d-m.ovF,sideH=Hb-2*T,innerW=w-2*T;
 if(sideH<=0||innerW<=0||sideD<=BT)warnings.push({module:m.id,code:'too_small',message:'The module is too small for its board thickness.'});
 add('top',w+2*m.ovS,d,1,'body');add('side',sideH,sideD,2,'body');add('bottom',w,sideD-BT,1,'body');add('back',Hb-R.backGapH,w-2*R.backGapW,1,'body','hdf');
 const nSh=m.type==='doors'||m.type==='open'?Math.max(0,m.nSh):0;
 if(nSh)add('shelf',innerW-2*R.shGap,sideD-R.shBack,nSh,'body');
 const fw=w-2*R.frGapS;
 if(m.type==='drawers'){
  const n=Math.max(1,m.nDr),gap=2*R.frGapEdge+(n-1)*R.frGapMid,fh=floorDiv(Hb-gap,n*10)*10;
  const boxL=sideD-R.drShort,boxH=fh-R.drLow,fbW=innerW-2*R.slide-2*T,fbH=boxH-R.fbLow;
  add('drawer-front',fw,fh,n,'front');add('drawer-side',boxL,boxH,2*n,'box');add('drawer-end',fbW,fbH,2*n,'box');add('drawer-bottom',boxL,fbW+2*R.groove,n,'box','hdf');
  if(boxH<500)warnings.push({module:m.id,code:'low_drawer',message:`The drawer box is only ${fmtMm(boxH)} mm high.`});
  info.drawers=n;info.runner=Math.max(2500,floorDiv(sideD-50,500)*500);
 }
 if(m.type==='doors'){
  const n=Math.max(1,m.nDoor),dw=floorDiv(fw-(n-1)*R.doorMid,n*10)*10,dh=Hb-2*R.frGapEdge;
  add('door',dh,dw,n,'front');info.doorH=dh;info.doors=n;
 }
 return {parts,warnings,info};
}

/** All parts, hardware counts and the grouped cut list (identical material, configurator name and size), as projectParts. */
export function projectParts(input:Pick<WorkshopInput,'material'|'rules'|'modules'|'extras'>){
 const parts:PartLine[]=[],warnings:Warning[]=[],runners=new Map<number,number>();let legs=0,hinges=0,handles=0;
 for(const m of input.modules){
  const r=moduleParts(m,input.rules,input.material),q=m.qty;parts.push(...r.parts);warnings.push(...r.warnings);
  if(m.type!=='panel'&&m.legH>0)legs+=4*q;
  if(m.type==='drawers'){runners.set(r.info.runner,(runners.get(r.info.runner)??0)+r.info.drawers*q);handles+=r.info.drawers*q;}
  if(m.type==='doors'){hinges+=(r.info.doorH>15000?4:r.info.doorH>10000?3:2)*r.info.doors*q;handles+=r.info.doors*q;}
 }
 for(const x of input.extras)parts.push({id:x.id,module:'',key:'extra',name:x.name||NAMES.extra[0],source:x.name||NAMES.extra[1],material:x.material,a:x.a,b:x.b,perModule:x.qty,moduleQty:1,total:x.qty,role:'extra'});
 const groups:{material:Material;name:string;source:string;a:number;b:number;total:number;parts:string[];modules:string[]}[]=[];
 for(const l of parts){
  let g=groups.find(x=>x.material===l.material&&x.source===l.source&&x.a===l.a&&x.b===l.b);
  if(!g){g={material:l.material,name:l.name,source:l.source,a:l.a,b:l.b,total:0,parts:[],modules:[]};groups.push(g);}
  g.total+=l.total;if(!g.parts.includes(l.id))g.parts.push(l.id);if(l.module&&!g.modules.includes(l.module))g.modules.push(l.module);
 }
 const hardware={legs,runners:[...runners.entries()].sort((a,b)=>a[0]-b[0]).map(([length,n])=>({length,count:n})),hinges,handles};
 return {parts,groups,hardware,warnings};
}

type Rect=[number,number,number,number];
type Item={g:number;w:number;h:number};
type Placed={group:number;x:number;y:number;w:number;h:number;rotated:boolean};
type Sheet={free:Rect[];placed:Placed[];cuts:number};
const ORDERS=['area','long','short','w','h','perim'] as const,FITS=['bssf','baf','blsf'] as const;
const byOrder:Record<string,(x:Item,y:Item)=>number>={area:(x,y)=>y.w*y.h-x.w*x.h,long:(x,y)=>Math.max(y.w,y.h)-Math.max(x.w,x.h)||Math.min(y.w,y.h)-Math.min(x.w,x.h),
 short:(x,y)=>Math.min(y.w,y.h)-Math.min(x.w,x.h)||Math.max(y.w,y.h)-Math.max(x.w,x.h),w:(x,y)=>y.w-x.w||y.h-x.h,h:(x,y)=>y.h-x.h||y.w-x.w,perim:(x,y)=>(y.w+y.h)-(x.w+x.h)};
function ordered(items:Item[],key:string):Item[]{return items.map((it,i)=>({it,i})).sort((a,b)=>byOrder[key](a.it,b.it)||a.i-b.i).map(x=>x.it);}
/** The configurator's free guillotine placement with kerf, without its random elements. A free area too small for every
 * remaining piece is set aside instead of being scanned again; it stays an offcut, and the free list keeps its creation
 * order, so the plan is the same as scanning everything. A sheet whose largest free area cannot hold the piece is skipped, and a
 * run that needs more sheets than the limit (the best plan so far) stops, since it cannot be chosen; it also stops as soon as
 * the remaining pieces need more area than its usable free areas and the sheets it has left. */
function guillotine(list:Item[],W:number,H:number,kerf:number,split:number,fit:string,rotate:boolean,limit=Infinity):Sheet[]|null{
 const n=list.length,needW:number[]=new Array(n),needH:number[]=new Array(n),mode=fit==='baf'?1:fit==='blsf'?2:0;
 const rest:number[]=new Array(n+1);rest[n]=0;
 for(let i=n-1,mw=Infinity,mh=Infinity;i>=0;i--){const it=list[i];if(rotate){mw=Math.min(mw,it.w,it.h);mh=mw;}else{mw=Math.min(mw,it.w);mh=Math.min(mh,it.h);}needW[i]=mw;needH[i]=mh;rest[i]=rest[i+1]+it.w*it.h;}
 type Work={free:Rect[];seq:number[];dead:Rect[];deadSeq:number[];placed:Placed[];cuts:number;maxW:number;maxH:number;maxL:number;maxS:number};
 const stats=(s:Work)=>{let w=0,h=0,l=0,m=0;for(const r of s.free){if(r[2]>w)w=r[2];if(r[3]>h)h=r[3];const a=Math.max(r[2],r[3]),b=Math.min(r[2],r[3]);if(a>l)l=a;if(b>m)m=b;}s.maxW=w;s.maxH=h;s.maxL=l;s.maxS=m;};
 const sheets:Work[]=[],fits=(av:number,need:number)=>need<=av&&(av===need||av-need>=kerf);let seq=0,liveArea=0;
 for(let i=0;i<n;i++){
  if(limit!==Infinity&&rest[i]>liveArea+(limit-sheets.length)*W*H)return null;
  const it=list[i],nw=needW[i],nh=needH[i],turns=rotate&&it.w!==it.h?2:1;let best:{si:number;ri:number;rot:boolean}|null=null,b0=0,b1=0;
  for(let si=0;si<sheets.length;si++){
   const s=sheets[si];if(!s.free.length||(rotate?Math.max(it.w,it.h)>s.maxL||Math.min(it.w,it.h)>s.maxS:it.w>s.maxW||it.h>s.maxH))continue;
   let k=0;for(let j=0;j<s.free.length;j++){const r=s.free[j];if(rotate?Math.min(r[2],r[3])<nw:r[2]<nw||r[3]<nh){s.dead.push(r);s.deadSeq.push(s.seq[j]);liveArea-=r[2]*r[3];}else{s.free[k]=r;s.seq[k]=s.seq[j];k++;}}
   if(k<s.free.length){s.free.length=k;s.seq.length=k;stats(s);}
   for(let ri=0;ri<k;ri++){const fw=s.free[ri][2],fh=s.free[ri][3];
    for(let t=0;t<turns;t++){const pw=t?it.h:it.w,ph=t?it.w:it.h;if(!fits(fw,pw)||!fits(fh,ph))continue;
     const dw=fw-pw,dh=fh-ph,s0=mode===1?fw*fh-pw*ph:mode===2?Math.max(dw,dh):Math.min(dw,dh),s1=mode===0?Math.max(dw,dh):Math.min(dw,dh);
     if(!best||s0<b0||(s0===b0&&s1<b1)){best={si,ri,rot:t===1};b0=s0;b1=s1;}}
   }
  }
  if(!best){let rot:boolean|null=null;for(let t=0;t<turns;t++)if(fits(W,t?it.h:it.w)&&fits(H,t?it.w:it.h)){rot=t===1;break;}
   if(rot===null||sheets.length>=limit)return null;sheets.push({free:[[0,0,W,H]],seq:[seq++],dead:[],deadSeq:[],placed:[],cuts:0,maxW:W,maxH:H,maxL:Math.max(W,H),maxS:Math.min(W,H)});liveArea+=W*H;best={si:sheets.length-1,ri:0,rot};}
  const s=sheets[best.si],[x,y,fw,fh]=s.free.splice(best.ri,1)[0],w=best.rot?it.h:it.w,h=best.rot?it.w:it.h,dx=Math.max(0,fw-w),dy=Math.max(0,fh-h);
  s.seq.splice(best.ri,1);liveArea-=fw*fh;s.placed.push({group:it.g,x,y,w,h,rotated:best.rot});
  const add=(r:Rect)=>{if(r[2]>0&&r[3]>0){s.free.push(r);s.seq.push(seq++);liveArea+=r[2]*r[3];}};
  if(split===0?dx<dy:dx>=dy){if(dy>0){s.cuts++;add([x,y+h+kerf,fw,dy-kerf]);}if(dx>0){s.cuts++;add([x+w+kerf,y,dx-kerf,h]);}}
  else{if(dx>0){s.cuts++;add([x+w+kerf,y,dx-kerf,fh]);}if(dy>0){s.cuts++;add([x,y+h+kerf,w,dy-kerf]);}}
  stats(s);
 }
 return sheets.map(s=>{const all:[number,Rect][]=[...s.free.map((r,j)=>[s.seq[j],r] as [number,Rect]),...s.dead.map((r,j)=>[s.deadSeq[j],r] as [number,Rect])].sort((a,b)=>a[0]-b[0]);
  return {free:all.map(x=>x[1]),placed:s.placed,cuts:s.cuts};});
}
const transpose=(sheets:Sheet[]):Sheet[]=>sheets.map(s=>({cuts:s.cuts,placed:s.placed.map(p=>({group:p.group,x:p.y,y:p.x,w:p.h,h:p.w,rotated:p.w!==p.h?!p.rotated:p.rotated})),free:s.free.map(r=>[r[1],r[0],r[3],r[2]] as Rect)}));
/** Adjacent free rectangles with a shared full edge become one offcut (the configurator's mergeFree). */
function mergeFree(rects:Rect[]):Rect[]{
 const out=rects.map(r=>[...r] as Rect);let changed=true;
 while(changed){changed=false;
  outer:for(let i=0;i<out.length;i++)for(let j=i+1;j<out.length;j++){const a=out[i],b=out[j];
   if(a[1]===b[1]&&a[3]===b[3]&&a[0]+a[2]===b[0]){a[2]+=b[2];out.splice(j,1);changed=true;break outer;}
   if(a[1]===b[1]&&a[3]===b[3]&&b[0]+b[2]===a[0]){a[0]=b[0];a[2]+=b[2];out.splice(j,1);changed=true;break outer;}
   if(a[0]===b[0]&&a[2]===b[2]&&a[1]+a[3]===b[1]){a[3]+=b[3];out.splice(j,1);changed=true;break outer;}
   if(a[0]===b[0]&&a[2]===b[2]&&b[1]+b[3]===a[1]){a[1]=b[1];a[3]+=b[3];out.splice(j,1);changed=true;break outer;}
  }
 }
 return out;
}
/** Usable offcuts have both sides at least the minimum offcut; scrap is the rest that is not a part. */
function measure(sheets:Sheet[],W:number,H:number,minLeft:number){
 let parts=0,offcutArea=0,cuts=0,largest:{w:number;h:number}|null=null;
 const out=sheets.map(s=>{let used=0;for(const p of s.placed)used+=p.w*p.h;parts+=used;cuts+=s.cuts;
  const offcuts=mergeFree(s.free).filter(r=>r[2]>=minLeft&&r[3]>=minLeft);
  for(const r of offcuts){const a=r[2]*r[3];offcutArea+=a;if(!largest||a>largest.w*largest.h)largest={w:r[2],h:r[3]};}
  return {placements:s.placed,offcuts,cuts:s.cuts,partsArea:used};});
 const total=sheets.length*W*H;
 return {sheets:out,summary:{sheets:sheets.length,partsArea:parts,offcutArea,scrapArea:Math.max(0,total-parts-offcutArea),largestOffcut:largest as {w:number;h:number}|null,cuts}};
}
type Measured=ReturnType<typeof measure>;
/** Fewer sheets, then less scrap, then a larger single offcut, then fewer cuts; the first strategy wins a tie. */
function better(a:Measured,b:Measured){const A=a.summary,B=b.summary,big=(x:typeof A)=>x.largestOffcut?x.largestOffcut.w*x.largestOffcut.h:0;
 return A.sheets!==B.sheets?A.sheets<B.sheets:A.scrapArea!==B.scrapArea?A.scrapArea<B.scrapArea:big(A)!==big(B)?big(A)>big(B):A.cuts<B.cuts;}

/** Sheet plan for one material: every fixed strategy (6 orders × 2 splits × 3 fits, also across the sheet when rotation is
 * allowed) is tried and the best kept, so the same revision always gives the same plan. */
function planMaterial(material:Material,groups:ReturnType<typeof projectParts>['groups'],M:Mat){
 const hdf=material==='hdf',W=(hdf?M.hdfW:M.plW)-M.trim.l-M.trim.r,H=(hdf?M.hdfH:M.plH)-M.trim.t-M.trim.b,rotate=hdf||M.grain!=='yes',kerf=M.kerf;
 const fits=(w:number,h:number)=>w>0&&h>0&&w<=W&&h<=H&&(W===w||W-w>=kerf)&&(H===h||H-h>=kerf);
 const items:Item[]=[],unplaced:{group:number;a:number;b:number;count:number}[]=[];
 groups.forEach((g,i)=>{if(g.material!==material)return;if(fits(g.a,g.b)||(rotate&&fits(g.b,g.a)))for(let k=0;k<g.total;k++)items.push({g:i,w:g.a,h:g.b});else unplaced.push({group:i,a:g.a,b:g.b,count:g.total});});
 if(items.length>MAX_PIECES)bad('invalid_project',`A sheet plan is limited to ${MAX_PIECES} pieces per material.`);
 let best:Measured|null=null,strategy:{index:number;order:string;split:number;fit:string;across:boolean}|null=null,index=0;
 if(items.length)for(const across of rotate?[false,true]:[false])for(const order of ORDERS){const list=ordered(items,order);for(const split of [0,1])for(const fit of FITS){
  const limit=best?best.summary.sheets:Infinity,run=across?guillotine(list,H,W,kerf,split,fit,rotate,limit):guillotine(list,W,H,kerf,split,fit,rotate,limit);
  if(run){const m=measure(across?transpose(run):run,W,H,M.minLeft);if(!best||better(m,best)){best=m;strategy={index,order,split,fit,across};}}
  index++;
 }}
 return {material,thickness:hdf?M.BT:M.T,sheet:{w:hdf?M.hdfW:M.plW,h:hdf?M.hdfH:M.plH},usable:{w:W,h:H},rotation:rotate,pieces:items.length,strategy,tried:index,
  sheets:best?best.sheets:[],summary:best?best.summary:{sheets:0,partsArea:0,offcutArea:0,scrapArea:0,largestOffcut:null,cuts:0},unplaced};
}

function safeTotal(...values:number[]){for(const v of values)if(!Number.isSafeInteger(v)||v>MAX_TOTAL)bad('invalid_amount','The estimate is too large.');}
/** The configurator's quote: material only when every piece is planned, then hardware, labour, other costs, markup and VAT. */
function estimate(input:WorkshopInput,plans:ReturnType<typeof planMaterial>[]){
 const p=input.pricing,ready=plans.every(x=>x.unplaced.length===0),sheetsOf=(m:Material)=>plans.find(x=>x.material===m)?.summary.sheets??0;
 const board=sheetsOf('board'),hdf=sheetsOf('hdf'),boardMinor=ready?board*p.boardSheetMinor:0,hdfMinor=ready?hdf*p.hdfSheetMinor:0,labourMinor=share(p.hourlyRateMinor,p.labourCentiHours*100);
 safeTotal(boardMinor,hdfMinor,labourMinor);
 const cost=boardMinor+hdfMinor+p.hardwareMinor+labourMinor+p.otherMinor;safeTotal(cost);
 const markup=share(cost,p.markupBp),net=cost+markup;safeTotal(markup,net);const vat=share(net,p.vatBp),total=net+vat;safeTotal(vat,total);
 return {currency:input.currency,ready,lines:[{key:'board-sheets',quantity:board,unitMinor:p.boardSheetMinor,amountMinor:boardMinor},{key:'hdf-sheets',quantity:hdf,unitMinor:p.hdfSheetMinor,amountMinor:hdfMinor},
  {key:'hardware',quantity:1,unitMinor:p.hardwareMinor,amountMinor:p.hardwareMinor},{key:'labour',quantity:p.labourCentiHours,unitMinor:p.hourlyRateMinor,amountMinor:labourMinor},{key:'other',quantity:1,unitMinor:p.otherMinor,amountMinor:p.otherMinor}],
  costMinor:cost,markupBp:p.markupBp,markupMinor:markup,netMinor:net,vatBp:p.vatBp,vatMinor:vat,totalMinor:total};
}

/** The full calculation for one revision input. Pure: the same input always gives the same JSON. */
export function calculate(input:WorkshopInput){
 const pp=projectParts(input),plans=(['board','hdf'] as const).filter(m=>pp.groups.some(g=>g.material===m)).map(m=>planMaterial(m,pp.groups,input.material));
 return {engine:ENGINE,parts:pp.parts,cutList:pp.groups,hardware:pp.hardware,warnings:pp.warnings,plans,estimate:estimate(input,plans)};
}
export type WorkshopResult=ReturnType<typeof calculate>;

/** Exact display of tenths of a millimetre. */
export function fmtMm(d:number){const a=Math.abs(d);return (d<0?'-':'')+Math.floor(a/10)+(a%10?'.'+(a%10):'');}
const mmValue=(d:number)=>d/10;
const fmtBp=(bp:number)=>Math.floor(bp/100)+(bp%100?'.'+String(bp%100).padStart(2,'0').replace(/0$/,''):'');
const pct=(part:number,whole:number)=>{if(!whole)return '0.0 %';const t=Math.floor(part*1000/whole);return Math.floor(t/10)+'.'+(t%10)+' %';};
const sheetCount=(result:WorkshopResult,m:Material)=>result.plans.find(x=>x.material===m)?.summary.sheets??0;
type Change={module:string;from:{w:number;h:number;d:number};to:{w:number;h:number;d:number};shifted:string[]};
const changeView=(c:Change)=>({module:c.module,from:{width:mmValue(c.from.w),height:mmValue(c.from.h),depth:mmValue(c.from.d)},to:{width:mmValue(c.to.w),height:mmValue(c.to.h),depth:mmValue(c.to.d)},shifted:c.shifted});
const changeText=(c:Change)=>{const parts:string[]=[];for(const [k,label] of [['w','width'],['h','height'],['d','depth']] as const)if(c.from[k]!==c.to[k])parts.push(label+' '+fmtMm(c.from[k])+' → '+fmtMm(c.to[k])+' mm');
 return c.module+': '+parts.join(', ')+(c.shifted.length?'; moved '+c.shifted.join(', '):'');};
const param=(p:URLSearchParams,k:string,required:boolean)=>{const v=p.get(k);if(v===null||v===''){if(required)bad('invalid_request',`The ${k} number is required.`);return null;}if(!/^[1-9]\d{0,8}$/.test(v))bad('invalid_request',`The ${k} must be a whole number.`);return Number(v);};

export class WorkshopStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS workshop_projects (
    tenant_id TEXT NOT NULL, number INTEGER NOT NULL CHECK(number>0), name TEXT NOT NULL, current_revision INTEGER NOT NULL CHECK(current_revision>0),
    created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,number));
   CREATE TABLE IF NOT EXISTS workshop_revisions (
    tenant_id TEXT NOT NULL, project_number INTEGER NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), engine TEXT NOT NULL,
    source TEXT NOT NULL CHECK(source IN ('import','resize')), change_json TEXT, input_json TEXT NOT NULL, input_sha256 TEXT NOT NULL, result_json TEXT NOT NULL, result_sha256 TEXT NOT NULL, ready INTEGER NOT NULL CHECK(ready IN (0,1)),
    currency TEXT NOT NULL, total_minor INTEGER NOT NULL, board_sheets INTEGER NOT NULL, hdf_sheets INTEGER NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL,
    PRIMARY KEY(tenant_id,project_number,revision));`);
  appendOnly(this.db,'workshop_revisions');
 }
 /** Saves an imported file as revision 1 of a new project, or as the next revision of an existing one (optimistic check). */
 importProject(b:{file?:unknown;currency?:unknown;project?:unknown;revision?:unknown;requestKey?:unknown},by:string,now:string){
  const who=actor(by),at=iso(now),key=requestKey(b.requestKey);
  const project=b.project===undefined||b.project===null?null:whole(b.project,1,999_999_999,'invalid_request','A project number');
  if(project===null&&b.revision!==undefined&&b.revision!==null)bad('invalid_request','Give a project number with a revision.');
  const expected=project===null?null:whole(b.revision,1,1_000_000,'invalid_request','The current revision');
  const {input,name,notStored}=normalizeProject(b.file,b.currency),inputJson=JSON.stringify(input),inputSha=sha(inputJson);
  const result=calculate(input),resultJson=JSON.stringify(result),resultSha=sha(resultJson);
  return this.command('workshop:import',key,{project,revision:expected,name,inputSha},now,()=>{
   let number:number,revision:number;
   if(project===null){number=this.nextNumber('workshop-project');revision=1;
    this.run('INSERT INTO workshop_projects(tenant_id,number,name,current_revision,created_at,created_by,updated_at) VALUES(?,?,?,?,?,?,?)',this.tenant,number,name,1,at,who,at);}
   else{const row=this.get('SELECT current_revision FROM workshop_projects WHERE tenant_id=? AND number=?',this.tenant,project);if(!row)bad('not_found','Project not found.');
    if(Number(row!.current_revision)!==expected)bad('stale_revision','This project has a newer revision. Reload it and import again.');
    number=project;revision=expected!+1;this.run('UPDATE workshop_projects SET name=?,current_revision=?,updated_at=? WHERE tenant_id=? AND number=?',name,revision,at,this.tenant,number);}
   return {...this.insertRevision(number,revision,'import',null,inputJson,inputSha,result,resultJson,resultSha,who,at),notStored};
  });
 }
 private insertRevision(number:number,revision:number,source:'import'|'resize',change:unknown,inputJson:string,inputSha:string,result:WorkshopResult,resultJson:string,resultSha:string,who:string,at:string){
  const e=result.estimate,board=sheetCount(result,'board'),hdf=sheetCount(result,'hdf');
  this.run('INSERT INTO workshop_revisions(tenant_id,project_number,revision,engine,source,change_json,input_json,input_sha256,result_json,result_sha256,ready,currency,total_minor,board_sheets,hdf_sheets,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
   this.tenant,number,revision,ENGINE,source,change===null?null:JSON.stringify(change),inputJson,inputSha,resultJson,resultSha,e.ready?1:0,e.currency,e.totalMinor,board,hdf,at,who);
  return {project:number,revision,engine:ENGINE,ready:e.ready,boardSheets:board,hdfSheets:hdf,totalMinor:e.totalMinor,currency:e.currency,total:formatMinor(e.totalMinor,e.currency),
   warnings:result.warnings.length,inputSha256:inputSha,resultSha256:resultSha};
 }
 /** Changes one module's width, height or depth and saves the next revision, so the 3D view, the console and workflows edit
  * through one command. With shift, modules in the same row that start at or after its old right edge move by the width
  * change, as neighbours do in the configurator's front drawing. */
 resizeModule(b:{project?:unknown;revision?:unknown;module?:unknown;width?:unknown;height?:unknown;depth?:unknown;shift?:unknown;requestKey?:unknown},by:string,now:string){
  const who=actor(by),at=iso(now),key=requestKey(b.requestKey);
  const project=whole(b.project,1,999_999_999,'invalid_request','A project number'),expected=whole(b.revision,1,1_000_000,'invalid_request','The current revision');
  if(typeof b.module!=='string'||!/^[a-z][a-z0-9_-]{0,63}$/.test(b.module))bad('invalid_request','A module ID is required.');
  if(b.shift!==undefined&&b.shift!==null&&typeof b.shift!=='boolean')bad('invalid_request','Shift must be true or false.');
  const size=(v:unknown,what:string)=>v===undefined||v===null?null:scaled(v,10,0.1,30000,what);
  const w=size(b.width,'The width'),h=size(b.height,'The height'),d=size(b.depth,'The depth'),shift=b.shift===true;
  if(w===null&&h===null&&d===null)bad('invalid_request','Give a new width, height or depth.');
  const row=this.get('SELECT input_json FROM workshop_revisions WHERE tenant_id=? AND project_number=? AND revision=?',this.tenant,project,expected);if(!row)bad('not_found','Revision not found.');
  const input=JSON.parse(String(row!.input_json)) as WorkshopInput,m=input.modules.find(x=>x.id===b.module);if(!m)bad('not_found','Module not found.');
  const mod=m!,from={w:mod.w,h:mod.h,d:mod.d},to={w:w??mod.w,h:h??mod.h,d:d??mod.d};
  if(to.w===from.w&&to.h===from.h&&to.d===from.d)bad('invalid_request','The module already has this size.');
  const shifted:string[]=[];
  if(shift&&to.w!==from.w){const delta=to.w-from.w,right=mod.x+from.w;
   for(const o of input.modules)if(o!==mod&&o.x>=right&&o.y<mod.y+from.h&&mod.y<o.y+o.h){o.x+=delta;if(Math.abs(o.x)>500000)invalid('A module would move outside the drawing.');shifted.push(o.id);}}
  mod.w=to.w;mod.h=to.h;mod.d=to.d;
  const change={module:mod.id,from,to,shifted},inputJson=JSON.stringify(input),inputSha=sha(inputJson),result=calculate(input),resultJson=JSON.stringify(result),resultSha=sha(resultJson);
  return this.command('workshop:resize',key,{project,revision:expected,module:mod.id,to,shift},now,()=>{
   const head=this.get('SELECT current_revision FROM workshop_projects WHERE tenant_id=? AND number=?',this.tenant,project);if(!head)bad('not_found','Project not found.');
   if(Number(head!.current_revision)!==expected)bad('stale_revision','This project has a newer revision. Reload it and try again.');
   this.run('UPDATE workshop_projects SET current_revision=?,updated_at=? WHERE tenant_id=? AND number=?',expected+1,at,this.tenant,project);
   return {...this.insertRevision(project,expected+1,'resize',change,inputJson,inputSha,result,resultJson,resultSha,who,at),change:changeView(change)};
  });
 }
 modules(p:URLSearchParams){
  const r=this.load(p);
  return {modules:r.input.modules.map(m=>({module:m.id,name:m.name,type:m.type,width:mmValue(m.w),height:mmValue(m.h),depth:mmValue(m.d),quantity:m.qty,x:mmValue(m.x),y:mmValue(m.y),project:r.project,revision:r.revision})),project:r.project,revision:r.revision};
 }
 projects(){
  return this.all(`SELECT p.number,p.name,p.current_revision,p.updated_at,r.ready,r.currency,r.total_minor,r.board_sheets,r.hdf_sheets FROM workshop_projects p
   JOIN workshop_revisions r ON r.tenant_id=p.tenant_id AND r.project_number=p.number AND r.revision=p.current_revision WHERE p.tenant_id=? ORDER BY p.number DESC LIMIT 200`,this.tenant)
   .map(r=>({project:Number(r.number),name:String(r.name),revision:Number(r.current_revision),boardSheets:Number(r.board_sheets),hdfSheets:Number(r.hdf_sheets),total:formatMinor(Number(r.total_minor),String(r.currency)),totalMinor:Number(r.total_minor),currency:String(r.currency),ready:Number(r.ready)===1,updatedAt:String(r.updated_at)}));
 }
 revisions(p:URLSearchParams){
  const project=param(p,'project',true)!;if(!this.get('SELECT 1 FROM workshop_projects WHERE tenant_id=? AND number=?',this.tenant,project))bad('not_found','Project not found.');
  return this.all('SELECT revision,engine,source,change_json,created_at,created_by,ready,currency,total_minor,board_sheets,hdf_sheets,input_sha256,result_sha256 FROM workshop_revisions WHERE tenant_id=? AND project_number=? ORDER BY revision DESC',this.tenant,project)
   .map(r=>({revision:Number(r.revision),engine:String(r.engine),source:String(r.source),change:r.change_json===null?'':changeText(JSON.parse(String(r.change_json)) as Change),createdAt:String(r.created_at),createdBy:String(r.created_by),ready:Number(r.ready)===1,boardSheets:Number(r.board_sheets),hdfSheets:Number(r.hdf_sheets),
    total:formatMinor(Number(r.total_minor),String(r.currency)),totalMinor:Number(r.total_minor),currency:String(r.currency),inputSha256:String(r.input_sha256),resultSha256:String(r.result_sha256)}));
 }
 private load(p:URLSearchParams){
  const project=param(p,'project',true)!,asked=param(p,'revision',false);
  const head=this.get('SELECT name,current_revision FROM workshop_projects WHERE tenant_id=? AND number=?',this.tenant,project);if(!head)bad('not_found','Project not found.');
  const row=this.get<Row>('SELECT * FROM workshop_revisions WHERE tenant_id=? AND project_number=? AND revision=?',this.tenant,project,asked??Number(head!.current_revision));if(!row)bad('not_found','Revision not found.');
  return {project,name:String(head!.name),revision:Number(row!.revision),row:row!,input:JSON.parse(String(row!.input_json)) as WorkshopInput,result:JSON.parse(String(row!.result_json)) as WorkshopResult};
 }
 cutList(p:URLSearchParams){
  const r=this.load(p),M=r.input.material;
  return {parts:r.result.cutList.map(g=>({material:g.material==='hdf'?'HDF':'Board',name:g.name,length:mmValue(g.a),width:mmValue(g.b),quantity:g.total,thickness:mmValue(g.material==='hdf'?M.BT:M.T),parts:g.parts.join(', '),modules:g.modules.join(', ')})),
   project:r.project,name:r.name,revision:r.revision,engine:r.result.engine,pieces:r.result.cutList.reduce((a,g)=>a+g.total,0),warnings:r.result.warnings};
 }
 sheets(p:URLSearchParams){
  const r=this.load(p),rows:Row[]=[];
  for(const plan of r.result.plans)plan.sheets.forEach((s,i)=>{const big=s.offcuts.reduce<Rect|null>((m,o)=>!m||o[2]*o[3]>m[2]*m[3]?o:m,null);
   rows.push({material:plan.material==='hdf'?'HDF':'Board',sheet:i+1,pieces:s.placements.length,used:pct(s.partsArea,plan.usable.w*plan.usable.h),largestOffcut:big?fmtMm(big[2])+' × '+fmtMm(big[3]):'',offcuts:s.offcuts.length,cuts:s.cuts});});
  return {sheets:rows,plans:r.result.plans.map(x=>({material:x.material,sheets:x.summary.sheets,pieces:x.pieces,usable:fmtMm(x.usable.w)+' × '+fmtMm(x.usable.h),rotation:x.rotation,strategy:x.strategy,tried:x.tried,
   scrap:pct(x.summary.scrapArea,x.summary.sheets*x.usable.w*x.usable.h),unplaced:x.unplaced.map(u=>({name:r.result.cutList[u.group].name,length:mmValue(u.a),width:mmValue(u.b),count:u.count}))})),project:r.project,revision:r.revision};
 }
 hardware(p:URLSearchParams){
  const r=this.load(p),h=r.result.hardware,rows:{item:string;size:string;quantity:number}[]=[];
  if(h.legs)rows.push({item:'Legs',size:'',quantity:h.legs});for(const x of h.runners)rows.push({item:'Drawer runners (pairs)',size:fmtMm(x.length)+' mm',quantity:x.count});
  if(h.hinges)rows.push({item:'Hinges',size:'',quantity:h.hinges});if(h.handles)rows.push({item:'Handles',size:'',quantity:h.handles});
  return {hardware:rows,project:r.project,revision:r.revision};
 }
 estimate(p:URLSearchParams){
  const r=this.load(p),e=r.result.estimate,f=(v:number)=>formatMinor(v,e.currency),titles:Record<string,string>={'board-sheets':'Board sheets','hdf-sheets':'HDF sheets',hardware:'Hardware',labour:'Labour',other:'Other costs'};
  const qty=(l:typeof e.lines[number])=>l.key==='labour'?Math.floor(l.quantity/100)+'.'+String(l.quantity%100).padStart(2,'0')+' h':l.key.endsWith('sheets')?l.quantity+(l.quantity===1?' sheet':' sheets'):'';
  return {lines:e.lines.map(l=>({item:titles[l.key],quantity:qty(l),unit:l.key==='hardware'||l.key==='other'?'':f(l.unitMinor),amount:f(l.amountMinor),amountMinor:l.amountMinor})),
   ready:e.ready,cost:f(e.costMinor),markup:f(e.markupMinor)+' ('+fmtBp(e.markupBp)+' %)',net:f(e.netMinor),vat:f(e.vatMinor)+' ('+fmtBp(e.vatBp)+' %)',total:f(e.totalMinor),totalMinor:e.totalMinor,currency:e.currency,project:r.project,revision:r.revision};
 }
 /** The revision as a file: engine, exact inputs and results with their hashes, and a recalculation check. */
 exportRevision(p:URLSearchParams){
  const r=this.load(p),inputJson=String(r.row.input_json),resultJson=String(r.row.result_json),sameEngine=String(r.row.engine)===ENGINE;
  return {format:'growth-workshop-export/1',engine:String(r.row.engine),project:{number:r.project,name:r.name},revision:r.revision,source:String(r.row.source),change:r.row.change_json===null?null:JSON.parse(String(r.row.change_json)),createdAt:String(r.row.created_at),createdBy:String(r.row.created_by),
   input:r.input,inputSha256:String(r.row.input_sha256),result:r.result,resultSha256:String(r.row.result_sha256),
   validation:{inputSha256Matches:sha(inputJson)===r.row.input_sha256,resultSha256Matches:sha(resultJson)===r.row.result_sha256,recalculated:sameEngine?sha(JSON.stringify(calculate(r.input)))===r.row.result_sha256:null,currentEngine:ENGINE}};
 }
 /** The configurator's calibration chest through this engine, with a revision's rules and material or the defaults. */
 calibration(p:URLSearchParams){
  const asked=param(p,'project',false)!==null,src=asked?this.load(p).input:{material:DEF_MAT,rules:DEF_RULES};
  const R=src.rules,mod:Mod={id:'calibration',name:'Komoda',type:'drawers',x:0,y:0,w:5000,h:5000,d:3800,legH:R.legDef,ovS:R.topOvS,ovF:R.topOvF,nDr:2,nDoor:1,nSh:1,qty:2};
  const got=projectParts({material:src.material,rules:R,modules:[mod],extras:[]}).groups;
  const rows=CAL_EXPECT.map(([key,a,b,q])=>{const g=got.find(x=>x.source===NAMES[key][1]);return {part:NAMES[key][0],expected:fmtMm(a)+' × '+fmtMm(b)+' × '+q,actual:g?fmtMm(g.a)+' × '+fmtMm(g.b)+' × '+g.total:'missing',ok:!!g&&g.a===a&&g.b===b&&g.total===q};});
  return {checks:rows,passed:rows.every(x=>x.ok),rules:asked?'revision':'defaults'};
 }
}

// Workshop pack fixtures: the configurator's calibration chest, a kitchen, seeded random projects and a sheet plan validator.
// Lengths in configurator files are millimetres; the engine's plans are in integer tenths of a millimetre.

const mat={T:16,BT:3,plW:2800,plH:2070,hdfW:2800,hdfH:2070,kerf:3,minLeft:150,trim:{t:1,b:1,l:0,r:0},grain:'no',colBody:'#a7aeb0',colFront:'#e08a3c'};
const pricing={boardSheetPrice:45.99,hdfSheetPrice:12.5,hardwareCost:30,labourHours:7.5,hourlyRate:25,otherCost:0,markupPct:20,vatPct:21};

/** The configurator's calibration chest (two drawers, quantity 2) plus one board extra and two HDF extras. */
export const chestFile={format:'Baldų projektuoklė',schemaVersion:3,exportedAt:'2026-12-09T10:00:00.000Z',name:'Komoda',
 mods:[{name:'Komoda',x:0,y:0,w:500,h:500,d:380,legH:104,ovS:1,ovF:20,type:'drawers',nDr:2,nDoor:1,nSh:1,qty:2}],
 extras:[{name:'Palangė',mat:'Plokštė',a:880,b:180,q:1},{name:'Galinė',mat:'HDF',a:400,b:300,q:2}],
 mat,meta:{clientName:'Test',notes:''},pricing};

/** A kitchen wall of six modules with grain on the board, so board pieces are never rotated. */
export const kitchenFile={...chestFile,name:'Virtuvė',mods:[
 {name:'Aukšta spinta',x:0,y:0,w:600,h:2240,d:600,legH:100,ovS:0,ovF:0,type:'doors',nDoor:1,nSh:4,qty:1},
 {name:'Užpildas',x:600,y:0,w:50,h:2240,d:600,type:'panel',qty:1},
 {name:'Pakabinama 4',x:650,y:1610,w:600,h:630,d:360,legH:0,ovS:0,ovF:0,type:'doors',nDoor:1,nSh:1,qty:1},
 {name:'Pakabinama 5',x:1250,y:1610,w:350,h:630,d:360,legH:0,ovS:0,ovF:0,type:'drawers',nDr:3,qty:1},
 {name:'Pakabinama 6',x:1600,y:1610,w:600,h:630,d:360,legH:0,ovS:0,ovF:0,type:'doors',nDoor:1,nSh:1,qty:1},
 {name:'Apatinė',x:650,y:0,w:1520,h:1610,d:560,legH:100,ovS:0,ovF:0,type:'doors',nDoor:2,nSh:4,qty:1}],mat:{...mat,grain:'yes'}};

/** Deterministic pseudo-random numbers (mulberry32), so a failing seed can be replayed. */
function random(seed){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}

/** A valid configurator project drawn from the seed: 1 to `most` modules of every type, odd sizes, half millimetres,
 * several sheet formats, trims and kerfs, with or without grain. */
export function randomProject(seed,most=8){
 const r=random(seed),int=(lo,hi)=>lo+Math.floor(r()*(hi-lo+1)),pick=list=>list[int(0,list.length-1)];
 const formats=[[2800,2070],[2440,1220],[3050,1830],[2070,2800],[1830,3660]],[plW,plH]=pick(formats),[hdfW,hdfH]=pick(formats);
 const mods=[];let x=0;
 for(let i=0,n=int(1,most);i<n;i++){
  const w=int(150,1200)+(r()<0.2?0.5:0),h=int(300,2400),d=int(250,650);
  mods.push({name:'M'+(i+1),x,y:pick([0,0,1400]),w,h,d,legH:pick([0,100,150]),ovS:int(0,2),ovF:pick([0,20]),type:pick(['doors','drawers','open','panel']),nDr:int(1,4),nDoor:int(1,2),nSh:int(0,5),qty:int(1,3)});
  x+=Math.ceil(w);
 }
 const extras=[];for(let j=0,n=int(0,3);j<n;j++)extras.push({name:'Papildoma '+(j+1),mat:pick(['Plokštė','HDF']),a:int(60,1600),b:int(60,900),q:int(1,4)});
 return {format:'Baldų projektuoklė',schemaVersion:3,name:'Random '+seed,mods,extras,
  mat:{T:pick([16,18]),BT:3,plW,plH,hdfW,hdfH,kerf:pick([3,4,4.5]),minLeft:150,trim:{t:int(0,10),b:int(0,10),l:int(0,10),r:int(0,10)},grain:pick(['no','yes'])},
  pricing:{boardSheetPrice:int(20,80),hdfSheetPrice:int(5,20),hardwareCost:int(0,200),labourHours:int(0,40),hourlyRate:25,otherCost:0,markupPct:20,vatPct:21}};
}

/** Every problem with a calculated result's sheet plans; an empty list means the plans are valid. Checks that each
 * piece is placed exactly once or listed as unplaced, that placements keep the cut list size (turned only where the
 * plan allows rotation), stay inside the usable sheet, and keep at least one kerf apart from every other placement. */
export function planProblems(input,result){
 const problems=[],kerf=input.material.kerf;
 for(const plan of result.plans){
  const W=plan.usable.w,H=plan.usable.h,placed=new Map(),where=plan.material;
  if(plan.summary.sheets!==plan.sheets.length)problems.push(where+': the summary counts '+plan.summary.sheets+' sheets, the plan has '+plan.sheets.length);
  plan.sheets.forEach((sheet,si)=>{
   const list=sheet.placements;
   list.forEach((p,i)=>{
    const at=where+' sheet '+(si+1)+' placement '+i,g=result.cutList[p.group];
    if(!g||g.material!==plan.material)problems.push(at+': group '+p.group+' is not a '+plan.material+' cut list row');
    else if(!(p.rotated?p.w===g.b&&p.h===g.a:p.w===g.a&&p.h===g.b))problems.push(at+': size '+p.w+'×'+p.h+' differs from the cut list '+g.a+'×'+g.b);
    if(p.rotated&&!plan.rotation)problems.push(at+': turned although rotation is not allowed');
    if(!(p.x>=0&&p.y>=0&&p.x+p.w<=W&&p.y+p.h<=H))problems.push(at+': outside the usable sheet');
    placed.set(p.group,(placed.get(p.group)??0)+1);
    for(let j=0;j<i;j++){const q=list[j];if(!(p.x+p.w+kerf<=q.x||q.x+q.w+kerf<=p.x||p.y+p.h+kerf<=q.y||q.y+q.h+kerf<=p.y))problems.push(at+': overlaps placement '+j+' or is closer than the kerf');}
   });
  });
  const unplaced=new Map(plan.unplaced.map(u=>[u.group,u.count]));
  result.cutList.forEach((g,gi)=>{if(g.material!==plan.material)return;const n=(placed.get(gi)??0)+(unplaced.get(gi)??0);if(n!==g.total)problems.push(where+': cut list row '+gi+' needs '+g.total+' pieces, the plan has '+n);});
 }
 return problems;
}

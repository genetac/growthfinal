import {getBlueprint,listBlueprints} from '../src/blueprints.mjs';
export function fixture(id){
 const b=getBlueprint(id),out={};
 for(const [name,type] of Object.entries(b.fields)){
  if(type==='id')out[name]='sample';
  else if(type==='short-text')out[name]='Sample';
  else if(type==='currency')out[name]='EUR';
  else if(type==='date')out[name]='2026-11-10';
  else if(type==='minor'||type==='signed-minor')out[name]='10000';
  else if(type==='whole'||type==='positive'||type==='score')out[name]=1;
  else if(type==='nonempty-array')out[name]=[1,2,3];
  else if(type.startsWith('enum:'))out[name]=type.slice(5).split(',')[0];
  else throw new Error(`missing fixture type ${type}`);
 }
 return out;
}
export const candidateIds=listBlueprints().map(x=>x.id);

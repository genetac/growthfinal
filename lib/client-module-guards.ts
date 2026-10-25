/** Fail closed if the pinned API export shape changes. */
export function guardClientNodeHandlers(name:string,source:string,moduleId:string){
 const prefix="import {requireClientModule} from '@/lib/growth-modules';\n";
 if(name==='src/app/api/auth/[...nextauth]/route.ts'){
  const declaration='export { handler as GET, handler as POST };';if(!source.includes(declaration))throw Error('Review the changed social authentication adapter.');
  return prefix+source.replace(declaration,"export async function GET(...args:Parameters<typeof handler>){const disabled=requireClientModule('social-login');return disabled||handler(...args);}\nexport async function POST(...args:Parameters<typeof handler>){const disabled=requireClientModule('social-login');return disabled||handler(...args);}");
 }
 const exports=[...source.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)];let guarded=0;
 const result=source.replace(/export async function (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\(([^)]*)\)\s*\{/g,(match,method,args)=>{
  guarded++;let guard=`${match}\n const disabled=requireClientModule(${JSON.stringify(moduleId)});if(disabled)return disabled;`;
  if(name==='src/app/api/orders/route.ts'&&method==='POST'){
   const request=args.split(':')[0].trim();guard+=`\n const selectedType=String((await ${request}.clone().json().catch(()=>({}))).type||'pickup');if(!['pickup','reservation'].includes(selectedType))return Response.json({error:'Invalid order type.'},{status:400});const typeDisabled=requireClientModule(selectedType==='reservation'?'reservations':'pickup');if(typeDisabled)return typeDisabled;`;
  }
  return guard;
 });
 if(!exports.length||guarded!==exports.length)throw Error('Client module guard could not be installed for '+name+'. Review the changed runtime adapter.');return prefix+result;
}

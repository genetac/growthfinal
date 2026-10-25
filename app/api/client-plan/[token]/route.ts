import {NextResponse} from 'next/server';
import {publicClientPlan} from '@/lib/client-plan-storage';
import {clientPlanHtml} from '@/lib/client-plan-html';
export async function GET(request:Request,{params}:{params:Promise<{token:string}>}){
 const {token}=await params,plan=await publicClientPlan(token);if(!plan)return NextResponse.json({error:'Client plan unavailable or expired.'},{status:404,headers:{'Cache-Control':'no-store'}});
 const html=new URL(request.url).searchParams.get('format')==='html';
 return new Response(html?clientPlanHtml(plan.model,new URL('/client-plan/'+token,request.url).href):JSON.stringify(plan.model,null,2),{headers:{'Content-Type':html?'text/html; charset=utf-8':'application/json','Content-Disposition':`attachment; filename="growth-os-client-plan.${html?'html':'json'}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
}

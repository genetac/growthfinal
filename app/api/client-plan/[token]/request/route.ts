import {NextResponse} from 'next/server';
import {submitClientPlan} from '@/lib/client-plan-storage';
import {assertWorkspaceMutation,readBoundedText,RequestBoundaryError} from '@/lib/request-boundary';
export async function POST(request:Request,{params}:{params:Promise<{token:string}>}){try{
 assertWorkspaceMutation(request);const input=JSON.parse(await readBoundedText(request,12000));if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Use a valid service request.');
 const {token}=await params;return NextResponse.json(await submitClientPlan(token,input),{headers:{'Cache-Control':'no-store'}});
}catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Request could not be saved.'},{status:error instanceof RequestBoundaryError?error.status:400,headers:{'Cache-Control':'no-store'}});}}

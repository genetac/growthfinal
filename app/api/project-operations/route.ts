import {NextResponse} from 'next/server';
import {getProjectOperationsState,mutateProject,ProjectOperationError} from '@/lib/project-operations';
import {readBoundedText} from '@/lib/request-boundary';
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){try{return json(await getProjectOperationsState(request));}catch(error){return json({error:error instanceof Error?error.message:'Work desk unavailable.'},error instanceof ProjectOperationError?error.status:403);}}
export async function POST(request:Request){try{return json(await mutateProject(request,JSON.parse(await readBoundedText(request,28000))));}catch(error){return json({error:error instanceof Error?error.message:'Project update failed.'},error instanceof ProjectOperationError?error.status:400);}}

import {NextResponse} from 'next/server';
import {customerProjectStatus} from '@/lib/project-operations';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{return NextResponse.json(await customerProjectStatus(new URL(request.url).searchParams.get('access')||''),{headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}});}catch{return NextResponse.json({error:'This project status link is unavailable or expired.'},{status:403,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});}}

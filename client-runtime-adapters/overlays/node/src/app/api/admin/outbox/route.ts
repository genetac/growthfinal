import {NextRequest,NextResponse} from 'next/server';
import {can,cmsActor} from '@/lib/auth';
import {drainClientOutbox,resolveClientOutbox,listClientOutbox} from '@/lib/client-outbox';
import {readDeliveryCommand} from '@/lib/delivery-command';
import {expireUnpaidInventory} from '@/lib/order-transaction';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){if(!await can("orders"))return NextResponse.json({error:'Unauthorized'},{status:401});return NextResponse.json({jobs:await listClientOutbox()},{headers:{'Cache-Control':'no-store'}});}
export async function POST(request:NextRequest){if(!await can("orders"))return NextResponse.json({error:'Unauthorized'},{status:401});try{const body=await readDeliveryCommand(request);if(body.action)return NextResponse.json(await resolveClientOutbox(String(body.key||''),String(body.action),String(body.note||''),String(body.effectId||''),await cmsActor()));return NextResponse.json({effects:await drainClientOutbox(10),expired:await expireUnpaidInventory()});}catch{return NextResponse.json({error:'Delivery action failed. Refresh the saved recipient states before retrying.'},{status:400});}}

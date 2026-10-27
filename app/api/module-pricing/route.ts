import { NextResponse } from 'next/server';
import { modulePricingState, saveModuleTypePrice, confirmIntakeBusinessType } from '@/lib/module-business-pricing-store';
import { readBoundedText } from '@/lib/request-boundary';
export const dynamic = 'force-dynamic';
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
/** GET: modules × business types with effective prices, plus registered requests and their business type.
 *  POST {operation:'set-price', moduleId, businessType, amount: number|null|'reset'} · {operation:'confirm-type', requestId, businessType} */
export async function GET(request: Request) {
  try { return json(await modulePricingState(request)); } catch (error) { return json({ error: error instanceof Error ? error.message : 'Module pricing unavailable.' }, 403); }
}
export async function POST(request: Request) {
  try {
    const input = JSON.parse(await readBoundedText(request, 4000)) as Record<string, unknown>;
    if (input.operation === 'set-price') return json(await saveModuleTypePrice(request, input));
    if (input.operation === 'confirm-type') return json(await confirmIntakeBusinessType(request, input));
    throw Error('Choose a supported module pricing action.');
  } catch (error) { return json({ error: error instanceof Error ? error.message : 'Module pricing failed.' }, 400); }
}

import { NextResponse } from 'next/server';
import { welcomeAdminState, publishWelcomeOffers, researchWelcomeIntake, adoptWelcomeIntake } from '@/lib/welcome-intake';
import { readBoundedText } from '@/lib/request-boundary';
export const dynamic = 'force-dynamic';
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export async function GET(request: Request) { try {
    return json(await welcomeAdminState(request));
}
catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Welcome administration unavailable.' }, 403);
} }
export async function POST(request: Request) { try {
    const input = JSON.parse(await readBoundedText(request, 24000));
    if (input.operation === 'publish-offers')
        return json(await publishWelcomeOffers(request, input));
    if (input.operation === 'adopt-intake' && typeof input.requestId === 'string' && ['node', 'php'].includes(input.runtime))
        return json(await adoptWelcomeIntake(request, input.requestId, input.runtime));
    if (input.operation === 'research-intake' && typeof input.requestId === 'string')
        return json(await researchWelcomeIntake(request, input.requestId));
    throw Error('Choose a supported welcome administration action.');
}
catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Welcome administration failed.' }, 400);
} }

import { NextResponse } from 'next/server';
import { registerWelcomeProject } from '@/lib/welcome-intake';
import { assertWorkspaceMutation, readBoundedText } from '@/lib/request-boundary';
export async function POST(request: Request) { try {
    assertWorkspaceMutation(request);
    const input = JSON.parse(await readBoundedText(request, 16000));
    if (!input || typeof input !== 'object' || Array.isArray(input))
        throw Error('Use a valid project request.');
    return NextResponse.json(await registerWelcomeProject(input), { headers: { 'Cache-Control': 'no-store' } });
}
catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Your request could not be recorded.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
} }

import { saveWelcomeArchive, authorizeWelcomeUpload, welcomeArchiveForAdmin, maxWelcomeUploadBytes } from '@/lib/welcome-intake';
import { assertWorkspaceMutation, readBoundedBytes, RequestBoundaryError } from '@/lib/request-boundary';
export async function POST(request: Request) { try {
    assertWorkspaceMutation(request);
    const ticket = request.headers.get('x-welcome-upload-ticket') || '', name = request.headers.get('x-welcome-upload-name') || '';
    await authorizeWelcomeUpload(ticket);
    const bytes = await readBoundedBytes(request, maxWelcomeUploadBytes);
    return Response.json(await saveWelcomeArchive(ticket, decodeURIComponent(name), bytes), { headers: { 'Cache-Control': 'no-store' } });
}
catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Archive upload needs attention.' }, { status: error instanceof RequestBoundaryError ? error.status : 400, headers: { 'Cache-Control': 'no-store' } });
} }
export async function GET(request: Request) { try {
    const object = await welcomeArchiveForAdmin(request, new URL(request.url).searchParams.get('requestId') || '');
    if (!object)
        return Response.json({ error: 'Archive unavailable or expired.' }, { status: 404 });
    return new Response(object.body, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': "attachment; filename=\"source-archive\"; filename*=UTF-8''" + encodeURIComponent(object.customMetadata?.filename || 'source-archive'), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' } });
}
catch {
    return Response.json({ error: 'Administrator access is required.' }, { status: 403 });
} }

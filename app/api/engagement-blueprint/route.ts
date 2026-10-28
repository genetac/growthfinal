import { NextResponse } from 'next/server';
import { BlueprintError, approveBlueprint, createDraft, engagementState, exportBlueprint, kitVerificationKey, newVersion, saveDraft } from '@/lib/engagement-blueprints';
import { RequestBoundaryError, assertWorkspaceMutation, readBoundedText } from '@/lib/request-boundary';

export const dynamic = 'force-dynamic';
const json = (value: unknown, status = 200, headers: Record<string, string> = {}) => NextResponse.json(value, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const fail = (error: unknown) => {
  if (error instanceof BlueprintError) return json({ error: error.message, errors: error.errors }, error.status);
  if (error instanceof RequestBoundaryError) return json({ error: error.message }, error.status);
  return json({ error: error instanceof Error ? error.message : 'Customer value blueprint request failed.' }, 400);
};

/**
 * GET ?intakeId=…   → drafts and versions for a request, with the suggested type, restrictions and unit fit
 * GET ?kitKey=1     → the public key a client kit trusts (approval permission)
 * POST { action: 'create-draft' | 'save-draft' | 'approve' | 'new-version' | 'export', … }
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    if (url.searchParams.get('kitKey')) return json(await kitVerificationKey(request));
    const intakeId = url.searchParams.get('intakeId') || '';
    if (!intakeId || intakeId.length > 180) throw new BlueprintError('Choose a request.', 400);
    return json(await engagementState(request, intakeId));
  } catch (error) { return fail(error); }
}

export async function POST(request: Request) {
  try {
    assertWorkspaceMutation(request);
    const body = JSON.parse(await readBoundedText(request, 120_000)) as Record<string, unknown> & { action?: string };
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    switch (body.action) {
      case 'create-draft': return json(await createDraft(request, { intakeId: str(body.intakeId), businessType: body.businessType === undefined ? undefined : str(body.businessType), mode: body.mode === 'team' || body.mode === 'solo' ? body.mode : undefined, locale: body.locale === undefined ? undefined : str(body.locale) }));
      case 'save-draft': return json(await saveDraft(request, body as never));
      case 'approve': return json(await approveBlueprint(request, { id: str(body.id), revision: Number(body.revision) }));
      case 'new-version': return json(await newVersion(request, { id: str(body.id) }));
      case 'export': {
        const { envelope, filename } = await exportBlueprint(request, { id: str(body.id) });
        return json(envelope, 200, { 'Content-Disposition': `attachment; filename="${filename}"` });
      }
      default: throw new BlueprintError('Unknown action.', 400);
    }
  } catch (error) { return fail(error); }
}

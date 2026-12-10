import { NextResponse } from "next/server";
import { aiRouteAvailable } from "@/lib/ai-task-router";
import { readBoundedBytes } from "@/lib/request-boundary";
import {
  cleanTranscript, createVoiceCase, deleteVoiceCase, reviewVoiceCase, saveVoiceProfile, setVoiceCaseStatus,
  voiceDeskOverview, VoiceDeskError, voiceProfile,
} from "@/lib/voice-desk";
import { NO_STORE, voiceDeskContext, voiceDeskFailure, voiceSecondReading } from "@/lib/voice-desk-http";
import { readVoiceTranscript } from "@/lib/voice-desk-extract";

export const dynamic = "force-dynamic";
const MAX_BODY = 262_144;

/** GET → profiles, the latest calls with their readings and reviews, the accuracy gate and the speech-to-text route. */
export async function GET(request: Request) {
  try {
    const ctx = await voiceDeskContext(request, "read");
    return NextResponse.json(await voiceDeskOverview(ctx, await aiRouteAvailable(ctx.workspaceId, "transcription")), { headers: NO_STORE });
  } catch (error) {
    return voiceDeskFailure(error);
  }
}

/**
 * POST { action, … } for owners, admins and operators:
 * - profile: save a business profile (name, kind, opening hours, largest party, menu items or services);
 * - typed: store a call written down by staff, optionally read a second time by the AI router (useAi);
 * - review: mark fields right, wrong or missed; status: new, called back or closed; delete: erase a call.
 * Recordings go to /api/voice-desk/audio. Nothing here answers a caller, sends a message or books anything.
 */
export async function POST(request: Request) {
  try {
    const ctx = await voiceDeskContext(request, "operate");
    const bytes = await readBoundedBytes(request, MAX_BODY);
    let body: unknown;
    try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new VoiceDeskError("The request is not valid JSON."); }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new VoiceDeskError("Send one JSON object.");
    const input = body as Record<string, unknown>;
    switch (input.action) {
      case "profile":
        return NextResponse.json({ profile: await saveVoiceProfile(ctx, input.profile) }, { headers: NO_STORE });
      case "typed": {
        const profile = await voiceProfile(ctx, input.profileId);
        const transcript = cleanTranscript(input.transcript);
        const at = new Date();
        const ai = input.useAi === true ? await voiceSecondReading(ctx.workspaceId, transcript, profile, at, readVoiceTranscript(transcript, profile, at)) : undefined;
        return NextResponse.json({ case: await createVoiceCase(ctx, { profileId: profile.id, source: "typed", transcript, at, ai }) }, { headers: NO_STORE });
      }
      case "review":
        return NextResponse.json({ case: await reviewVoiceCase(ctx, input.caseId, input.reviews) }, { headers: NO_STORE });
      case "status":
        return NextResponse.json({ case: await setVoiceCaseStatus(ctx, input.caseId, input.status, input.note) }, { headers: NO_STORE });
      case "delete":
        return NextResponse.json(await deleteVoiceCase(ctx, input.caseId), { headers: NO_STORE });
      default:
        throw new VoiceDeskError("Unknown voice desk action.");
    }
  } catch (error) {
    return voiceDeskFailure(error);
  }
}

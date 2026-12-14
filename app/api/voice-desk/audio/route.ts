import { NextResponse } from "next/server";
import { AiRouteRequiredError, runAITranscription } from "@/lib/ai-task-router";
import { readBoundedBytes } from "@/lib/request-boundary";
import { checkVoiceAudio, createVoiceCase, sha256Hex, VoiceDeskError, voiceProfile } from "@/lib/voice-desk";
import { NO_STORE, voiceDeskContext, voiceDeskFailure, voiceSecondReading } from "@/lib/voice-desk-http";
import { readVoiceTranscript } from "@/lib/voice-desk-extract";

export const dynamic = "force-dynamic";
/** The worker's multipart limit; the recording itself may be up to VOICE_AUDIO_MAX. */
const MAX_BODY = 8_388_608;

/**
 * POST multipart form { audio, profileId, language?, source?, useAi? } → one call case.
 * The recording goes once to the workspace's speech-to-text route in AI Router and is not stored here: the case
 * keeps the transcript and the recording's SHA-256, size and type. Nothing is stored when transcription fails.
 */
export async function POST(request: Request) {
  try {
    const ctx = await voiceDeskContext(request, "operate");
    const type = (request.headers.get("content-type") || "").toLowerCase();
    if (!type.startsWith("multipart/form-data")) throw new VoiceDeskError("Send the recording as a multipart form.", 415);
    const bytes = await readBoundedBytes(request, MAX_BODY, 30_000);
    let form: FormData;
    try { form = await new Response(bytes.slice().buffer as ArrayBuffer, { headers: { "content-type": request.headers.get("content-type") || "" } }).formData(); }
    catch { throw new VoiceDeskError("The recording form could not be read."); }
    const file = form.get("audio");
    if (!file || typeof file === "string") throw new VoiceDeskError("Attach a recording.");
    const audio = new Uint8Array(await file.arrayBuffer());
    const { mimeType, extension } = checkVoiceAudio(audio);
    const profile = await voiceProfile(ctx, form.get("profileId"));
    const language = String(form.get("language") || "");
    if (language && !["lt", "en"].includes(language)) throw new VoiceDeskError("Choose Lithuanian, English or automatic.");
    const source = form.get("source") === "upload" ? "upload" : "recording";
    let transcription: Awaited<ReturnType<typeof runAITranscription>>;
    try {
      transcription = await runAITranscription({
        workspaceId: ctx.workspaceId, audio, mimeType, fileName: `call.${extension}`, language: language || undefined,
        prompt: [profile.name, ...profile.vocabulary].join(", "),
      });
    } catch (error) {
      if (error instanceof AiRouteRequiredError) {
        throw new VoiceDeskError("No speech-to-text route is connected. Add one in AI Router with the transcription task (OpenAI, Groq, Mistral, Gemini or a custom speech endpoint), or type the call instead. Nothing was stored.", 409, "AI_ROUTE_REQUIRED");
      }
      throw new VoiceDeskError(`The speech-to-text route failed, so nothing was stored. ${error instanceof Error ? error.message : ""}`.trim(), 502);
    }
    if (!transcription.text.trim()) throw new VoiceDeskError("No speech was recognised in that recording. Nothing was stored.", 422);
    const at = new Date();
    const transcript = transcription.text.slice(0, 6000);
    const ai = form.get("useAi") === "1" ? await voiceSecondReading(ctx.workspaceId, transcript, profile, at, readVoiceTranscript(transcript, profile, at)) : undefined;
    const created = await createVoiceCase(ctx, {
      profileId: profile.id, source, transcript, at, ai,
      audio: { sha256: await sha256Hex(audio), bytes: audio.length, type: mimeType },
      stt: { routeId: transcription.route.id, provider: transcription.route.providerId, model: transcription.route.model },
    });
    return NextResponse.json({ case: created, transcription: { provider: transcription.route.providerId, model: transcription.route.model, latencyMs: transcription.latencyMs } }, { headers: NO_STORE });
  } catch (error) {
    return voiceDeskFailure(error);
  }
}

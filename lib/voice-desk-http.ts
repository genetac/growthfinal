import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { AiRouteRequiredError, runAITaskText } from "@/lib/ai-task-router";
import { ensureWorkspaceIdentity } from "@/lib/product-data";
import { RequestBoundaryError } from "@/lib/request-boundary";
import { principalEmailFromRequest } from "@/lib/runtime";
import { VoiceDeskError, type NewVoiceCase, type VoiceDeskContext, type VoiceDeskDb } from "@/lib/voice-desk";
import {
  compareVoiceReadings, parseVoiceAiReading, voiceAiPrompt, VOICE_AI_TASK,
  type VoiceProfile, type VoiceReading,
} from "@/lib/voice-desk-extract";

export const NO_STORE = { "cache-control": "no-store" };

/** Access refusals become 401 (nobody signed in) or 403 (signed in, not allowed). */
async function gate<T>(check: () => T | Promise<T>): Promise<T> {
  try {
    return await check();
  } catch (error) {
    if (error instanceof RequestBoundaryError || error instanceof VoiceDeskError) throw error;
    const message = error instanceof Error ? error.message : "This request is not allowed.";
    throw new VoiceDeskError(message, /authentication is required/i.test(message) ? 401 : 403);
  }
}

/** The voice desk works across the whole workspace, so members limited to some businesses cannot use it. */
export async function voiceDeskContext(request: Request, permission: "read" | "operate"): Promise<VoiceDeskContext> {
  const access = await gate(() => assertRequestPermission(request, permission));
  if (access.businessIds !== null) throw new VoiceDeskError("The voice desk works across the whole workspace. Ask an owner or admin.", 403);
  const actor = permission === "read" ? access.memberEmail || access.ownerEmail : await gate(() => principalEmailFromRequest(request));
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  return { db: env.DB as unknown as VoiceDeskDb, workspaceId: workspace.id, actor };
}

export function voiceDeskFailure(error: unknown) {
  if (error instanceof VoiceDeskError) {
    return NextResponse.json({ error: error.message, ...(error.code ? { code: error.code } : {}) }, { status: error.status, headers: NO_STORE });
  }
  if (error instanceof RequestBoundaryError) return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
  console.error("Voice desk request failed:", error);
  return NextResponse.json({ error: "The voice desk could not do that. Try again." }, { status: 500, headers: NO_STORE });
}

/** The optional second reading by the workspace's AI router (task class "extraction"). It only adds a comparison:
 * the case keeps the built-in reading, and staff decide. */
export async function voiceSecondReading(workspaceId: string, transcript: string, profile: VoiceProfile, at: Date, reading: VoiceReading): Promise<NonNullable<NewVoiceCase["ai"]>> {
  const { system, prompt } = voiceAiPrompt(transcript, profile, at);
  try {
    const result = await runAITaskText({
      workspaceId, taskClass: VOICE_AI_TASK, system, prompt, jsonOutput: true, temperature: 0, maxTokens: 900, riskClass: "low", maxAttempts: 1,
      validateText: text => { parseVoiceAiReading(text, transcript); },
    });
    const ai = parseVoiceAiReading(result.text, transcript);
    return {
      state: "used", reading: ai, comparison: compareVoiceReadings(reading, ai),
      note: `Read again by your AI route (${result.route.providerId} · ${result.route.model}). Values without an exact quote from the call were dropped.`,
      route: { routeId: result.route.id, provider: result.route.providerId, model: result.route.model },
    };
  } catch (error) {
    if (error instanceof AiRouteRequiredError) return { state: "unavailable", note: "No AI route is connected for extraction, so only the built-in reading is shown. Connect one in AI Router." };
    return { state: "failed", note: "The AI route did not answer usefully, so only the built-in reading is shown." };
  }
}

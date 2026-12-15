import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { runAITaskText } from "@/lib/ai-task-router";
import type { AiRouteUse } from "@/lib/intelligence-result";
import { ensureWorkspaceIdentity } from "@/lib/product-data";
import { readBoundedBytes, RequestBoundaryError } from "@/lib/request-boundary";
import { principalEmailFromRequest } from "@/lib/runtime";
import { parseStudioAiHint, STUDIO_AI_TASK, studioAnswer } from "@/lib/studio-agent";
import { STUDIO_MESSAGE_MAX } from "@/lib/studio-intelligence";
import { studioPlanResult } from "@/lib/studio-result";

export const dynamic = "force-dynamic";
const MAX_BODY = 16_384;
const NO_STORE = { "cache-control": "no-store" };

class StudioRequestError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

/** Access refusals become 401 (nobody signed in) or 403 (signed in, not allowed). */
async function gate<T>(check: () => T | Promise<T>): Promise<T> {
  try {
    return await check();
  } catch (error) {
    if (error instanceof RequestBoundaryError) throw error;
    const message = error instanceof Error ? error.message : "This request is not allowed.";
    throw new StudioRequestError(message, /authentication is required/i.test(message) ? 401 : 403);
  }
}

function failure(error: unknown) {
  if (error instanceof StudioRequestError || error instanceof RequestBoundaryError) {
    return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
  }
  console.error("Studio request failed:", error);
  return NextResponse.json({ error: "The studio could not answer. Try again." }, { status: 500, headers: NO_STORE });
}

/**
 * POST { message, selection, industry?, useAi? } → the planner's answer, and the same answer in the shared result
 * format (result). Nothing is stored and no lead search or website check runs here. With useAi, an owner or admin may
 * let the AI router interpret a request the planner did not understand; that call is governed and recorded by the router.
 */
export async function POST(request: Request) {
  try {
    const access = await gate(() => assertRequestPermission(request, "read"));
    await gate(() => principalEmailFromRequest(request));
    const bytes = await readBoundedBytes(request, MAX_BODY);
    let body: unknown;
    try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new StudioRequestError("The request is not valid JSON."); }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new StudioRequestError("Send one JSON object.");
    const fields = body as Record<string, unknown>;
    const message = typeof fields.message === "string" ? fields.message.trim() : "";
    if (!message) throw new StudioRequestError("Write a message first.");
    if (message.length > STUDIO_MESSAGE_MAX) throw new StudioRequestError(`Keep a message under ${STUDIO_MESSAGE_MAX} characters.`);
    const selection = Array.isArray(fields.selection) ? fields.selection.filter((id): id is string => typeof id === "string").slice(0, 80) : [];
    const industry = typeof fields.industry === "string" ? fields.industry.slice(0, 40) : null;
    const useAi = fields.useAi === true;
    if (useAi) await gate(() => assertRequestPermission(request, "operate"));
    // The workspace is resolved only when the AI router is actually called.
    let workspaceId: string | null = null;
    let route: AiRouteUse | null = null;
    const answer = await studioAnswer(message, { selection, industry }, useAi, async input => {
      workspaceId = (await ensureWorkspaceIdentity(access.ownerEmail)).id;
      const reply = await runAITaskText({
        workspaceId, taskClass: STUDIO_AI_TASK, system: input.system, prompt: input.prompt,
        jsonOutput: true, temperature: 0, maxTokens: 800, riskClass: "low", maxAttempts: 1,
        validateText: text => { parseStudioAiHint(text); },
      });
      route = { task: STUDIO_AI_TASK, routeId: reply.route.id, provider: reply.route.providerId, model: reply.route.model };
      return reply.text;
    });
    // The same answer in the shared result format; the page does not use it yet, and a result that cannot be built is null.
    const result = await studioPlanResult({ message, context: { selection, industry }, outcome: answer, route, workspaceId, createdAt: new Date().toISOString() })
      .catch(() => null);
    return NextResponse.json({ ...answer, result }, { headers: NO_STORE });
  } catch (error) {
    return failure(error);
  }
}

import { AiRouteRequiredError } from "./ai-task-router";

export const AI_ROUTE_REQUIRED_CODE = "AI_ROUTE_REQUIRED";
export const AI_ROUTER_PATH = "/ai-router";

/**
 * Shared response shape for the hard-fail AI routes (dossier revise, strategy
 * augment, internal AI jobs, mobile-operator AI draft/zero-budget/SEO-GEO
 * review, campaign image).
 *
 * Returns the shared AI_ROUTE_REQUIRED payload when `error` is the typed
 * router error; null otherwise so each route keeps its own fallback. The UI
 * detects `code` and renders the existing /ai-router affordance.
 *
 * Standard Response (not next/server's NextResponse) so the helper is
 * importable and testable under plain node; route handlers accept it as-is.
 */
export function aiRouteErrorResponse(error: unknown): Response | null {
  if (!(error instanceof AiRouteRequiredError)) return null;
  return new Response(
    JSON.stringify({
      error: error.message,
      code: AI_ROUTE_REQUIRED_CODE,
      taskClass: error.taskClass,
      routerPath: AI_ROUTER_PATH,
    }),
    { status: 409, headers: { "content-type": "application/json" } },
  );
}

/** Client-side companion: true when an error payload is AI_ROUTE_REQUIRED. */
export function isAiRouteRequiredPayload(
  payload: unknown,
): payload is { error: string; code: typeof AI_ROUTE_REQUIRED_CODE; taskClass: string; routerPath: string } {
  return (
    typeof payload === "object" &&
    payload !== null &&
    (payload as { code?: unknown }).code === AI_ROUTE_REQUIRED_CODE
  );
}

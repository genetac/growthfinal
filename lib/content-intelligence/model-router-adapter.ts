import type { ArtifactModelSelection } from "./types.ts";

export const CONTENT_MODEL_ROUTER_ADAPTER_VERSION = "csi-model-router-adapter-v1" as const;

type RouterModel = { id: string; provider?: string };
type RouterResult = {
  selected: RouterModel | null;
  reason?: string;
  reasons?: string[];
  fallbackChain?: string[];
};

export type OilModelRouterLike = {
  route(request: Record<string, unknown>): RouterResult;
};

export type ArtifactModelRouteInput = {
  contextTokens?: number;
  privacyRequirement?: "standard" | "strict" | "local-only";
  generationReasoning?: number;
  validationReasoning?: number;
  generationLatency?: "fast" | "balanced" | "deep";
  validationLatency?: "fast" | "balanced" | "deep";
  costCeilingPerMToken?: number;
};

function requireSelection(result: RouterResult, role: string): RouterModel {
  if (!result?.selected?.id) {
    throw new Error(`No ${role} model available: ${result?.reason || "unknown router failure"}`);
  }
  return result.selected;
}

export function routeArtifactModels(
  router: OilModelRouterLike,
  input: ArtifactModelRouteInput = {},
): ArtifactModelSelection {
  if (!router || typeof router.route !== "function") throw new TypeError("A provider-agnostic model router is required.");

  const common = {
    privacyRequirement: input.privacyRequirement || "standard",
    contextTokens: Number.isFinite(input.contextTokens) ? input.contextTokens : 0,
    ...(Number.isFinite(input.costCeilingPerMToken) ? { costCeilingPerMToken: input.costCeilingPerMToken } : {}),
  };

  const generation = router.route({
    ...common,
    taskClass: "content",
    requiredReasoning: Number.isFinite(input.generationReasoning) ? input.generationReasoning : 3,
    latencyBudget: input.generationLatency || "balanced",
  });
  const generator = requireSelection(generation, "generation");

  const validation = router.route({
    ...common,
    taskClass: "validation",
    requiredReasoning: Number.isFinite(input.validationReasoning) ? input.validationReasoning : 3,
    latencyBudget: input.validationLatency || "balanced",
    executorModelId: generator.id,
  });
  const validator = requireSelection(validation, "validation");
  const independent = validator.id !== generator.id;

  return {
    generatorModel: generator.id,
    validatorModel: validator.id,
    validationIndependent: independent,
    generationFallbackChain: generation.fallbackChain ? [...generation.fallbackChain] : [generator.id],
    validationFallbackChain: validation.fallbackChain ? [...validation.fallbackChain] : [validator.id],
    reasons: [
      ...(generation.reasons || []).map((reason) => `generation: ${reason}`),
      ...(validation.reasons || []).map((reason) => `validation: ${reason}`),
      ...(independent ? [] : ["validation: independent model unavailable; executor and validator are the same model"]),
    ],
  };
}

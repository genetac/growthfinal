export const DEEPSEEK_PROVIDER_POLICY_VERSION = "csi13.5-deepseek-policy-v1" as const;

export const DEEPSEEK_BASE_URL = "https://api.deepseek.com" as const;
export const DEEPSEEK_DEFAULT_MODEL = "deepseek-v4-flash" as const;
export const DEEPSEEK_REASONING_MODEL = "deepseek-v4-pro" as const;
export const DEEPSEEK_LEGACY_ALIASES = ["deepseek-chat", "deepseek-reasoner"] as const;

export const DEEPSEEK_SUPPORTED_MODELS = [
  DEEPSEEK_DEFAULT_MODEL,
  DEEPSEEK_REASONING_MODEL,
  "deepseek-v4-flash-vision-exp",
] as const;

export type DeepSeekSupportedModel = typeof DEEPSEEK_SUPPORTED_MODELS[number];

export const DEEPSEEK_PROVIDER_BOUNDARY =
  "Growth OS treats DeepSeek as a drafting/reasoning provider, never as canonical evidence. Model output must pass the same protected-value, claim-grounding, quality, approval and verification boundaries as every other provider." as const;

export function isCurrentDeepSeekModel(value: unknown): value is DeepSeekSupportedModel {
  return DEEPSEEK_SUPPORTED_MODELS.includes(String(value || "").trim() as DeepSeekSupportedModel);
}

export function deepSeekModelRole(model: string): "fast" | "reasoning" | "vision" | "custom" {
  if (model === DEEPSEEK_DEFAULT_MODEL) return "fast";
  if (model === DEEPSEEK_REASONING_MODEL) return "reasoning";
  if (model === "deepseek-v4-flash-vision-exp") return "vision";
  return "custom";
}

export function deepSeekRecommendedTasks(model: string): string[] {
  const role = deepSeekModelRole(model);
  if (role === "reasoning") return ["reasoning", "verification", "copywriting", "summarization"];
  if (role === "vision") return ["extraction", "classification", "reasoning"];
  return ["extraction", "classification", "copywriting", "summarization", "translation"];
}

export function assertUsableDeepSeekModel(value: unknown): string {
  const model = String(value || "").trim();
  if (!model) throw new Error("Choose a DeepSeek model.");
  if ((DEEPSEEK_LEGACY_ALIASES as readonly string[]).includes(model)) {
    throw new Error(`DeepSeek legacy model alias ${model} is retired. Use ${DEEPSEEK_DEFAULT_MODEL} for cost-efficient work or ${DEEPSEEK_REASONING_MODEL} for harder reasoning.`);
  }
  return model;
}

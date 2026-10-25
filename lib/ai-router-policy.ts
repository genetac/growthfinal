import type { AITaskClass } from "./types";

export type AIRouteHealthSample = { status: string; latencyMs: number };
export type AIRouteHealth = {
  sampleSize: number;
  successRate: number | null;
  rejectionRate: number | null;
  averageLatencyMs: number | null;
  state: "unknown" | "healthy" | "degraded" | "unhealthy";
};

const CHEAP_TASKS = new Set<AITaskClass>(["extraction", "classification", "summarization", "translation"]);
const tier = (value: number) => Math.max(1, Math.min(5, Math.round(Number(value) || 3)));

export function calculateAIRouteHealth(rows: AIRouteHealthSample[]): AIRouteHealth {
  if (!rows.length) return { sampleSize: 0, successRate: null, rejectionRate: null, averageLatencyMs: null, state: "unknown" };
  const successes = rows.filter((row) => row.status === "success").length;
  const rejected = rows.filter((row) => row.status === "rejected").length;
  const sampleSize = rows.length;
  const successRate = successes / sampleSize;
  const rejectionRate = rejected / sampleSize;
  const averageLatencyMs = Math.round(rows.reduce((sum, row) => sum + Math.max(0, Number(row.latencyMs) || 0), 0) / sampleSize);
  const failureRate = 1 - successRate;
  return {
    sampleSize,
    successRate,
    rejectionRate,
    averageLatencyMs,
    state: sampleSize < 3 ? "unknown" : failureRate >= 0.65 ? "unhealthy" : failureRate >= 0.35 ? "degraded" : "healthy",
  };
}

export function scoreAIRouteCandidate(input: {
  taskClass: AITaskClass;
  costTier: number;
  qualityTier: number;
  health: AIRouteHealth;
}) {
  const qualityWeight = CHEAP_TASKS.has(input.taskClass) ? 8 : input.taskClass === "verification" ? 17 : 14;
  const costWeight = CHEAP_TASKS.has(input.taskClass) ? 13 : input.taskClass === "verification" ? 5 : 7;
  const healthBonus = input.health.state === "healthy" ? 15 : input.health.state === "unknown" ? 5 : input.health.state === "degraded" ? -15 : -60;
  const latencyPenalty = input.health.averageLatencyMs == null ? 0 : Math.min(18, input.health.averageLatencyMs / 5_000);
  return tier(input.qualityTier) * qualityWeight - tier(input.costTier) * costWeight + healthBonus - latencyPenalty;
}

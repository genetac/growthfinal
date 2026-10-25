export type AiProvider = 'gemini' | 'anthropic' | 'ollama' | 'openai' | 'deepseek' | 'groq' | 'openrouter' | 'mistral' | 'ollama-cloud' | 'custom';
export type AiRoute = 'client-review' | 'sales-brief' | 'pitch-deck' | 'generate-article' | 'generate-faq' | 'generate-landing-page' | 'generate-meta' | 'generate-schema' | 'generate-alt-text' | 'strategy-augment';
export type AiRole = 'researcher' | 'strategist' | 'executor' | 'verifier';
export type AiTaskClass = 'extraction' | 'classification' | 'research' | 'strategy-augmentation' | 'copywriting' | 'verification-review' | 'execution';
export interface ProviderConnection { provider: AiProvider; endpoint: string; model: string; credentialFingerprint: string; verifiedRoutes: string[]; }
export interface BudgetPolicy { dailyRequests: number; dailyTokens: number; dailyEstimatedCost: number; currency: 'EUR' | 'USD'; }
export interface AiJob { id: string; leadId: string; route: AiRoute; provider: AiProvider; model: string; status: 'queued' | 'running' | 'completed' | 'failed' | 'paused'; attempts: number; maxRetries: number; createdAt: string; updatedAt: string; evidenceBundleId: string; }
export interface AiRolePolicy {
  role: AiRole;
  allowedTaskClasses: AiTaskClass[];
  mayReadEvidence: boolean;
  mayCreateDrafts: boolean;
  mayMutateCanonicalEvidence: boolean;
  mayMutateGrowthAction: boolean;
  mayExecuteConnectors: boolean;
  mayVerify: boolean;
}
export declare function routeKey(route: AiRoute, connection: ProviderConnection): string;
export declare function canRun(policy: BudgetPolicy, usage: { requests: number; tokens: number; estimatedCost: number }): { ok: boolean; reason: string };
export declare function sanitizeAiJob<T extends Record<string, unknown>>(job: T): T;
export declare function rolePolicy(role: AiRole): AiRolePolicy;
export declare function canRolePerform(role: AiRole, taskClass: AiTaskClass): { ok: boolean; reason: string };

const SECRET_KEYS = /^(api[-_]?key|token|authorization|secret|password|credential)$/i;
const ROLE_POLICIES = Object.freeze({
  researcher: Object.freeze({
    role: 'researcher',
    allowedTaskClasses: Object.freeze(['extraction', 'classification', 'research']),
    mayReadEvidence: true,
    mayCreateDrafts: false,
    mayMutateCanonicalEvidence: false,
    mayMutateGrowthAction: false,
    mayExecuteConnectors: false,
    mayVerify: false,
  }),
  strategist: Object.freeze({
    role: 'strategist',
    allowedTaskClasses: Object.freeze(['classification', 'strategy-augmentation', 'copywriting']),
    mayReadEvidence: true,
    mayCreateDrafts: true,
    mayMutateCanonicalEvidence: false,
    mayMutateGrowthAction: false,
    mayExecuteConnectors: false,
    mayVerify: false,
  }),
  executor: Object.freeze({
    role: 'executor',
    allowedTaskClasses: Object.freeze(['execution']),
    mayReadEvidence: true,
    mayCreateDrafts: false,
    mayMutateCanonicalEvidence: false,
    mayMutateGrowthAction: false,
    mayExecuteConnectors: false,
    mayVerify: false,
  }),
  verifier: Object.freeze({
    role: 'verifier',
    allowedTaskClasses: Object.freeze(['verification-review']),
    mayReadEvidence: true,
    mayCreateDrafts: false,
    mayMutateCanonicalEvidence: false,
    mayMutateGrowthAction: false,
    mayExecuteConnectors: false,
    mayVerify: true,
  }),
});
export function routeKey(route, connection) { return `${route}:${connection.provider}:${connection.credentialFingerprint}`; }
export function canRun(policy, usage) {
  if (usage.requests >= policy.dailyRequests) return { ok: false, reason: 'daily-request-limit' };
  if (usage.tokens >= policy.dailyTokens) return { ok: false, reason: 'daily-token-limit' };
  if (usage.estimatedCost >= policy.dailyEstimatedCost) return { ok: false, reason: 'daily-cost-limit' };
  return { ok: true, reason: 'within-budget' };
}
export function sanitizeAiJob(job) {
  const walk = value => {
    if (Array.isArray(value)) return value.map(walk);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).filter(([key]) => !SECRET_KEYS.test(key)).map(([key, child]) => [key, walk(child)]));
  };
  return walk(structuredClone(job));
}
export function rolePolicy(role) {
  const policy = ROLE_POLICIES[role];
  if (!policy) throw new Error(`Unsupported AI role: ${role}`);
  return structuredClone(policy);
}
export function canRolePerform(role, taskClass) {
  const policy = ROLE_POLICIES[role];
  if (!policy) return { ok: false, reason: 'unsupported-role' };
  if (!policy.allowedTaskClasses.includes(taskClass)) return { ok: false, reason: 'task-not-allowed-for-role' };
  if (taskClass === 'execution' && !policy.mayExecuteConnectors) return { ok: false, reason: 'execution-disabled-until-policy-engine' };
  return { ok: true, reason: 'role-task-allowed' };
}

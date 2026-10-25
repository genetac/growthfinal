/* RC36 — Provider-Agnostic Model Router (policy only).
   Routes task classes to model candidates by privacy, reasoning tier, context
   fit, latency and cost — deterministically, with explicit reasons. No network,
   no provider calls: the registry is configuration, and selection is a pure
   function so the same request always routes the same way.
   Separation-of-duties rule: a validation request never routes to the same
   model that executed the work when an alternative exists. */
(() => {
  'use strict';

  const TASK_CLASSES = Object.freeze({
    research: { defaultReasoning: 2, defaultLatency: 'fast', description: 'Cheap/fast lookups, SERP reading, scan summarization.' },
    structured_extraction: { defaultReasoning: 2, defaultLatency: 'fast', description: 'Deterministic extraction into typed structures.' },
    competitive_strategy: { defaultReasoning: 5, defaultLatency: 'deep', description: 'Strongest reasoning: market strategy, prioritization.' },
    content: { defaultReasoning: 3, defaultLatency: 'balanced', description: 'Writing: titles, landing copy, GBP posts, outreach.' },
    coding: { defaultReasoning: 4, defaultLatency: 'balanced', description: 'Implementation of growth actions on client sites.' },
    validation: { defaultReasoning: 3, defaultLatency: 'balanced', description: 'Independent verification of another model output.' }
  });

  const LATENCY_RANK = Object.freeze({ fast: 0, balanced: 1, deep: 2 });

  /* Illustrative catalog. Replace with the operator real provider registry —
     every field consumed by route() is declared here, nothing is hidden. */
  const MODEL_CATALOG = Object.freeze([
    { id: 'deepseek-v4-flash', provider: 'deepseek', contextTokens: 1000000, costIn: 0.14, costOut: 0.28, latency: 'fast', reasoning: 3, privacy: 'standard', strengths: ['research', 'structured_extraction', 'content'] },
    { id: 'deepseek-v4-pro', provider: 'deepseek', contextTokens: 1000000, costIn: 0.435, costOut: 0.87, latency: 'deep', reasoning: 5, privacy: 'standard', strengths: ['competitive_strategy', 'coding', 'content', 'validation'] },
    { id: 'gpt-4o-mini', provider: 'openai', contextTokens: 128000, costIn: 0.15, costOut: 0.60, latency: 'fast', reasoning: 2, privacy: 'standard', strengths: ['research', 'structured_extraction'] },
    { id: 'gpt-4o', provider: 'openai', contextTokens: 128000, costIn: 2.50, costOut: 10.00, latency: 'balanced', reasoning: 4, privacy: 'standard', strengths: ['content', 'coding', 'validation'] },
    { id: 'claude-sonnet', provider: 'anthropic', contextTokens: 200000, costIn: 3.00, costOut: 15.00, latency: 'balanced', reasoning: 4, privacy: 'high', strengths: ['content', 'coding', 'validation'] },
    { id: 'claude-haiku', provider: 'anthropic', contextTokens: 200000, costIn: 0.80, costOut: 4.00, latency: 'fast', reasoning: 3, privacy: 'high', strengths: ['research', 'validation'] },
    { id: 'gemini-flash', provider: 'google', contextTokens: 1000000, costIn: 0.10, costOut: 0.40, latency: 'fast', reasoning: 3, privacy: 'standard', strengths: ['research', 'structured_extraction', 'content'] },
    { id: 'gemini-pro', provider: 'google', contextTokens: 1000000, costIn: 1.25, costOut: 5.00, latency: 'deep', reasoning: 5, privacy: 'standard', strengths: ['competitive_strategy', 'coding'] },
    { id: 'llama3-70b-groq', provider: 'groq', contextTokens: 32000, costIn: 0.05, costOut: 0.08, latency: 'fast', reasoning: 2, privacy: 'standard', strengths: ['research'] },
    { id: 'mistral-large', provider: 'mistral', contextTokens: 128000, costIn: 2.00, costOut: 6.00, latency: 'balanced', reasoning: 3, privacy: 'standard', strengths: ['content'] },
    { id: 'local-mistral-7b', provider: 'local', contextTokens: 32000, costIn: 0, costOut: 0, latency: 'balanced', reasoning: 2, privacy: 'local', strengths: ['research', 'structured_extraction'] },
    { id: 'local-qwen-32b', provider: 'local', contextTokens: 32000, costIn: 0, costOut: 0, latency: 'deep', reasoning: 4, privacy: 'local', strengths: ['coding', 'validation', 'content'] }
  ]);

  /* route(request) -> { selected, reasons, alternatives, fallbackChain } | { selected: null, reason } */
  function route(request) {
    const req = request || {};
    const taskClass = req.taskClass;
    if (!TASK_CLASSES[taskClass]) {
      throw new Error(`route: unknown taskClass ${taskClass} (use ${Object.keys(TASK_CLASSES).join('|')})`);
    }
    const defaults = TASK_CLASSES[taskClass];
    const requiredReasoning = Number.isFinite(req.requiredReasoning) ? req.requiredReasoning : defaults.defaultReasoning;
    const latencyBudget = req.latencyBudget || defaults.defaultLatency;
    const privacyRequirement = req.privacyRequirement || 'standard';
    const contextTokens = Number.isFinite(req.contextTokens) ? req.contextTokens : 0;
    const reasons = [];

    /* 1. Strength filter — then privacy, which is NEVER relaxed silently. */
    let candidates = MODEL_CATALOG.filter(m => m.strengths.includes(taskClass));
    if (!candidates.length) { candidates = MODEL_CATALOG.slice(); reasons.push(`No model tagged for ${taskClass}; considering the full catalog.`); }
    else reasons.push(`${candidates.length} model(s) declare strength in ${taskClass}.`);

    const privacyFiltered = candidates.filter(m =>
      privacyRequirement === 'local-only' ? m.privacy === 'local'
        : privacyRequirement === 'strict' ? (m.privacy === 'local' || m.privacy === 'high')
          : true);
    if (privacyFiltered.length < candidates.length) {
      reasons.push(`Privacy requirement '${privacyRequirement}' removed ${candidates.length - privacyFiltered.length} candidate(s) — privacy is never relaxed to find a cheaper model.`);
    }
    if (!privacyFiltered.length) return { selected: null, reason: 'NO_MODEL_MEETS_PRIVACY', taskClass, privacyRequirement };
    candidates = privacyFiltered;

    /* 2. Separation of duties: validation never reuses the executor model if an alternative exists. */
    if (taskClass === 'validation' && req.executorModelId) {
      const withoutExecutor = candidates.filter(m => m.id !== req.executorModelId);
      if (withoutExecutor.length) {
        candidates = withoutExecutor;
        reasons.push(`Validation excludes executor model ${req.executorModelId} — the verifier must be independent when an alternative exists.`);
      } else {
        reasons.push(`WARNING: only ${req.executorModelId} is available; validation independence could not be preserved.`);
      }
    }

    /* 3. Hard capability filters: reasoning tier, context fit, latency, cost ceiling. */
    const capable = candidates.filter(m => m.reasoning >= requiredReasoning && m.contextTokens >= contextTokens);
    if (!capable.length) return { selected: null, reason: 'NO_MODEL_MEETS_CAPABILITY', taskClass, requiredReasoning, contextTokens };
    if (capable.length < candidates.length) reasons.push(`${candidates.length - capable.length} candidate(s) lack reasoning tier ${requiredReasoning} or ${contextTokens}-token context.`);
    candidates = capable;

    const latencyOk = candidates.filter(m => LATENCY_RANK[m.latency] <= LATENCY_RANK[latencyBudget]);
    if (latencyOk.length) { if (latencyOk.length < candidates.length) reasons.push(`Latency budget '${latencyBudget}' removed ${candidates.length - latencyOk.length} slower candidate(s).`); candidates = latencyOk; }

    if (Number.isFinite(req.costCeilingPerMToken)) {
      const cheap = candidates.filter(m => (m.costIn + m.costOut) / 2 <= req.costCeilingPerMToken);
      if (cheap.length) { if (cheap.length < candidates.length) reasons.push(`Cost ceiling removed ${candidates.length - cheap.length} candidate(s).`); candidates = cheap; }
      else reasons.push('Cost ceiling removed all candidates; ceiling ignored rather than privacy or capability.');
    }

    /* 4. Deterministic ordering: cost ascending, then latency, then catalog order. */
    const rank = m => [(m.costIn + m.costOut) / 2, LATENCY_RANK[m.latency], MODEL_CATALOG.indexOf(m)];
    candidates.sort((a, b) => {
      const ra = rank(a), rb = rank(b);
      return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2];
    });

    const selected = candidates[0];
    reasons.push(`Selected ${selected.id} (${selected.provider}) — deterministic order: cost, then latency, then catalog position.`);
    return {
      selected: { ...selected },
      reasons,
      alternatives: candidates.slice(1, 4).map(m => ({ ...m })),
      fallbackChain: candidates.map(m => m.id),
      taskClass, requiredReasoning, latencyBudget, privacyRequirement, contextTokens
    };
  }

  function explainRoute(result) {
    if (!result || !result.selected) return 'No model selected: ' + (result?.reason || 'unknown');
    return `Routed ${result.taskClass} to ${result.selected.id} (${result.selected.provider}). ` + result.reasons.join(' ');
  }

  globalThis.ScoutOilModelRouterV3600 = Object.freeze({
    version: 'rc36-oil-model-router-v1',
    TASK_CLASSES, MODEL_CATALOG, LATENCY_RANK, route, explainRoute
  });
})();

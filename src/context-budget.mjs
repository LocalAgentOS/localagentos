/** Model-independent fallback. This is an estimate, never presented as exact. */
export function estimateInputTokens({ messages, tools, safetyTokens = 512 }) {
  const serialized = JSON.stringify({ messages, tools });
  const bytes = Buffer.byteLength(serialized, 'utf8');
  const framingTokens = Math.max(64, messages.length * 8);
  return Object.freeze({
    method: 'utf8_bytes_divided_by_two_estimate',
    exact: false,
    serializedBytes: bytes,
    framingTokens,
    safetyTokens,
    inputTokens: Math.ceil(bytes / 2) + framingTokens,
  });
}

export function createEstimatedTokenCounter(provider = {}) {
  return Object.freeze({
    count: async ({ messages, tools, safetyTokens = 512 }) => estimateInputTokens({ messages, tools, safetyTokens }),
    getContextWindow: async (fallback) => fallback,
  });
}

export class ContextBudgetError extends Error {
  constructor({ estimate, outputTokens, contextTokens, safetyTokens }) {
    const label = estimate.exact ? 'measured' : 'estimated';
    super(`The current request cannot fit the working context (${label} input ${estimate.inputTokens} + ${outputTokens} output + ${safetyTokens} safety tokens; window ${contextTokens}). Complete saved conversation history was preserved.`);
    this.name = 'ContextBudgetError';
    this.code = 'context_budget_exceeded';
    this.estimate = estimate;
    this.outputTokens = outputTokens;
    this.contextTokens = contextTokens;
    this.safetyTokens = safetyTokens;
  }
}

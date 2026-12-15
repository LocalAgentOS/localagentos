import { estimateInputTokens } from '../context-budget.mjs';

const TOKENIZE_TIMEOUT_MS = 5000;
const AUXILIARY_RESPONSE_LIMITS = Object.freeze({ '/props': 256 * 1024, '/apply-template': 2 * 1024 * 1024, '/tokenize': 8 * 1024 * 1024 });
const MAX_RENDERED_PROMPT_BYTES = 1_500_000;
const MAX_TOKEN_COUNT = 2_000_000;

function serverRoot(baseUrl) {
  const endpoint = new URL(baseUrl);
  endpoint.pathname = endpoint.pathname.replace(/\/v1\/?$/u, '').replace(/\/$/u, '');
  endpoint.search = ''; endpoint.hash = '';
  return endpoint.origin + endpoint.pathname.replace(/\/+$/u, '');
}

async function readJson(response, limit) {
  if (!response.ok) { await response.body?.cancel().catch(() => {}); throw new Error('token_accounting_unavailable'); }
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > limit) { await response.body?.cancel().catch(() => {}); throw new Error('token_accounting_response_too_large'); }
  if (!response.body) throw new Error('token_accounting_response_invalid');
  const reader = response.body.getReader(); const chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new Error('token_accounting_response_too_large'); }
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('token_accounting_response_invalid');
    throw error;
  }
}

/** Provider-owned accounting: llama.cpp exact routes, estimated fallback elsewhere. */
export function createProviderTokenCounter(provider, modelProfile, { fetchImpl = fetch, apiKey } = {}) {
  let contextWindowPromise;
  const root = serverRoot(provider.baseUrl);
  const exactEnabled = provider.type === 'llama.cpp';
  const headers = { 'content-type': 'application/json' };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;
  const getContextWindow = async (fallback) => {
    if (!exactEnabled) return fallback;
    contextWindowPromise ??= (async () => {
      try {
        const response = await fetchImpl(`${root}/props`, { headers, signal: AbortSignal.timeout(TOKENIZE_TIMEOUT_MS), redirect: 'error' });
        const props = await readJson(response, AUXILIARY_RESPONSE_LIMITS['/props']);
        const value = props?.default_generation_settings?.n_ctx;
        return Number.isInteger(value) && value >= 1024 ? value : undefined;
      } catch { return undefined; }
    })();
    return (await contextWindowPromise) ?? fallback;
  };
  const count = async ({ messages, tools, safetyTokens = 512 }) => {
    if (exactEnabled) {
      try {
        const templatePayload = { messages, tools, ...(tools?.length ? { tool_choice: 'auto' } : {}) };
        if (typeof modelProfile?.thinking === 'boolean') templatePayload.chat_template_kwargs = { enable_thinking: modelProfile.thinking };
        const templateResponse = await fetchImpl(`${root}/apply-template`, {
          method: 'POST', headers, signal: AbortSignal.timeout(TOKENIZE_TIMEOUT_MS), redirect: 'error',
          body: JSON.stringify(templatePayload),
        });
        const rendered = await readJson(templateResponse, AUXILIARY_RESPONSE_LIMITS['/apply-template']);
        if (typeof rendered.prompt !== 'string' || Buffer.byteLength(rendered.prompt, 'utf8') > MAX_RENDERED_PROMPT_BYTES) throw new Error('template_response_invalid');
        const tokenizeResponse = await fetchImpl(`${root}/tokenize`, {
          method: 'POST', headers, signal: AbortSignal.timeout(TOKENIZE_TIMEOUT_MS), redirect: 'error',
          body: JSON.stringify({ content: rendered.prompt, add_special: false, parse_special: true }),
        });
        const tokenized = await readJson(tokenizeResponse, AUXILIARY_RESPONSE_LIMITS['/tokenize']);
        if (!Array.isArray(tokenized.tokens) || tokenized.tokens.length > MAX_TOKEN_COUNT || tokenized.tokens.some((token) => !Number.isSafeInteger(token) || token < 0 || token > 0x10ffff)) throw new Error('tokenize_response_invalid');
        return Object.freeze({ method: 'llama.cpp_apply_template_tokenize', exact: true, inputTokens: tokenized.tokens.length, serializedBytes: Buffer.byteLength(JSON.stringify({ messages, tools }), 'utf8'), safetyTokens });
      } catch { /* Fall back to an explicitly approximate count. */ }
    }
    return estimateInputTokens({ messages, tools, safetyTokens });
  };
  return Object.freeze({ count, getContextWindow });
}

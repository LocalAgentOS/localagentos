import { MAX_RESPONSE_BYTES, validateCompletion } from './response-validation.mjs';

export const LOCAL_PROVIDER_CANDIDATES = Object.freeze([
  Object.freeze({ type: 'llama.cpp', label: 'llama.cpp', baseUrl: 'http://127.0.0.1:8080/v1' }),
  Object.freeze({ type: 'ollama', label: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1' }),
  Object.freeze({ type: 'lm-studio', label: 'LM Studio', baseUrl: 'http://127.0.0.1:1234/v1' }),
]);

export async function checkProviderConnection({ baseUrl, apiKey, type, model, fetchImpl = fetch, timeoutMs = 1200 }) {
  const headers = {};
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;
  try {
    const response = await fetchImpl(`${baseUrl.replace(/\/+$/u, '')}/models`, { headers, signal: AbortSignal.timeout(timeoutMs), redirect: 'error' });
    if (!response.ok) return Object.freeze({ status: 'unavailable', httpStatus: response.status, modelIds: [] });
    const length = Number(response.headers.get('content-length') ?? 0);
    if (length > 1_000_000 || !response.body) return Object.freeze({ status: 'unavailable', reason: 'response_too_large', modelIds: [] });
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1_000_000) { await reader.cancel(); return Object.freeze({ status: 'unavailable', reason: 'response_too_large', modelIds: [] }); }
      chunks.push(value);
    }
    const payload = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)))));
    const modelIds = Array.isArray(payload?.data)
      ? payload.data.slice(0, 100).map((item) => item?.id).filter((id) => typeof id === 'string' && id.length <= 256)
      : [];
    let detectedProvider;
    let reportedModelIdentity;
    if (type === 'llama.cpp') {
      try {
        const root = baseUrl.replace(/\/v1\/?$/u, '').replace(/\/+$/u, '');
        const propsResponse = await fetchImpl(`${root}/props`, { headers, signal: AbortSignal.timeout(timeoutMs), redirect: 'error' });
        if (propsResponse.ok) {
          const props = await boundedJson(propsResponse, 256 * 1024);
          if (typeof props?.model_alias === 'string' && typeof props?.model_path === 'string') {
            detectedProvider = 'llama.cpp';
            const pathLeaf = props.model_path.replaceAll('\\', '/').split('/').at(-1);
            if (pathLeaf && pathLeaf.length <= 200) reportedModelIdentity = pathLeaf;
          }
        }
      } catch { /* Generic endpoint reachability remains useful without provider fingerprinting. */ }
    }
    return Object.freeze({ status: 'reachable', httpStatus: response.status, modelIds, configuredModelListed: typeof model === 'string' && modelIds.includes(model), detectedProvider, reportedModelIdentity, inferenceReadiness: 'not_tested' });
  } catch {
    return Object.freeze({ status: 'unavailable', modelIds: [] });
  }
}

async function boundedJson(response, limit) {
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > limit || !response.body) throw new Error('response_too_large');
  const reader = response.body.getReader(); const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength; if (size > limit) { await reader.cancel(); throw new Error('response_too_large'); }
    chunks.push(Buffer.from(value));
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function discoverLocalProviders({ fetchImpl = fetch, timeoutMs = 700 } = {}) {
  const checks = await Promise.all(LOCAL_PROVIDER_CANDIDATES.map(async (candidate) => {
    const connection = await checkProviderConnection({ ...candidate, fetchImpl, timeoutMs });
    return connection.status === 'reachable' ? Object.freeze({ ...candidate, connection, compatibility: 'OpenAI-compatible /v1/models endpoint answered; chat, tool calls, and model readiness are not verified by discovery.' }) : undefined;
  }));
  return Object.freeze(checks.filter(Boolean));
}

export const providerCapabilities = Object.freeze({
  'llama.cpp': Object.freeze({ nativeToolCallRequest: true, thinkingControl: true, extendedSampling: true, exactTokenAccounting: true }),
  ollama: Object.freeze({ nativeToolCallRequest: true, thinkingControl: true, extendedSampling: false, exactTokenAccounting: false }),
  'lm-studio': Object.freeze({ nativeToolCallRequest: true, thinkingControl: false, extendedSampling: false, exactTokenAccounting: false }),
  'openai-compatible': Object.freeze({ nativeToolCallRequest: true, thinkingControl: false, extendedSampling: false, exactTokenAccounting: false }),
});

export function translateChatCompletionRequest({ type = 'openai-compatible', model, messages, tools = [], profile = {}, maxTokens }) {
  const capabilities = providerCapabilities[type];
  if (!capabilities) throw new TypeError('provider_unsupported');
  const outputTokens = profile.maxOutputTokens ?? maxTokens;
  if (!Number.isInteger(outputTokens)) throw new TypeError('model_profile_output_limit_required');
  const sampling = profile.sampling ?? {};
  const body = { model, messages, max_tokens: outputTokens };
  if (typeof sampling.temperature === 'number') body.temperature = sampling.temperature;
  if (typeof sampling.topP === 'number') body.top_p = sampling.topP;
  const toolCalling = profile.toolCalling ?? true;
  if (toolCalling && capabilities.nativeToolCallRequest && tools.length) {
    body.tools = tools;
    if (type !== 'ollama') body.tool_choice = 'auto';
  }
  if (capabilities.extendedSampling) {
    if (typeof sampling.presencePenalty === 'number') body.presence_penalty = sampling.presencePenalty;
    if (typeof sampling.frequencyPenalty === 'number') body.frequency_penalty = sampling.frequencyPenalty;
    if (typeof sampling.repeatPenalty === 'number') body.repeat_penalty = sampling.repeatPenalty;
    if (Number.isInteger(sampling.topK)) body.top_k = sampling.topK;
    if (typeof sampling.minP === 'number') body.min_p = sampling.minP;
    if (Number.isInteger(sampling.seed)) body.seed = sampling.seed;
  }
  if (typeof profile.thinking === 'boolean' && capabilities.thinkingControl) {
    if (type === 'llama.cpp') body.chat_template_kwargs = { enable_thinking: profile.thinking };
    if (type === 'ollama') body.think = profile.thinking;
  }
  return body;
}

export async function complete({ type = 'openai-compatible', baseUrl, model, messages, tools = [], profile, maxTokens, apiKey, fetchImpl = fetch }) {
  const url = `${baseUrl.replace(/\/+$/u, '')}/chat/completions`;
  const headers = { 'content-type': 'application/json' };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;
  const body = translateChatCompletionRequest({ type, model, messages, tools, profile, maxTokens });
  const response = await fetchImpl(url, {
    method: 'POST', headers, signal: AbortSignal.timeout(180000),
    body: JSON.stringify(body), redirect: 'error',
  });
  if (!response.ok) {
    let detail = '';
    try { detail = await readBoundedText(response, 8192); } catch { /* status-only provider error */ }
    if (/context(?:_window| window| length| size| limit)|maximum context|prompt.{0,20}too long|input.{0,20}too long/iu.test(detail)) {
      throw Object.assign(new Error('The local provider rejected the prompt as exceeding its context window.'), { code: 'provider_context_overflow' });
    }
    throw new Error(`provider_http_${response.status}`);
  }
  const payload = await readBoundedJson(response, MAX_RESPONSE_BYTES);
  const choice = payload?.choices?.[0];
  return validateCompletion({ message: choice?.message, finishReason: choice?.finish_reason, usage: bodyUsage(payload?.usage) });
}

async function readBoundedText(response, limit) {
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > limit || !response.body) throw new Error('provider_response_too_large');
  const reader = response.body.getReader(); const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new Error('provider_response_too_large'); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readBoundedJson(response, limit) {
  const text = await readBoundedText(response, limit);
  try { return JSON.parse(text); } catch { throw new Error('provider_response_invalid'); }
}

function bodyUsage(value) {
  if (!value || typeof value !== 'object') return undefined;
  const prompt = Number.isInteger(value.prompt_tokens) ? value.prompt_tokens : undefined;
  const completion = Number.isInteger(value.completion_tokens) ? value.completion_tokens : undefined;
  return prompt === undefined && completion === undefined ? undefined : { prompt_tokens: prompt, completion_tokens: completion };
}

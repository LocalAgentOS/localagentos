export const MAX_RESPONSE_BYTES = 1_000_000;
export const MAX_TOOL_CALLS_PER_RESPONSE = 8;
export const MAX_TOOL_ARGUMENT_BYTES = 4000;
export const MAX_MESSAGE_BYTES = 32_000;

export function validateCompletion(completion) {
  const message = completion?.message;
  if (!message || message.role !== undefined && message.role !== 'assistant' || !(typeof message.content === 'string' || message.content === null)) throw new Error('provider_response_invalid');
  if (typeof message.content === 'string' && Buffer.byteLength(message.content, 'utf8') > MAX_MESSAGE_BYTES) throw new Error('provider_response_invalid');
  if (!['stop', 'tool_calls', 'length'].includes(completion.finishReason) || message.function_call !== undefined) throw new Error('provider_response_invalid');
  const calls = message.tool_calls ?? [];
  if (!Array.isArray(calls) || calls.length > MAX_TOOL_CALLS_PER_RESPONSE) throw new Error('provider_response_invalid');
  const ids = new Set();
  for (const call of calls) {
    if (!call || call.type !== 'function' || typeof call.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/u.test(call.id) || ids.has(call.id)) throw new Error('provider_response_invalid');
    ids.add(call.id);
    if (!call.function || typeof call.function.name !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/u.test(call.function.name) || typeof call.function.arguments !== 'string' || Buffer.byteLength(call.function.arguments, 'utf8') > MAX_TOOL_ARGUMENT_BYTES) throw new Error('provider_response_invalid');
  }
  if (calls.length && completion.finishReason !== 'tool_calls' || !calls.length && completion.finishReason === 'tool_calls') throw new Error('provider_response_invalid');
  const usage = completion.usage && typeof completion.usage === 'object'
    ? Object.fromEntries(['prompt_tokens', 'completion_tokens'].filter((key) => Number.isSafeInteger(completion.usage[key]) && completion.usage[key] >= 0).map((key) => [key, completion.usage[key]]))
    : undefined;
  return Object.freeze({
    message: Object.freeze({ role: 'assistant', content: message.content ?? '', ...(calls.length ? { tool_calls: calls.map((call) => Object.freeze({ id: call.id, type: 'function', function: Object.freeze({ name: call.function.name, arguments: call.function.arguments }) })) } : {}) }),
    finishReason: completion.finishReason,
    ...(usage && Object.keys(usage).length ? { usage: Object.freeze(usage) } : {}),
  });
}

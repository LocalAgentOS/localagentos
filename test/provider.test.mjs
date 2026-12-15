import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { complete, translateChatCompletionRequest } from '../src/provider/openai-compatible.mjs';
import { modelProfilePreset } from '../src/model-profiles.mjs';

test('Qwen qualification profile maps its settings only to the llama.cpp provider request', async () => {
  let received;
  const server = createServer(async (request, response) => {
    const chunks = []; for await (const chunk of request) chunks.push(chunk);
    received = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'Synthetic response.' } }] }));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  try {
    const address = server.address();
    const result = await complete({ type: 'llama.cpp', baseUrl: `http://127.0.0.1:${address.port}/v1`, model: 'synthetic-local-model', messages: [{ role: 'user', content: 'Hello.' }], tools: [], profile: modelProfilePreset('qwen3.5'), apiKey: ['test', 'placeholder'].join('-') });
    assert.equal(result.message.content, 'Synthetic response.');
    assert.equal(received.max_tokens, 1536); assert.equal(received.temperature, 0.7); assert.equal(received.top_p, 0.8);
    assert.equal(received.presence_penalty, 1.5); assert.equal(received.repeat_penalty, 1.0);
    assert.deepEqual(received.chat_template_kwargs, { enable_thinking: false });
    assert.equal(received.messages[0].role, 'user');
  } finally { server.close(); await once(server, 'close'); }
});

test('generic profiles use common fields across providers without Qwen-specific request parameters', () => {
  const profile = modelProfilePreset('generic');
  for (const type of ['llama.cpp', 'ollama', 'lm-studio', 'openai-compatible']) {
    const request = translateChatCompletionRequest({ type, model: 'synthetic-alias', messages: [], tools: [], profile });
    assert.equal(request.max_tokens, 1536);
    assert.equal(request.temperature, 0.7);
    assert.equal(request.top_p, 0.8);
    assert.equal('think' in request, false);
    assert.equal('chat_template_kwargs' in request, false);
    assert.equal('presence_penalty' in request, false);
    assert.equal('repeat_penalty' in request, false);
  }
});

test('provider capabilities translate tools and sampling without leaking unsupported fields', () => {
  const qwen = modelProfilePreset('qwen3.5');
  const llamaRequest = translateChatCompletionRequest({ type: 'llama.cpp', model: 'synthetic', messages: [], tools: [{ type: 'function' }], profile: qwen });
  assert.deepEqual(llamaRequest.chat_template_kwargs, { enable_thinking: false });
  assert.equal(llamaRequest.presence_penalty, 1.5);
  assert.equal(llamaRequest.repeat_penalty, 1.0);
  assert.equal(llamaRequest.tools.length, 1);
  const ollamaRequest = translateChatCompletionRequest({ type: 'ollama', model: 'synthetic', messages: [], tools: [{ type: 'function' }], profile: qwen });
  assert.equal(ollamaRequest.think, false);
  assert.equal('presence_penalty' in ollamaRequest, false);
  assert.equal('repeat_penalty' in ollamaRequest, false);
  assert.equal('tool_choice' in ollamaRequest, false);
  const otherModelRequest = translateChatCompletionRequest({ type: 'lm-studio', model: 'synthetic', messages: [], tools: [{ type: 'function' }], profile: qwen });
  for (const field of ['think', 'chat_template_kwargs', 'presence_penalty', 'repeat_penalty']) assert.equal(field in otherModelRequest, false);
  const noToolsProfile = { ...modelProfilePreset('generic'), toolCalling: false };
  const noToolsRequest = translateChatCompletionRequest({ type: 'llama.cpp', model: 'synthetic', messages: [], tools: [{ type: 'function' }], profile: noToolsProfile });
  assert.equal('tools' in noToolsRequest, false);
  assert.equal('tool_choice' in noToolsRequest, false);
});

test('provider reports a context overflow separately so Core can retry a smaller projection', async () => {
  await assert.rejects(complete({
    type: 'llama.cpp', baseUrl: 'http://127.0.0.1:8080/v1', model: 'synthetic-model', messages: [], tools: [], maxTokens: 1536,
    fetchImpl: async () => new Response(JSON.stringify({ error: { message: 'prompt tokens plus max tokens exceed context window' } }), { status: 400, headers: { 'content-type': 'application/json' } }),
  }), { code: 'provider_context_overflow' });
});

test('provider rejects oversized, malformed, and excessive tool-call responses before returning them', async () => {
  const base = { type: 'llama.cpp', baseUrl: 'http://127.0.0.1:8080/v1', model: 'synthetic-model', messages: [], tools: [], maxTokens: 1536 };
  await assert.rejects(complete({ ...base, fetchImpl: async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'x'.repeat(1_000_001) } }] })) }), /provider_response_too_large/u);
  await assert.rejects(complete({ ...base, fetchImpl: async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: { invalid: true } } }] })) }), /provider_response_invalid/u);
  const calls = Array.from({ length: 9 }, (_, index) => ({ id: `call-${index}`, type: 'function', function: { name: 'calculate', arguments: '{"expression":"1+1"}' } }));
  await assert.rejects(complete({ ...base, fetchImpl: async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: calls } }] })) }), /provider_response_invalid/u);
});

test('provider returns canonical completion fields and rejects legacy function_call responses', async () => {
  const base = { type: 'llama.cpp', baseUrl: 'http://127.0.0.1:8080/v1', model: 'synthetic-model', messages: [], tools: [], maxTokens: 1536 };
  const valid = await complete({ ...base, fetchImpl: async () => new Response(JSON.stringify({ id: 'ignored-provider-id', created: 123, choices: [{ finish_reason: 'stop', index: 0, message: { role: 'assistant', content: 'Synthetic answer', provider_extension: 'ignored' } }], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5, provider_extension: 'ignored' }, provider_extension: 'ignored' })) });
  assert.deepEqual(valid, { message: { role: 'assistant', content: 'Synthetic answer' }, finishReason: 'stop', usage: { prompt_tokens: 3, completion_tokens: 2 } });
  await assert.rejects(complete({ ...base, fetchImpl: async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'function_call', message: { role: 'assistant', content: null, function_call: { name: 'calculate', arguments: '{"expression":"2+2"}' } } }] })) }), /provider_response_invalid/u);
});

test('provider error response is canceled at its byte limit before full body consumption', async () => {
  let canceled = false;
  const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(9000)); }, cancel() { canceled = true; } });
  await assert.rejects(complete({
    type: 'llama.cpp', baseUrl: 'http://127.0.0.1:8080/v1', model: 'synthetic-model', messages: [], tools: [], maxTokens: 1536,
    fetchImpl: async () => new Response(body, { status: 500 }),
  }), /provider_http_500/u);
  assert.equal(canceled, true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderStartupScreen, sanitizeTerminalText, sanitizeTerminalLabel } from '../src/terminal-ui.mjs';
import { guidedConfiguration } from '../src/onboarding.mjs';
import { discoverLocalProviders, complete, checkProviderConnection } from '../src/provider/openai-compatible.mjs';
import { searchSearxng } from '../src/web-search.mjs';
import { estimateInputTokens } from '../src/context-budget.mjs';
import { createProviderTokenCounter } from '../src/provider/token-accounting.mjs';
import { modelProfilePreset } from '../src/model-profiles.mjs';
import { buildWorkingContext } from '../src/context-manager.mjs';
import { defaultConfig } from '../src/config.mjs';
import { History } from '../src/history.mjs';
import { readHardwareOverview } from '../src/hardware.mjs';

const syntheticConnection = { status: 'reachable', modelIds: ['synthetic-model'] };

test('startup screen is bounded, honors NO_COLOR, and distinguishes endpoint from inference readiness', () => {
  const input = { assistantName: 'Sample', providerType: 'llama.cpp', model: 'synthetic-model', connection: syntheticConnection, memory: { available: true, state: 'empty', confirmed: 0, pending: 0 }, columns: 30, isTTY: true };
  const plain = renderStartupScreen({ ...input, env: { TERM: 'xterm', NO_COLOR: '' } });
  assert.doesNotMatch(plain, /\u001b\[/u);
  assert.match(plain, /Inference not tested/u);
  assert.match(plain, /Connection\s+\/v1\/models\s+responded/u);
  assert.match(plain, /LocalAgentOS/u);
  const colored = renderStartupScreen({ ...input, columns: 80, env: { TERM: 'xterm' } });
  assert.match(colored, /\u001b\[38;2;239;246;255mLocalAgent\u001b\[0m\u001b\[38;2;0;229;255mOS/u);
  assert.doesNotMatch(plain, /[┌┐└┘│]/u);
  assert.match(plain, /\/help · Commands\s+\/quit · Exit/u);
  const narrow = renderStartupScreen({ ...input, columns: 12, isTTY: false });
  assert.ok(narrow.split('\n').every((line) => line.length <= 12));
});

test('terminal strips control sequences from model-generated text', () => {
  assert.equal(sanitizeTerminalText('safe\u001b[2J\u001b]0;spoofed title\u0007\u0000 text'), 'safe text');
  assert.equal(sanitizeTerminalText('left\u202e RIGHT\u2066 hidden\u2069'), 'left RIGHT hidden');
  assert.equal(sanitizeTerminalLabel('first line\nsecond\u202e label'), 'first line ↵ second label');
  assert.match(renderStartupScreen({ assistantName: 'safe\nspoofed', providerType: 'local', model: 'demo', connection: { status: 'unavailable' }, memory: { available: true, state: 'empty' }, columns: 80 }), /Assistant safe ↵ spoofed/u);
});

test('guided setup configures identity, discovered local provider, model, context, and workspace', async () => {
  const answers = ['Sample', 'friendly and direct', '1', 'synthetic-model', 'generic', '8192', '.', 'n'];
  const output = { value: '', write(text) { this.value += text; } };
  const config = await guidedConfiguration({ ask: async () => answers.shift(), discovered: [{ type: 'ollama', label: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', connection: syntheticConnection }], cwd: '/synthetic/workspace', output });
  assert.equal(config.assistant.name, 'Sample');
  assert.equal(config.assistant.personality, 'friendly and direct');
  assert.equal(config.provider.type, 'ollama');
  assert.equal(config.provider.model, 'synthetic-model');
  assert.equal(config.modelProfile.contextTokens, 8192);
  assert.deepEqual(config.workspaceRoots, ['/synthetic/workspace']);
  assert.equal(config.webSearch.enabled, false);
  assert.match(output.value, /not yet verified/u);
});

test('guided provider discovery strips terminal controls from externally supplied labels and model IDs', async () => {
  const output = { value: '', write(text) { this.value += text; } };
  const malicious = { type: 'llama.cpp', label: 'llama.cpp\u001b]0;spoofed\u0007', baseUrl: 'http://127.0.0.1:9000/v1', connection: { ...syntheticConnection, modelIds: ['model\u001b[2J'] } };
  const answers = ['Sample', 'direct', '1', 'model', 'generic', '8192', '', 'n'];
  await guidedConfiguration({ ask: async () => answers.shift(), discovered: [malicious], output });
  assert.doesNotMatch(output.value, /\u001b|\u0007/u);
});

test('provider discovery is bounded to documented loopback candidates and reports endpoint response only', async () => {
  const urls = [];
  const found = await discoverLocalProviders({ timeoutMs: 20, fetchImpl: async (url) => {
    urls.push(url);
    if (url.startsWith('http://127.0.0.1:11434')) return new Response(JSON.stringify({ data: [{ id: 'synthetic-model' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    throw new Error('offline');
  } });
  assert.equal(found.length, 1);
  assert.equal(found[0].type, 'ollama');
  assert.match(found[0].compatibility, /not verified/u);
  assert.equal(urls.length, 3);
  assert.ok(urls.every((url) => new URL(url).hostname === '127.0.0.1'));
});

test('provider identification distinguishes configured alias, server-reported llama.cpp model, and inference readiness', async () => {
  const result = await checkProviderConnection({ baseUrl: 'http://127.0.0.1:9000/v1', type: 'llama.cpp', model: 'synthetic-alias', fetchImpl: async (url) => {
    if (url.endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'synthetic-alias' }] }), { status: 200 });
    return new Response(JSON.stringify({ model_alias: 'synthetic-alias', model_path: '/private/path/synthetic-model.gguf' }), { status: 200 });
  } });
  assert.equal(result.status, 'reachable');
  assert.equal(result.detectedProvider, 'llama.cpp');
  assert.equal(result.configuredModelListed, true);
  assert.equal(result.reportedModelIdentity, 'synthetic-model.gguf');
  assert.equal(result.inferenceReadiness, 'not_tested');
});

test('SearXNG client sends only the approved query, bounds results, and rejects non-loopback services', async () => {
  let requestUrl;
  const response = { results: Array.from({ length: 8 }, (_, index) => ({ title: `Synthetic ${index}`, url: `https://example.invalid/${index}`, content: 'Synthetic untrusted snippet' })) };
  const result = await searchSearxng({ endpoint: 'http://127.0.0.1:8888', query: 'synthetic public query', fetchImpl: async (url, options) => { requestUrl = new URL(url); assert.equal(options.redirect, 'error'); return new Response(JSON.stringify(response)); } });
  assert.equal(requestUrl.pathname, '/search');
  assert.equal(requestUrl.searchParams.get('format'), 'json');
  assert.equal(requestUrl.searchParams.get('q'), 'synthetic public query');
  assert.equal(JSON.parse(result).results.length, 5);
  await assert.rejects(searchSearxng({ endpoint: 'https://search.example.invalid', query: 'private' }), /loopback/u);
});

test('Ollama uses supported non-thinking request fields and omits unsupported tool_choice', async () => {
  let payload;
    const result = await complete({ type: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'synthetic-model', messages: [{ role: 'user', content: 'Hi' }], tools: [], profile: modelProfilePreset('generic'), fetchImpl: async (_url, options) => {
    payload = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'Hello' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  } });
  assert.equal(result.message.content, 'Hello');
  assert.equal(payload.think, undefined);
  assert.equal(payload.max_tokens, 1536);
  assert.equal(payload.tool_choice, undefined);
});

test('fallback token counts are marked estimates instead of UTF-8-byte upper bounds', () => {
  const messages = [{ role: 'user', content: '🙂'.repeat(100) }];
  const estimate = estimateInputTokens({ messages, tools: [], safetyTokens: 512 });
  assert.equal(estimate.exact, false);
  assert.equal(estimate.method, 'utf8_bytes_divided_by_two_estimate');
  assert.ok(estimate.inputTokens < estimate.serializedBytes);
});

test('large current tool results are shortened only in working context and keep their call IDs', async () => {
  const config = defaultConfig(); config.provider.type = 'openai-compatible';
  const tokenCounter = {
    getContextWindow: async (fallback) => fallback,
    count: async ({ messages, tools, safetyTokens }) => ({ method: 'synthetic', exact: false, inputTokens: Math.ceil(Buffer.byteLength(JSON.stringify({ messages, tools })) / 2), safetyTokens }),
  };
  const largeResult = JSON.stringify({ items: Array.from({ length: 1800 }, (_, index) => `synthetic-item-${index}`) });
  const transcript = [
    { role: 'user', content: 'Use the project lookup result.' },
    { role: 'assistant', content: '', tool_calls: [{ id: 'lookup-1', type: 'function', function: { name: 'project_list', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'lookup-1', content: largeResult },
  ];
  const working = await buildWorkingContext({ systemMessage: 'Short synthetic instructions.', transcript, tools: [], query: 'project lookup', config, tokenCounter });
  assert.equal(working.report.shortenedToolResults, 1);
  const callIndex = working.messages.findIndex((message) => message.tool_calls?.some((call) => call.id === 'lookup-1'));
  assert.equal(working.messages[callIndex + 1].role, 'tool');
  assert.equal(working.messages[callIndex + 1].tool_call_id, 'lookup-1');
  assert.match(working.messages[callIndex + 1].content, /shortened only in working context/u);
  assert.equal(transcript[2].content, largeResult);
});

test('llama.cpp context accounting uses its formatted prompt, exact tokenizer, and reported window', async () => {
  let templatePayload;
  let tokenizedPrompt;
  const authorizationHeaders = [];
  const server = createServer(async (request, response) => {
    authorizationHeaders.push(request.headers.authorization);
    const chunks = []; for await (const chunk of request) chunks.push(chunk);
    if (request.url === '/props') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ default_generation_settings: { n_ctx: 8192 } }));
      return;
    }
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    response.writeHead(200, { 'content-type': 'application/json' });
    if (request.url === '/apply-template') {
      templatePayload = payload;
      response.end(JSON.stringify({ prompt: 'SYNTHETIC RENDERED PROMPT' }));
    } else if (request.url === '/tokenize') {
      tokenizedPrompt = payload;
      response.end(JSON.stringify({ tokens: [1, 2, 3, 4, 5] }));
    } else { response.statusCode = 404; response.end(); }
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  try {
    const address = server.address();
    const counter = createProviderTokenCounter({ type: 'llama.cpp', baseUrl: `http://127.0.0.1:${address.port}/v1` }, modelProfilePreset('qwen3.5'), { apiKey: 'synthetic-token' });
    const messages = [{ role: 'system', content: 'Synthetic concise instructions.' }, { role: 'user', content: 'Hello.' }];
    const result = await counter.count({ messages, tools: [{ type: 'function', function: { name: 'read', parameters: { type: 'object' } } }], safetyTokens: 512 });
    assert.equal(result.exact, true);
    assert.equal(result.method, 'llama.cpp_apply_template_tokenize');
    assert.equal(result.inputTokens, 5);
    assert.equal(await counter.getContextWindow(4096), 8192);
    assert.equal(templatePayload.chat_template_kwargs.enable_thinking, false);
    assert.equal(templatePayload.tools.length, 1);
    assert.equal(tokenizedPrompt.content, 'SYNTHETIC RENDERED PROMPT');
    assert.equal(tokenizedPrompt.add_special, false);
    assert.equal(tokenizedPrompt.parse_special, true);
    assert.deepEqual(authorizationHeaders, ['Bearer synthetic-token', 'Bearer synthetic-token', 'Bearer synthetic-token']);
  } finally { server.close(); await once(server, 'close'); }
});

test('llama.cpp auxiliary accounting endpoints enforce streaming byte and structure limits', async () => {
  const provider = { type: 'llama.cpp', baseUrl: 'http://127.0.0.1:8080/v1' };
  const profile = modelProfilePreset('generic'); const input = { messages: [{ role: 'user', content: 'synthetic' }], tools: [] };
  const streamed = (chunks, contentLength) => new Response(new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(chunk); controller.close(); } }), { headers: contentLength === undefined ? {} : { 'content-length': String(contentLength) } });
  const fallback = (fetchImpl) => createProviderTokenCounter(provider, profile, { fetchImpl }).count(input);

  let canceled = false;
  const overProps = new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(260 * 1024)); }, cancel() { canceled = true; } }));
  const propsCounter = createProviderTokenCounter(provider, profile, { fetchImpl: async () => overProps });
  assert.equal(await propsCounter.getContextWindow(4096), 4096);
  assert.equal(canceled, true);

  const oversizedTemplate = await fallback(async () => streamed([new Uint8Array(1024 * 1024), new Uint8Array(1024 * 1024), new Uint8Array(1)], 1));
  assert.equal(oversizedTemplate.exact, false, 'misleading Content-Length must not bypass the streamed byte cap');

  const malformedTemplate = await fallback(async () => streamed([Buffer.from('{not-json')], undefined));
  assert.equal(malformedTemplate.exact, false, 'malformed auxiliary JSON must use the marked estimate');

  let oversizedPromptRequests = 0;
  const oversizedPrompt = await fallback(async () => { oversizedPromptRequests++; return new Response(JSON.stringify({ prompt: 'x'.repeat(1_500_001) })); });
  assert.equal(oversizedPrompt.exact, false, 'rendered prompt structure has a separate bound below the response byte cap');
  assert.equal(oversizedPromptRequests, 1, 'an oversized rendered prompt is never sent to /tokenize');

  let route = 0;
  const malformedTokenize = await fallback(async () => {
    route++;
    return route === 1 ? new Response(JSON.stringify({ prompt: 'synthetic prompt' })) : streamed([Buffer.from('{bad')], undefined);
  });
  assert.equal(malformedTokenize.exact, false);

  route = 0;
  const excessiveTokens = await fallback(async () => {
    route++;
    if (route === 1) return new Response(JSON.stringify({ prompt: 'synthetic prompt' }));
    return new Response(JSON.stringify({ tokens: Array(2_000_001).fill(0) }));
  });
  assert.equal(excessiveTokens.exact, false, 'oversized token arrays within the byte bound are rejected');
});

test('history rotates and resumes complete conversations without losing native tool pairing', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'localagent-history-'));
  const file = join(directory, 'history.json');
  try {
    const history = new History(file, [{ role: 'user', content: 'synthetic question' }, { role: 'assistant', content: 'synthetic answer' }]);
    await history.save();
    const id = await history.rotate();
    assert.equal(history.messages.length, 0);
    assert.equal((await history.listSessions()).length, 1);
    await history.resume(id);
    assert.equal(history.messages.at(-1).content, 'synthetic answer');
    assert.equal(JSON.parse(await readFile(file, 'utf8')).length, 2);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('hardware overview labels unavailable GPU metrics and returns distinct CPU, memory, storage, OS fields', async () => {
  const result = await readHardwareOverview({ cwd: tmpdir() });
  assert.equal(typeof result.cpu.logicalProcessors, 'number');
  assert.equal(typeof result.memory.usableBytes, 'number');
  assert.equal(result.memory.installedBytes, null);
  assert.equal(typeof result.memory.availableBytes, 'number');
  assert.ok('physicalCores' in result.cpu);
  assert.ok('gpu' in result);
  assert.ok('storage' in result);
  assert.ok('distribution' in result.os && 'kernel' in result.os);
  const fallback = await readHardwareOverview({ workspaceRoots: ['/synthetic/missing/workspace'], cwd: tmpdir() });
  assert.equal(fallback.storage.available, true);
  assert.equal(fallback.storage.scope, 'current working volume');
  assert.equal(typeof fallback.storage.freeBytes, 'number');
});

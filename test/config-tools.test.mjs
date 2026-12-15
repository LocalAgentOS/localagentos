import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, link, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { defaultConfig, paths, validateConfig } from '../src/config.mjs';
import { createToolRegistry, toolDefinitions, parseToolArguments } from '../src/tools.mjs';
import { modelProfilePreset } from '../src/model-profiles.mjs';

test('config defaults to a generic model profile and validates configurable model settings', () => {
  const value = validateConfig(defaultConfig());
  assert.equal(value.assistant.name, 'Atlas'); assert.equal(value.modelProfile.id, 'generic'); assert.equal(value.modelProfile.thinking, null); assert.equal(value.modelProfile.maxOutputTokens, 1536);
  assert.throws(() => validateConfig({ ...value, modelProfile: { ...value.modelProfile, maxOutputTokens: 8192, sampling: { ...value.modelProfile.sampling } } }), /fit within the configured context/u);
  const credentialedUrl = new URL('http://127.0.0.1:1/v1'); credentialedUrl.username = 'synthetic'; credentialedUrl['pass' + 'word'] = 'placeholder';
  assert.throws(() => validateConfig({ ...value, provider: { ...value.provider, baseUrl: credentialedUrl.toString() } }), /credentials/u);
  assert.equal(modelProfilePreset('qwen3.5').sampling.repeatPenalty, 1.0);
  const legacy = structuredClone(value); delete legacy.modelProfile; legacy.provider.contextTokens = 4096; legacy.provider.maxOutputTokens = 1024;
  const migrated = validateConfig(legacy);
  assert.equal(migrated.modelProfile.contextTokens, 4096); assert.equal(migrated.modelProfile.maxOutputTokens, 1024);
  assert.equal('contextTokens' in migrated.provider, false);
});

test('config and data paths are configurable without any baked-in operator paths', () => {
  assert.equal(paths({ HOME: '/fixture-home' }).configDir, '/fixture-home/.config/localagent');
  assert.equal(paths({ HOME: '/fixture-home', LOCALAGENT_DATA_HOME: '/fixture-data' }).archiveFile, '/fixture-data/archive.json');
});

test('calculator rejects code and malformed arguments; read tools use closed tool schemas', async () => {
  const config = defaultConfig(); const registry = createToolRegistry({ config, archive: { search: async () => [] } });
  assert.equal(await registry.get('calculate')({ expression: '(12 + 3) * 4' }), '60');
  await assert.rejects(registry.get('calculate')({ expression: 'process.exit()' }));
  assert.throws(() => parseToolArguments('[]'));
  assert.ok(toolDefinitions.every((tool) => tool.function.parameters.additionalProperties === false));
  await assert.rejects(registry.get('system_specs')({ extra: true }));
});

test('workspace search skips hidden, linked, oversized, secret-named, and secret-bearing inputs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'localagent-test-'));
  try {
    const root = join(dir, 'workspace'); await mkdir(root); await mkdir(join(root, 'project'));
    await writeFile(join(root, 'project', 'README.md'), 'Synthetic anchor phrase.\n');
    await writeFile(join(root, '.private.md'), 'Synthetic anchor phrase.\n');
    await writeFile(join(root, 'project', 'credentials.json'), 'Synthetic anchor phrase.\n');
    await writeFile(join(root, 'project', 'config.json'), '{"marker":"Synthetic anchor","password":"synthetic-json-secret"}\n');
    await writeFile(join(root, 'project', 'notes.md'), [
      'Synthetic anchor password = spaced-passphrase-secret-value',
      'Synthetic anchor password synthetic-space-password-value',
      'Synthetic anchor passphrase synthetic-space-passphrase-value',
      'Synthetic anchor token synthetic-generic-token-value',
      'Synthetic anchor Authorization: Basic c3ludGhldGljOmNyZWRlbnRpYWw=',
      'Synthetic anchor Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.synthetic.payload',
      'Synthetic anchor auth = synthetic-auth-secret-value',
      'Synthetic anchor credential: synthetic-credential-value',
      'Synthetic anchor token = eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.signature',
      'Synthetic anchor credential = q2w9-Km4P8zV1xR6-tY3uN7aC5dF0gH2j',
      'Synthetic anchor correlation = q2w9-Km4P8zV1xR6-tY3uN7aC5dF0gH2j',
      'Synthetic anchor DB_PASSWORD=synthetic-db-password-value',
      'Synthetic anchor access_token=synthetic-access-token-value',
      'Synthetic anchor secret_key=synthetic-secret-key-value',
      'Synthetic anchor apiKey: synthetic-camel-api-key-value',
      'Synthetic anchor "clientSecret": "synthetic-quoted-client-secret"',
      "Synthetic anchor 'refresh-token': 'synthetic-hyphen-refresh-token'",
      'Synthetic anchor "databasePassword": "synthetic-camel-db-password"',
      'Synthetic anchor AUTHORIZATION: Bearer synthetic-bearer-token-value',
      'Synthetic anchor is a safe second line.',
    ].join('\n'));
    await writeFile(join(root, 'project', 'oversized.txt'), 'Synthetic anchor '.repeat(10_000));
    const outside = join(dir, 'outside.md'); await writeFile(outside, 'Synthetic anchor phrase.\n');
    await symlink(outside, join(root, 'project', 'linked.md'));
    await link(outside, join(root, 'project', 'hardlinked.md'));
    const registry = createToolRegistry({ config: { ...defaultConfig(), workspaceRoots: [root] }, archive: { search: async () => [] } });
    const result = JSON.parse(await registry.get('workspace_search')({ query: 'Synthetic anchor' }));
    assert.equal(result.results.length, 2); assert.deepEqual(result.results.map((hit) => hit.path), ['project/notes.md', 'project/README.md']);
    assert.equal(result.omittedResults, 19);
    assert.doesNotMatch(JSON.stringify(result), /passphrase-secret|space-password-value|space-passphrase-value|generic-token|synthetic:credential|synthetic-auth|signature|q2w9|synthetic-json-secret|do-not-return-this-value|synthetic-db-password|synthetic-access-token|synthetic-secret-key|synthetic-camel-api|synthetic-quoted-client|synthetic-hyphen-refresh|synthetic-camel-db|synthetic-bearer-token/iu);
    const punctuationNormalized = JSON.parse(await registry.get('workspace_search')({ query: 'anchor, synthetic' }));
    assert.equal(punctuationNormalized.results.length, 2);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('configuration rejects unknown credential fields, duplicate roots, and broad roots', () => {
  const base = defaultConfig();
  assert.throws(() => validateConfig({ ...base, provider: { ...base.provider, apiKey: 'synthetic-secret' } }), /unsupported fields/u);
  const roots = validateConfig({ ...base, workspaceRoots: ['/tmp/specific', '/tmp/specific'] });
  assert.deepEqual(roots.workspaceRoots, ['/tmp/specific']);
  assert.throws(() => validateConfig({ ...base, workspaceRoots: ['/tmp'] }), /specific project directory/u);
  assert.throws(() => validateConfig({ ...base, workspaceRoots: ['/tmp/synthetic/Projects'] }), /common workspace container/u);
  assert.throws(() => validateConfig({ ...base, workspaceRoots: ['/tmp/a', '/tmp/b', '/tmp/c', '/tmp/d', '/tmp/e'] }), /at most four/u);
});

test('fresh status separates provider endpoint reachability from configured model identity', async () => {
  const server = createServer((_request, response) => { response.writeHead(200); response.end('{}'); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  try {
    const address = server.address(); const config = defaultConfig(); config.provider.baseUrl = `http://127.0.0.1:${address.port}/v1/`;
    const registry = createToolRegistry({ config, archive: { search: async () => [] } });
    const status = JSON.parse(await registry.get('system_status')({}));
    assert.equal(status.providerEndpoint, 'reachable'); assert.equal(status.configuredModelAlias, 'local-model'); assert.equal(status.inferenceReadiness, 'not_checked');
    assert.ok(status.localagentProcessRssMiB > 0); assert.equal('hostname' in status, false);
  } finally { server.close(); await once(server, 'close'); }
});

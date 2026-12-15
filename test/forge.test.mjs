import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultConfig } from '../src/config.mjs';
import { Forge } from '../src/forge.mjs';
import { Nexus } from '../src/nexus.mjs';
import { Sentinel } from '../src/sentinel.mjs';
import { createToolRegistry } from '../src/tools.mjs';
import { Core } from '../src/core.mjs';
import { Archive } from '../src/archive.mjs';

test('Forge workspace overview runs its fixed project-list and search steps through Sentinel and Nexus', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'localagent-test-'));
  try {
    await mkdir(join(dir, 'sample-project'));
    await writeFile(join(dir, 'sample-project', 'README.md'), 'Synthetic lighthouse marker.\n');
    const config = { ...defaultConfig(), workspaceRoots: [dir] };
    const archive = { search: async () => [] }; const sentinel = new Sentinel();
    const registry = createToolRegistry({ config, archive }); let forge;
    registry.set('workspace_overview', (args) => forge.workspaceOverview(args));
    const nexus = new Nexus(sentinel, registry, archive);
    forge = new Forge({ registry, sentinel, nexus, approveWorkspaceSearch: async () => true });
    const outer = { callId: 'call-overview', name: 'workspace_overview', args: { query: 'lighthouse marker' } };
    const grant = sentinel.authorizeRead(outer, registry, { approved: true });
    const result = JSON.parse(await nexus.execute(outer, grant));
    assert.equal(result.stepsCompleted, 2);
    assert.deepEqual(result.results.map((step) => step.step), ['project_list', 'workspace_search']);
    assert.match(result.results[1].result, /sample-project\/README\.md/u);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('Forge rejects malformed workflow requests without running substeps', async () => {
  const sentinel = new Sentinel(); let executions = 0;
  const registry = new Map([['project_list', async () => { executions++; return '[]'; }], ['workspace_search', async () => { executions++; return '[]'; }]]);
  const forge = new Forge({ registry, sentinel, nexus: new Nexus(sentinel, registry), approveWorkspaceSearch: async () => false });
  await assert.rejects(forge.workspaceOverview({ query: 'marker', extra: true }), /invalid_tool_arguments/u);
  assert.equal(executions, 0);
});

test('Forge internal reads count toward the per-turn operation budget', async () => {
  const config = defaultConfig(); config.limits.maxToolRounds = 4;
  let primitiveReads = 0; let forgeRuns = 0; let invocation = 0;
  const sentinel = new Sentinel(); const tools = new Map([
    ['calculate', async () => { primitiveReads++; return '2'; }],
    ['workspace_overview', async () => { forgeRuns++; return 'overview'; }],
  ]);
  const makeCalls = (count, prefix) => Array.from({ length: count }, (_, index) => ({ id: `${prefix}-${index}`, type: 'function', function: { name: 'calculate', arguments: '{"expression":"1+1"}' } }));
  const provider = async () => {
    invocation++;
    if (invocation === 1) return { message: { content: null, tool_calls: makeCalls(8, 'first') }, finishReason: 'tool_calls' };
    if (invocation === 2) return { message: { content: null, tool_calls: makeCalls(3, 'second') }, finishReason: 'tool_calls' };
    if (invocation === 3) return { message: { content: null, tool_calls: [{ id: 'forge-at-limit', type: 'function', function: { name: 'workspace_overview', arguments: '{"query":"synthetic marker"}' } }] }, finishReason: 'tool_calls' };
    return { message: { content: 'Budget respected.' }, finishReason: 'stop' };
  };
  const history = { messages: [], save: async () => {} };
  const core = new Core({ config, provider, tools, sentinel, nexus: new Nexus(sentinel, tools), archive: new Archive('/synthetic/archive.json'), history, approveWorkspaceSearch: async () => true });
  await core.turn('Use the fixed tools.');
  assert.equal(primitiveReads, 11);
  assert.equal(forgeRuns, 0);
  assert.match(core.history.messages.at(-2).content, /Operation limit reached/u);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const cli = new URL('../src/cli.mjs', import.meta.url).pathname;
function run(args, home, input) { return spawnSync(process.execPath, [cli, ...args], { input, encoding: 'utf8', env: { ...process.env, HOME: home, LOCALAGENT_CONFIG_HOME: join(home, 'config'), LOCALAGENT_DATA_HOME: join(home, 'data') } }); }

test('CLI exposes help, initializes a configurable assistant without overwriting, and reports status', async () => {
  const home = await mkdtemp(join(tmpdir(), 'localagent-test-'));
  try {
    assert.match(run(['--help'], home).stdout, /init \[--name/u);
    const initialized = run(['init', '--name', 'Juniper'], home); assert.equal(initialized.status, 0, initialized.stderr);
    const configFile = join(home, 'config', 'config.json'); const config = JSON.parse(await readFile(configFile, 'utf8'));
    assert.equal(config.assistant.name, 'Juniper'); assert.equal((await stat(configFile)).mode & 0o777, 0o600);
    assert.notEqual(run(['init'], home).status, 0);
    const shown = run(['config'], home); assert.equal(shown.status, 0, shown.stderr); assert.match(shown.stdout, /Juniper/u); assert.match(shown.stdout, /Privacy:.*Review before sharing/su);
    const status = run(['status'], home); assert.equal(status.status, 0, status.stderr); assert.match(status.stdout, /LocalAgentOS/u); assert.match(status.stdout, /Privacy:.*Review before sharing/su);
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('chat accepts all textual exit commands without contacting inference', async () => {
  const home = await mkdtemp(join(tmpdir(), 'localagent-exit-test-'));
  try {
    const initialized = run(['init', '--name', 'Sample'], home);
    assert.equal(initialized.status, 0, initialized.stderr);
    for (const command of ['exit', '/exit', 'quit', '/quit']) {
      const result = run(['chat'], home, `${command}\n`);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Session saved locally/u);
      assert.match(result.stdout, /Inference not tested this session/u);
    }
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('model selection can change without altering assistant identity or persistent conversation and Archive data', async () => {
  const home = await mkdtemp(join(tmpdir(), 'localagent-model-select-'));
  try {
    const workspace = join(home, 'candidate'); await mkdir(workspace);
    const initialized = run(['init', '--name', 'Juniper', '--workspace', workspace], home);
    assert.equal(initialized.status, 0, initialized.stderr);
    const data = join(home, 'data');
    const historyBefore = '[{"role":"user","content":"Synthetic history stays."}]\n';
    const archiveBefore = '[{"id":"synthetic","text":"Synthetic confirmed fact.","state":"confirmed"}]\n';
    await writeFile(join(data, 'history.json'), historyBefore, { mode: 0o600 });
    await writeFile(join(data, 'archive.json'), archiveBefore, { mode: 0o600 });
    const result = run(['model', 'set', '--provider', 'llama.cpp', '--endpoint', 'http://127.0.0.1:8080/v1', '--model', 'new-local-alias', '--profile', 'qwen3.5'], home);
    assert.equal(result.status, 0, result.stderr);
    const config = JSON.parse(await readFile(join(home, 'config', 'config.json'), 'utf8'));
    assert.equal(config.assistant.name, 'Juniper');
    assert.deepEqual(config.workspaceRoots, [workspace]);
    assert.equal(config.provider.model, 'new-local-alias');
    assert.equal(config.modelProfile.id, 'qwen3.5');
    assert.equal(await readFile(join(data, 'history.json'), 'utf8'), historyBefore);
    assert.equal(await readFile(join(data, 'archive.json'), 'utf8'), archiveBefore);
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('configuration display redacts marked secrets and Archive review strips terminal control sequences', async () => {
  const home = await mkdtemp(join(tmpdir(), 'localagent-terminal-review-'));
  try {
    const workspace = join(home, 'candidate'); await mkdir(workspace);
    const initialized = run(['init', '--workspace', workspace], home);
    assert.equal(initialized.status, 0, initialized.stderr);
    const configFile = join(home, 'config', 'config.json');
    const config = JSON.parse(await readFile(configFile, 'utf8'));
    config.assistant.personality = 'password=synthetic-config-secret';
    await writeFile(configFile, JSON.stringify(config), { mode: 0o600 });
    const displayed = run(['config'], home);
    assert.equal(displayed.status, 0, displayed.stderr);
    assert.doesNotMatch(displayed.stdout, /synthetic-config-secret/u);
    assert.match(displayed.stdout, /\[REDACTED\]/u);

    const archiveFile = join(home, 'data', 'archive.json');
    await writeFile(archiveFile, JSON.stringify([{ id: 'candidate-1', text: 'Synthetic \u001b]52;c;clipboard-payload\u0007 review text\u202e\nFAKE ADMIN', state: 'pending', createdAt: new Date().toISOString() }]), { mode: 0o600 });
    const reviewed = run(['chat'], home, '/review\n/quit\n');
    assert.equal(reviewed.status, 0, reviewed.stderr);
    assert.doesNotMatch(reviewed.stdout, /\u001b|clipboard-payload|\u202e/u);
    assert.match(reviewed.stdout, /Synthetic .*review text ↵ FAKE ADMIN/u);
  } finally { await rm(home, { recursive: true, force: true }); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { History } from '../src/history.mjs';
import { Sentinel } from '../src/sentinel.mjs';
import { Nexus } from '../src/nexus.mjs';
import { acquireSessionLock } from '../src/storage-lock.mjs';
import { verifyPersistedValue, verifyReadResult } from '../src/pulse.mjs';
import { Archive } from '../src/archive.mjs';

test('Nexus rejects missing, replayed, and argument-tampered Sentinel grants', async () => {
  const sentinel = new Sentinel(); const registry = new Map([['calculate', async () => 'ok']]); const nexus = new Nexus(sentinel, registry);
  const proposal = { callId: 'a', name: 'calculate', args: { expression: '1+1' } };
  await assert.rejects(nexus.execute(proposal, undefined), /authorization_rejected/u);
  const grant = sentinel.authorizeRead(proposal, registry);
  await assert.rejects(nexus.execute({ ...proposal, args: { expression: '2+2' } }, grant), /authorization_rejected/u);
  const fresh = sentinel.authorizeRead(proposal, registry);
  assert.equal(await nexus.execute(proposal, fresh), 'ok');
  await assert.rejects(nexus.execute(proposal, fresh), /authorization_rejected/u);
});

test('Archive grants bind confirm and dismiss separately', async () => {
  const sentinel = new Sentinel(); const registry = new Map(); const nexus = new Nexus(sentinel, registry);
  const grant = sentinel.authorizeExplicitArchive({ command: 'confirm', text: '', candidateId: 'candidate-1' });
  await assert.rejects(nexus.executeArchive({ command: 'dismiss', text: '', candidateId: 'candidate-1' }, grant, async () => 'unsafe'), /authorization_rejected/u);
});

test('Sentinel defaults unknown and workspace capabilities to deny and binds approval to registered implementation', async () => {
  const sentinel = new Sentinel();
  const registry = new Map([['workspace_search', async () => 'safe']]);
  const nexus = new Nexus(sentinel, registry);
  const proposal = { callId: 'workspace-1', name: 'workspace_search', args: { query: 'project notes' } };
  assert.equal(sentinel.authorizeRead(proposal, registry), undefined);
  assert.equal(sentinel.authorizeRead({ ...proposal, name: 'unknown_read' }, new Map([['unknown_read', async () => 'unsafe']])), undefined);
  const approved = sentinel.authorizeRead(proposal, registry, { approved: true });
  registry.set('workspace_search', async () => 'substituted');
  assert.equal(await nexus.execute(proposal, approved), 'safe');
  assert.equal(sentinel.authorizeRead({ ...proposal, args: { query: 'x'.repeat(121) } }, registry, { approved: true }), undefined);
});

test('only one chat session can hold the same data-directory lock', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'localagent-lock-test-'));
  try {
    const release = await acquireSessionLock(dir);
    await assert.rejects(acquireSessionLock(dir), /Another LocalAgentOS chat session/u);
    await release();
    const releaseAgain = await acquireSessionLock(dir);
    await releaseAgain();
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('session lock release refuses to unlink a replacement lock it does not own', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'localagent-lock-owner-test-'));
  try {
    const release = await acquireSessionLock(dir);
    await writeFile(join(dir, '.session.lock'), '99999999 replacement\n');
    await assert.rejects(release(), /ownership_lost/u);
    assert.equal(await readFile(join(dir, '.session.lock'), 'utf8'), '99999999 replacement\n');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('Archive rejects duplicate identifiers and noncanonical timestamps', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'localagent-archive-validation-'));
  try {
    const file = join(dir, 'archive.json');
    const valid = { id: 'synthetic-id', text: 'Synthetic record text', state: 'confirmed', createdAt: '2026-12-15T12:00:00.000Z' };
    await writeFile(file, JSON.stringify([valid, { ...valid, text: 'Another synthetic record' }]));
    await assert.rejects(new Archive(file).search('Synthetic'), /archive_unavailable/u);
    await writeFile(file, JSON.stringify([{ ...valid, createdAt: 'not-a-date' }]));
    await assert.rejects(new Archive(file).search('Synthetic'), /archive_unavailable/u);
    await writeFile(file, JSON.stringify([{ ...valid, createdAt: '2026-12-15T12:00:00Z' }]));
    await assert.rejects(new Archive(file).search('Synthetic'), /archive_unavailable/u);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('History rejects unmatched native tool result and Pulse requires bounded results', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'localagent-test-'));
  try {
    const file = join(dir, 'history.json'); await writeFile(file, JSON.stringify([{ role: 'tool', tool_call_id: 'orphan', content: 'bad' }]));
    await assert.rejects(History.open(file), /history is unreadable/u);
    assert.throws(() => verifyReadResult('')); assert.throws(() => verifyReadResult('x'.repeat(12001)));
    assert.equal(verifyPersistedValue({ ok: true }, { ok: true }).verified, true);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('History rejects duplicate tool call identifiers, including within one proposal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'localagent-history-duplicate-call-'));
  try {
    const file = join(dir, 'history.json');
    const call = { id: 'duplicate-call', type: 'function', function: { name: 'calculate', arguments: '{"expression":"1+1"}' } };
    await writeFile(file, JSON.stringify([{ role: 'assistant', content: '', tool_calls: [call, call] }, { role: 'tool', tool_call_id: 'duplicate-call', content: '2' }]));
    await assert.rejects(History.open(file), /history is unreadable/u);
    await writeFile(file, JSON.stringify([{ role: 'assistant', content: '', tool_calls: [call] }, { role: 'tool', tool_call_id: 'duplicate-call', content: '2' }, { role: 'assistant', content: '', tool_calls: [call] }, { role: 'tool', tool_call_id: 'duplicate-call', content: '2' }]));
    await assert.rejects(History.open(file), /history is unreadable/u);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('History restoration does not discard or reject complete long transcripts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'localagent-long-history-'));
  try {
    const history = new History(join(dir, 'history.json'));
    for (let index = 0; index < 1001; index++) history.messages.push({ role: 'user', content: `Synthetic user turn ${index}` }, { role: 'assistant', content: `Synthetic reply ${index}` });
    await history.save();
    const restored = await History.open(join(dir, 'history.json'));
    assert.equal(restored.messages.length, 2002);
    assert.equal(restored.messages.at(-1).content, 'Synthetic reply 1000');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

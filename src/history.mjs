import { access, constants, mkdir, readFile, readdir, stat, writeFile, chmod } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { rename } from 'node:fs/promises';

async function writeAtomic(file, messages) {
  const serialized = `${JSON.stringify(messages)}\n`;
  if (Buffer.byteLength(serialized, 'utf8') > 16_000_000) throw new Error('history_capacity_reached');
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, serialized, { mode: 0o600, flag: 'wx' });
  await rename(temporary, file);
  await chmod(file, 0o600);
}

export class History {
  constructor(file, messages = []) { this.file = file; this.messages = messages; }
  static async open(file) {
    try {
      const info = await stat(file);
      if (info.size > 16_000_000) throw new Error('history_too_large');
      const value = JSON.parse(await readFile(file, 'utf8'));
      if (!Array.isArray(value) || !validHistory(value)) throw new Error('history_invalid');
      return new History(file, value);
    } catch (error) {
      if (error.code === 'ENOENT') return new History(file);
      throw new Error('Conversation history is unreadable; use `localagent chat --new-session` to start a separate session.');
    }
  }
  async save() {
    await writeAtomic(this.file, this.messages);
  }
  async clear() { this.messages.splice(0); await this.save(); }
  async rotate() {
    if (this.messages.length === 0) return undefined;
    const id = `${new Date().toISOString().replace(/[-:.]/gu, '')}-${randomUUID().slice(0, 8)}`;
    const sessionFile = join(dirname(this.file), 'sessions', `${id}.json`);
    await writeAtomic(sessionFile, this.messages);
    await writeAtomic(this.file, []);
    this.messages.splice(0);
    return id;
  }
  async listSessions() {
    const directory = join(dirname(this.file), 'sessions');
    let names;
    try { names = await readdir(directory); } catch (error) { if (error.code === 'ENOENT') return []; throw new Error('session_archive_unavailable'); }
    const result = [];
    for (const name of names) {
      if (!/^[0-9TZ-]+-[a-f0-9]{8}\.json$/u.test(name)) continue;
      try { const info = await stat(join(directory, name)); if (info.isFile()) result.push({ id: name.slice(0, -5), modifiedAt: info.mtime.toISOString() }); } catch { /* concurrent archive changes are skipped */ }
    }
    return result.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  }
  async resume(id) {
    if (typeof id !== 'string' || !/^[0-9TZ-]+-[a-f0-9]{8}$/u.test(id)) throw new TypeError('Invalid archived session ID.');
    const archived = await History.open(join(dirname(this.file), 'sessions', `${id}.json`));
    await this.rotate();
    await writeAtomic(this.file, archived.messages);
    this.messages.splice(0, this.messages.length, ...archived.messages);
  }
  async status() {
    try { const info = await stat(this.file); if (info.size > 16_000_000) return { available: false, state: 'unavailable' }; const messages = JSON.parse(await readFile(this.file, 'utf8')); return { available: validHistory(messages), state: 'present', turns: validHistory(messages) ? messages.filter((message) => message.role === 'user').length : 0 }; }
    catch (error) {
      if (error.code !== 'ENOENT') return { available: false, state: 'unavailable' };
      let directory = dirname(this.file);
      while (true) {
        try { await access(directory, constants.W_OK | constants.X_OK); return { available: true, state: 'empty', turns: 0 }; }
        catch { const parent = dirname(directory); if (parent === directory) break; directory = parent; }
      }
      return { available: false, state: 'unavailable', turns: 0 };
    }
  }
}

function validHistory(messages) {
  if (!Array.isArray(messages) || messages.length > 100_000) return false;
  for (const message of messages) {
    if (!message || !['user', 'assistant', 'tool'].includes(message.role) || typeof message.content !== 'string' || Buffer.byteLength(message.content, 'utf8') > 64_000) return false;
    if (message.role === 'tool' && typeof message.tool_call_id !== 'string') return false;
    if (message.tool_calls !== undefined && (!Array.isArray(message.tool_calls) || message.tool_calls.length > 8 || message.tool_calls.some((call) => typeof call?.id !== 'string' || call.type !== 'function' || typeof call.function?.name !== 'string' || typeof call.function.arguments !== 'string' || Buffer.byteLength(call.function.arguments, 'utf8') > 4000))) return false;
  }
  const pending = new Set(); const seenCallIds = new Set();
  for (const message of messages) {
    if (message.tool_calls) for (const call of message.tool_calls) {
      if (seenCallIds.has(call.id) || pending.has(call.id)) return false;
      seenCallIds.add(call.id); pending.add(call.id);
    }
    if (message.role === 'tool') { if (!pending.has(message.tool_call_id)) return false; pending.delete(message.tool_call_id); }
    if (message.role === 'user' && pending.size) return false;
  }
  return pending.size === 0;
}

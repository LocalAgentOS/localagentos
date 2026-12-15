import { randomUUID } from 'node:crypto';
import { access, constants, chmod, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

async function atomicJson(file, value) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  await chmod(temp, 0o600);
  await rename(temp, file);
  await chmod(file, 0o600);
}

async function load(file, fallback) {
  try {
    const info = await stat(file);
    if (info.size > 8_000_000) throw new Error('archive_too_large');
    const data = JSON.parse(await readFile(file, 'utf8'));
    if (!Array.isArray(data) || data.length > 5000 || data.some((item) => !validRecord(item)) || new Set(data.map((item) => item.id)).size !== data.length) throw new Error('archive_invalid');
    return data;
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw new Error('archive_unavailable');
  }
}

export class Archive {
  constructor(file) { this.file = file; }
  async search(query = '') {
    const entries = await load(this.file, []);
    const q = query.toLocaleLowerCase();
    return entries.filter((item) => item.state === 'confirmed' && (!q || item.text.toLocaleLowerCase().includes(q))).slice(-12).map(({ id, text, createdAt }) => ({ id, text, createdAt }));
  }
  async searchRelevant(query, { limit = 4, maxChars = 1800 } = {}) {
    const stop = new Set(['about', 'after', 'again', 'also', 'and', 'are', 'can', 'did', 'does', 'for', 'from', 'have', 'help', 'how', 'into', 'more', 'most', 'that', 'the', 'this', 'what', 'when', 'where', 'which', 'with', 'you', 'your']);
    const terms = [...new Set((String(query).toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((term) => !stop.has(term)))].slice(0, 12);
    if (!terms.length) return [];
    const entries = await load(this.file, []);
    const selected = entries.filter((item) => item?.state === 'confirmed' && typeof item.text === 'string')
      .map((item) => ({ item, score: terms.reduce((score, term) => score + (item.text.toLocaleLowerCase().includes(term) ? 1 : 0), 0) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || String(b.item.createdAt).localeCompare(String(a.item.createdAt)));
    const result = [];
    let chars = 0;
    for (const { item } of selected) {
      // Archive records are indivisible data. Omit a record that does not fit
      // rather than changing its meaning by silently truncating it.
      const text = item.text;
      if (text.length > Math.min(1000, maxChars - chars)) continue;
      result.push({ id: item.id, text, createdAt: item.createdAt });
      chars += text.length;
      if (result.length >= limit || chars >= maxChars) break;
    }
    return result;
  }
  async pending() { return (await load(this.file, [])).filter((item) => item.state === 'pending'); }
  async get(id) { const item = (await load(this.file, [])).find((entry) => entry.id === id); return item ? structuredClone(item) : undefined; }
  async status() {
    try {
      await access(this.file, constants.R_OK);
      const entries = await load(this.file, []);
      return { available: true, state: 'present', confirmed: entries.filter((item) => item.state === 'confirmed').length, pending: entries.filter((item) => item.state === 'pending').length };
    } catch (error) {
      if (error.code !== 'ENOENT') return { available: false, state: 'unavailable', confirmed: 0, pending: 0 };
      try { await access(dirname(this.file), constants.W_OK | constants.X_OK); return { available: true, state: 'empty', confirmed: 0, pending: 0 }; }
      catch { return { available: false, state: 'unavailable', confirmed: 0, pending: 0 }; }
    }
  }
  async stage(text) {
    if (typeof text !== 'string' || text.trim().length < 3 || text.length > 1000) throw new TypeError('Learning candidate must contain 3 to 1000 characters.');
    const entries = await load(this.file, []);
    if (entries.length >= 5000) throw new Error('archive_capacity_reached');
    const item = { id: randomUUID(), text: text.trim(), state: 'pending', createdAt: new Date().toISOString() };
    entries.push(item);
    await atomicJson(this.file, entries);
    return item;
  }
  async decide(id, confirm) {
    const entries = await load(this.file, []);
    const item = entries.find((entry) => entry.id === id && entry.state === 'pending');
    if (!item) throw new Error('candidate_unavailable');
    item.state = confirm ? 'confirmed' : 'dismissed';
    item.updatedAt = new Date().toISOString();
    await atomicJson(this.file, entries);
    return structuredClone(item);
  }
}

function validRecord(item) {
  return Boolean(item && typeof item === 'object' && !Array.isArray(item)
    && typeof item.id === 'string' && item.id.length <= 80
    && typeof item.text === 'string' && item.text.length >= 3 && item.text.length <= 1000
    && ['pending', 'confirmed', 'dismissed'].includes(item.state)
    && validTimestamp(item.createdAt)
    && (item.updatedAt === undefined || validTimestamp(item.updatedAt))
    && Object.keys(item).every((key) => ['id', 'text', 'state', 'createdAt', 'updatedAt'].includes(key)));
}

function validTimestamp(value) {
  if (typeof value !== 'string' || value.length > 30) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

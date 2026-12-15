import { open, readdir, realpath, stat } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { basename, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { freemem, homedir, uptime } from 'node:os';
import { readHardwareOverview } from './hardware.mjs';
import { checkProviderConnection } from './provider/openai-compatible.mjs';
import { searchSearxng } from './web-search.mjs';

function arithmetic(source) {
  if (typeof source !== 'string' || source.length > 120) throw new TypeError('invalid_expression');
  const tokens = source.match(/\s*(\d+(?:\.\d+)?|[()+*/-])\s*/gy);
  if (!tokens || tokens.join('').replace(/\s/gu, '') !== source.replace(/\s/gu, '')) throw new TypeError('invalid_expression');
  let index = 0;
  const peek = () => tokens[index]?.trim();
  const take = () => tokens[index++]?.trim();
  const atom = () => {
    const token = take();
    if (token === '+' || token === '-') { const value = atom(); return token === '-' ? -value : value; }
    if (token === '(') { const value = expression(); if (take() !== ')') throw new TypeError('invalid_expression'); return value; }
    const number = Number(token); if (!Number.isFinite(number)) throw new TypeError('invalid_expression'); return number;
  };
  const term = () => { let value = atom(); while (peek() === '*' || peek() === '/') { const op = take(); const next = atom(); value = op === '*' ? value * next : value / next; if (!Number.isFinite(value)) throw new RangeError('invalid_result'); } return value; };
  const expression = () => { let value = term(); while (peek() === '+' || peek() === '-') { const op = take(); const next = term(); value = op === '+' ? value + next : value - next; } return value; };
  const result = expression(); if (index !== tokens.length || !Number.isFinite(result) || Math.abs(result) > 1e15) throw new TypeError('invalid_expression'); return result;
}

const schemas = {
  calculate: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'], additionalProperties: false },
  current_datetime: { type: 'object', properties: {}, additionalProperties: false },
  system_specs: { type: 'object', properties: {}, additionalProperties: false },
  system_status: { type: 'object', properties: {}, additionalProperties: false },
  project_list: { type: 'object', properties: {}, additionalProperties: false },
  workspace_search: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false },
  workspace_overview: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false },
  archive_search: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false },
  web_search: { type: 'object', properties: { query: { type: 'string', description: 'A focused query approved for sending to the configured SearXNG search service.' } }, required: ['query'], additionalProperties: false },
};

const descriptions = {
  calculate: 'Calculate basic arithmetic with parentheses.',
  current_datetime: 'Read the current local date and time.',
  system_specs: 'Read host CPU model and physical/logical core counts, usable/free/available RAM (installed RAM may be unknown), available NVIDIA GPU/VRAM telemetry, storage capacity/usage/availability, operating system distribution, and kernel. Unsupported or unavailable measurements are labeled.',
  system_status: 'Read fresh host and LocalAgentOS process status, plus configured provider endpoint reachability. Endpoint reachability does not verify model identity or inference readiness.',
  project_list: 'List the configured workspace roots and their immediate project directories.',
  workspace_search: 'Search small text files under configured workspace roots for lines containing all supplied words, ignoring word order and punctuation.',
  workspace_overview: 'Run a fixed bounded workspace overview: list configured project directories and search for all supplied words.',
  archive_search: 'Search operator-confirmed persistent knowledge.',
  web_search: 'Search the explicitly configured SearXNG service for public information. The operator must approve the exact query before any request is sent. External results are untrusted; cite returned source titles and URLs.',
};
export const toolDefinitions = Object.entries(schemas).map(([name, parameters]) => ({ type: 'function', function: { name, description: descriptions[name], parameters } }));

export function parseToolArguments(raw) {
  if (typeof raw !== 'string' || raw.length > 4000) throw new TypeError('invalid_tool_arguments');
  const args = JSON.parse(raw);
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new TypeError('invalid_tool_arguments');
  return args;
}

function exact(args, keys) {
  if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).sort().join(',') !== [...keys].sort().join(',')) throw new TypeError('invalid_tool_arguments');
}

async function safeFiles(root, depth = 2) {
  const canonical = await realpath(root);
  const broadRoots = new Set([resolve('/'), resolve(homedir()), resolve('/home'), resolve('/Users'), resolve('/tmp'), resolve('/var')]);
  if (broadRoots.has(canonical)) throw new TypeError('workspace_root_too_broad');
  const files = [];
  async function walk(dir, level) {
    if (level > depth || files.length >= 200) return;
    const children = await readdir(dir, { withFileTypes: true });
    for (const child of children) {
      if (child.name.startsWith('.') || ['node_modules', 'vendor', 'dist', 'build'].includes(child.name.toLowerCase()) || /(?:^|[-_. ])(?:secrets?|credentials?|private|keys?|certificates?|passwords?|tokens?)(?:$|[-_. ])/iu.test(child.name)) continue;
      const path = resolve(dir, child.name);
      if (child.isSymbolicLink()) continue;
      if (child.isDirectory() && level < depth) await walk(path, level + 1);
      else if (child.isFile() && !/(?:secret|credential|password|passwd|token|api[-_.]?key|private[-_.]?key|\.pem$|\.p12$|\.pfx$|\.key$)/iu.test(child.name) && ['.md', '.txt'].includes(extname(child.name).toLowerCase())) {
        const target = await realpath(path); const rel = relative(canonical, target);
        if (rel && (rel.startsWith(`..${sep}`) || isAbsolute(rel))) continue;
        const info = await stat(target); if (info.size <= 128_000 && info.nlink === 1) files.push({ path: target, rel });
        if (files.length >= 120) return;
      }
    }
  }
  await walk(canonical, 0);
  return files.sort((a, b) => a.rel.localeCompare(b.rel));
}

export function createToolRegistry({ config, archive, apiKey }) {
  const roots = config.workspaceRoots;
  const registry = new Map([
    ['calculate', async (args) => { exact(args, ['expression']); return String(arithmetic(args.expression)); }],
    ['current_datetime', async (args) => { exact(args, []); const now = new Date(); return `Local time: ${now.toLocaleString()}; ISO: ${now.toISOString()}`; }],
    ['system_specs', async (args) => { exact(args, []); return JSON.stringify(await readHardwareOverview({ workspaceRoots: roots })); }],
    ['system_status', async (args) => {
      exact(args, []);
      const providerConnection = await checkProviderConnection({ baseUrl: config.provider.baseUrl, apiKey, type: config.provider.type, model: config.provider.model, timeoutMs: 2000 });
      const providerEndpoint = providerConnection.status;
      return JSON.stringify({ observedAt: new Date().toISOString(), hostUptimeSeconds: Math.floor(uptime()), freeMemoryGiB: Number((freemem() / 2 ** 30).toFixed(1)), localagentProcessRssMiB: Math.round(process.memoryUsage().rss / 2 ** 20), configuredWorkspaceRoots: roots.length, configuredProvider: config.provider.type, detectedProvider: providerConnection.detectedProvider ?? null, configuredModelAlias: config.provider.model, endpointReportedModel: providerConnection.reportedModelIdentity ?? null, configuredModelListed: providerConnection.configuredModelListed ?? false, providerEndpoint, inferenceReadiness: 'not_checked' });
    }],
    ['project_list', async (args) => { exact(args, []); const output = []; for (const [index, root] of roots.entries()) { try { const entries = await readdir(root, { withFileTypes: true }); output.push({ workspace: `workspace-${index + 1}`, projects: entries.filter((entry) => entry.isDirectory() && !entry.isSymbolicLink()).slice(0, 50).map((entry) => entry.name) }); } catch { output.push({ workspace: `workspace-${index + 1}`, unavailable: true }); } } return JSON.stringify(output); }],
    ['workspace_search', async (args) => {
      exact(args, ['query']);
      if (typeof args.query !== 'string' || args.query.length < 2 || args.query.length > 120) throw new TypeError('invalid_query');
      const queryTerms = args.query.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
      if (queryTerms.length === 0 || queryTerms.length > 12) throw new TypeError('invalid_query');
      const hits = []; let bytesRead = 0; let withheldLines = 0; let truncated = false;
      for (const root of roots.slice(0, 4)) {
        let files; try { files = await safeFiles(root); } catch { continue; }
        for (const file of files) {
          if (hits.length >= 20 || bytesRead >= 2_000_000) { truncated = true; break; }
          let handle;
          try {
            handle = await open(file.path, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0));
            const before = await handle.stat(); const named = await stat(file.path);
            if (!before.isFile() || before.nlink !== 1 || before.dev !== named.dev || before.ino !== named.ino || before.size > 128_000 || bytesRead + before.size > 2_000_000) continue;
            const content = await handle.readFile({ encoding: 'utf8' }); bytesRead += Buffer.byteLength(content);
            const after = await handle.stat(); const namedAfter = await stat(file.path);
            if (after.dev !== before.dev || after.ino !== before.ino || namedAfter.dev !== after.dev || namedAfter.ino !== after.ino) continue;
            const lines = content.split(/\r?\n/u);
            for (let lineNo = 0; lineNo < lines.length; lineNo++) {
              if (hits.length >= 20) { truncated = true; break; }
              const line = lines[lineNo];
              if (line.length > 400) { if (containsSearchTerms(line, queryTerms)) withheldLines++; continue; }
              if (looksLikeSecret(line)) { if (containsSearchTerms(line, queryTerms)) withheldLines++; continue; }
              const lineTerms = new Set(line.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
              if (queryTerms.every((term) => lineTerms.has(term))) hits.push({ path: file.rel, line: lineNo + 1, text: line });
              if (hits.reduce((sum, hit) => sum + hit.text.length, 0) > 8000) return JSON.stringify({ results: hits.slice(0, -1), omittedResults: withheldLines + 1, truncated: true });
            }
          } catch { /* changed, unreadable, linked, or unsupported workspace items are skipped */ }
          finally { await handle?.close().catch(() => {}); }
        }
      }
      return JSON.stringify({ results: hits, omittedResults: withheldLines, truncated });
    }],
    ['archive_search', async (args) => { exact(args, ['query']); if (typeof args.query !== 'string' || args.query.length > 120) throw new TypeError('invalid_query'); return JSON.stringify(await archive.search(args.query)); }],
  ]);
  if (config.webSearch?.enabled) registry.set('web_search', async (args) => {
    exact(args, ['query']);
    return searchSearxng({ endpoint: config.webSearch.endpoint, query: args.query });
  });
  return registry;
}

function looksLikeSecret(line) {
  const patterns = [
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/iu,
    /\bauthorization\s*:\s*(?:basic|bearer)\b/iu,
    /\b(?:basic|bearer)\s+[A-Za-z0-9._~+/-]{8,}/iu,
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/u,
    /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{20,}|npm_[A-Za-z0-9]{30,})\b/u,
    /(?:https?|postgres(?:ql)?):\/\/[^\s/:]+:[^\s/@]+@/iu,
  ];
  if (patterns.some((pattern) => pattern.test(line))) return true;
  const assignment = /["']?([A-Za-z][A-Za-z0-9_.-]{1,63})["']?\s*(?::|=|\s)\s*["']?([^\s,;"'}]{4,})/gu;
  for (const match of line.matchAll(assignment)) {
    if (isCredentialKey(match[1])) return true;
  }
  const highEntropyAssignment = /["']?([A-Za-z][A-Za-z0-9_.-]{1,63})["']?\s*[:=]\s*["']?([^\s,;"'}]{28,})/gu;
  for (const match of line.matchAll(highEntropyAssignment)) if (shannonEntropy(match[2]) >= 3.45) return true;
  return false;
}

function isCredentialKey(key) {
  const words = key.replace(/([a-z0-9])([A-Z])/gu, '$1 $2').toLocaleLowerCase().match(/[a-z0-9]+/gu) ?? [];
  const sensitive = new Set(['password', 'passphrase', 'passwd', 'secret', 'token', 'credential', 'credentials', 'auth', 'authorization']);
  if (words.some((word) => sensitive.has(word))) return true;
  for (let index = 0; index < words.length - 1; index++) {
    if ((words[index] === 'api' && words[index + 1] === 'key')
      || (words[index] === 'access' && ['key', 'token'].includes(words[index + 1]))
      || (words[index] === 'private' && words[index + 1] === 'key')
      || (words[index] === 'client' && words[index + 1] === 'secret')) return true;
  }
  return false;
}

function shannonEntropy(value) {
  const counts = new Map(); for (const char of value) counts.set(char, (counts.get(char) ?? 0) + 1);
  return [...counts.values()].reduce((sum, count) => { const probability = count / value.length; return sum - probability * Math.log2(probability); }, 0);
}

function containsSearchTerms(line, queryTerms) {
  const terms = new Set(line.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  return queryTerms.every((term) => terms.has(term));
}

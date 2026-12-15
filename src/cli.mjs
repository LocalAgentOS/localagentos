#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { stdin, stdout, stderr, argv, env } from 'node:process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, chmod, rename, unlink, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { paths, defaultConfig, validateConfig } from './config.mjs';
import { History } from './history.mjs';
import { Archive } from './archive.mjs';
import { Sentinel } from './sentinel.mjs';
import { Nexus } from './nexus.mjs';
import { createToolRegistry } from './tools.mjs';
import { Core } from './core.mjs';
import { Forge } from './forge.mjs';
import { checkProviderConnection, discoverLocalProviders } from './provider/openai-compatible.mjs';
import { guidedConfiguration } from './onboarding.mjs';
import { renderStartupScreen, colorizeStatus, sanitizeTerminalText, sanitizeTerminalLabel } from './terminal-ui.mjs';
import { readHardwareOverview } from './hardware.mjs';
import { createProviderAdapter } from './provider/index.mjs';
import { modelProfilePreset } from './model-profiles.mjs';
import { acquireSessionLock } from './storage-lock.mjs';

const help = `LocalAgentOS v0.1.0 Developer Preview\nYour hardware. Your intelligence. Your control.\nAugment, not replace.\n\nUsage: localagent <command>\n\n  init [--name NAME] [options]         Guided setup (or use options non-interactively)\n    --name NAME --personality TEXT\n    --provider TYPE --endpoint URL --model ID\n    --profile generic|qwen3.5 --context TOKENS --output TOKENS\n    --workspace PATH\n    --search-endpoint LOOPBACK_URL      Enable SearXNG; every query asks approval\n  chat [--new-session]                 Start the interactive assistant\n  status                               Check local configuration and host (may reveal hardware/model details)\n  model set --provider TYPE --endpoint URL --model ID [--profile ID]\n                                      Change model selection without touching data\n  config                               Show configuration (may reveal local paths and model details)\n  --help                               Show this help\n\nChat commands: /help, /clear, /quit, /exit, /new-session, /sessions, /resume ID,\n               /learn, /review, /confirm ID, /dismiss ID\nConfiguration and status output can contain local paths, assistant settings, hardware data, and model details; review before sharing.\nProvider endpoints must use loopback. Discovery checks only /v1/models;\nmodel inference and native tool calling are checked only when used.\n`;
const p = paths();
const rawStdoutWrite = stdout.write.bind(stdout);
const writeTerminal = (value) => rawStdoutWrite(sanitizeTerminalText(value));

async function readConfig() {
  try { return validateConfig(JSON.parse(await readFile(p.configFile, 'utf8'))); }
  catch (error) { if (error.code === 'ENOENT') throw new Error('Not initialized. Run `localagent init` first.'); throw error; }
}

async function saveConfig(config) {
  config = validateConfig(config);
  await mkdir(p.configDir, { recursive: true, mode: 0o700 });
  await mkdir(p.dataDir, { recursive: true, mode: 0o700 });
  try { await writeFile(p.configFile, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600, flag: 'wx' }); }
  catch (error) { if (error.code === 'EEXIST') throw new Error('Configuration already exists. Review it with `localagent config`; it was not overwritten.'); throw error; }
  await chmod(p.configFile, 0o600);
  return config;
}

async function updateConfig(config) {
  config = validateConfig(config);
  const temp = `${p.configFile}.${randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  try { await chmod(temp, 0o600); await rename(temp, p.configFile); await chmod(p.configFile, 0o600); }
  catch (error) { try { await unlink(temp); } catch { /* Cleanup is best effort; preserve the original failure. */ } throw error; }
}

async function setModel(args) {
  if (args.shift() !== 'set') throw new Error('Usage: localagent model set --provider TYPE --endpoint LOOPBACK_URL --model ID [--profile generic|qwen3.5]');
  const config = await readConfig(); const values = {};
  for (let index = 0; index < args.length; index++) {
    const option = args[index];
    if (!['--provider', '--endpoint', '--model', '--profile', '--context', '--output', '--temperature', '--top-p', '--thinking', '--tools'].includes(option) || !args[index + 1]) throw new Error(`Invalid model option: ${option}`);
    values[option] = args[++index];
  }
  for (const key of ['--provider', '--endpoint', '--model']) if (!values[key]) throw new Error(`model set requires ${key}.`);
  config.provider.type = values['--provider']; config.provider.baseUrl = values['--endpoint']; config.provider.model = values['--model'];
  if (values['--profile']) {
    const preset = modelProfilePreset(values['--profile']);
    config.modelProfile = { ...preset, contextTokens: config.modelProfile.contextTokens, contextSafetyTokens: config.modelProfile.contextSafetyTokens, maxOutputTokens: config.modelProfile.maxOutputTokens, toolCalling: config.modelProfile.toolCalling };
  }
  if (values['--context']) config.modelProfile.contextTokens = Number(values['--context']);
  if (values['--output']) config.modelProfile.maxOutputTokens = Number(values['--output']);
  if (values['--temperature']) config.modelProfile.sampling.temperature = Number(values['--temperature']);
  if (values['--top-p']) config.modelProfile.sampling.topP = Number(values['--top-p']);
  if (values['--thinking']) {
    if (!['on', 'off', 'provider'].includes(values['--thinking'])) throw new Error('--thinking must be on, off, or provider.');
    config.modelProfile.thinking = values['--thinking'] === 'provider' ? null : values['--thinking'] === 'on';
  }
  if (values['--tools']) {
    if (!['on', 'off'].includes(values['--tools'])) throw new Error('--tools must be on or off.');
    config.modelProfile.toolCalling = values['--tools'] === 'on';
  }
  await updateConfig(config);
  writeTerminal(`Inference selection updated to ${config.provider.type} / ${config.provider.model} (${config.modelProfile.id}). Assistant identity, conversation history, Archive, and workspace configuration were preserved.\n`);
}

async function init(args) {
  let config = defaultConfig();
  if (!args.length && stdin.isTTY && stdout.isTTY) {
    const rl = createInterface({ input: stdin, output: { write: writeTerminal } });
    try {
      const discovered = await discoverLocalProviders();
      config = await guidedConfiguration({ ask: (label, fallback) => rl.question(`${label}${fallback ? ` [${fallback}]` : ''}: `), discovered });
    } finally { rl.close(); }
  } else if (!args.length) {
    throw new Error('Interactive setup requires a terminal. Use `localagent init --help` or pass --name, --provider, --endpoint, --model, --profile, --context, and --workspace.');
  } else {
    for (let i = 0; i < args.length; i++) {
      const take = (option) => { if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${option} requires a value.`); return args[++i]; };
      switch (args[i]) {
        case '--name': config.assistant.name = take(args[i]); break;
        case '--personality': config.assistant.personality = take(args[i]); break;
        case '--provider': config.provider.type = take(args[i]); break;
        case '--endpoint': config.provider.baseUrl = take(args[i]); break;
        case '--model': config.provider.model = take(args[i]); break;
        case '--profile': config.modelProfile = modelProfilePreset(take(args[i])); break;
        case '--context': config.modelProfile.contextTokens = Number(take(args[i])); break;
        case '--output': config.modelProfile.maxOutputTokens = Number(take(args[i])); break;
        case '--temperature': config.modelProfile.sampling.temperature = Number(take(args[i])); break;
        case '--top-p': config.modelProfile.sampling.topP = Number(take(args[i])); break;
        case '--thinking': { const value = take(args[i]); if (!['on', 'off', 'provider'].includes(value)) throw new Error('--thinking must be on, off, or provider.'); config.modelProfile.thinking = value === 'provider' ? null : value === 'on'; break; }
        case '--workspace': config.workspaceRoots.push(resolve(take(args[i]))); break;
        case '--search-endpoint': config.webSearch.enabled = true; config.webSearch.endpoint = take(args[i]); break;
        case '--help': writeTerminal(help); return;
        default: throw new Error(`Unknown init option: ${args[i]}`);
      }
    }
  }
  config.workspaceRoots = config.workspaceRoots.map((root) => resolve(root));
  config = await saveConfig(config);
  writeTerminal(`Initialized LocalAgentOS for ${config.assistant.name}.\nRun localagent status, then localagent chat. Configuration is stored locally with owner-only permissions.\n`);
}

async function status() {
  const config = await readConfig();
  const [provider, archive, history, hardware] = await Promise.all([
    checkProviderConnection({ baseUrl: config.provider.baseUrl, apiKey: env.LOCALAGENT_API_KEY, type: config.provider.type, model: config.provider.model }),
    new Archive(p.archiveFile).status(),
    History.open(p.historyFile).then((value) => value.status()),
    readHardwareOverview({ workspaceRoots: config.workspaceRoots }),
  ]);
  writeTerminal('Privacy: this output may reveal assistant settings, hardware data, and provider/model details. Review before sharing.\n' + JSON.stringify({ product: 'LocalAgentOS', version: '0.1.0', assistant: config.assistant.name, modelProfile: config.modelProfile, provider: { type: config.provider.type, model: config.provider.model, detectedProvider: provider.detectedProvider ?? null, reportedModelIdentity: provider.reportedModelIdentity ?? null, configuredModelListed: provider.configuredModelListed ?? false, endpoint: provider.status, listedModels: provider.modelIds, inferenceReadiness: 'not_verified' }, memory: archive, conversation: history, hardware }, null, 2) + '\n');
}

async function chat(args) {
  const release = await acquireSessionLock(p.dataDir);
  try { return await chatSession(args); } finally { await release(); }
}

async function chatSession(args) {
  const config = await readConfig();
  if (args.some((arg) => arg !== '--new-session')) throw new Error(`Unknown chat option: ${args.find((arg) => arg !== '--new-session')}`);
  const history = await History.open(p.historyFile);
  if (args.includes('--new-session')) {
    const archived = await history.rotate();
    writeTerminal(archived ? `Previous conversation preserved as session ${archived}.\n` : 'Starting a new conversation.\n');
  }
  const archive = new Archive(p.archiveFile);
  const sentinel = new Sentinel();
  const tools = createToolRegistry({ config, archive, apiKey: env.LOCALAGENT_API_KEY });
  let forge;
  tools.set('workspace_overview', (toolArgs) => forge.workspaceOverview(toolArgs));
  const nexus = new Nexus(sentinel, tools, archive);
  const approveWorkspaceSearch = async (query, roots = config.workspaceRoots) => {
    const canonicalRoots = [];
    try { for (const root of roots) canonicalRoots.push(await realpath(root)); }
    catch { writeTerminal('\nWorkspace approval unavailable because a configured root could not be resolved.\n'); return false; }
    writeTerminal(`\nWorkspace search approval required. Canonical roots: ${JSON.stringify(canonicalRoots.map(sanitizeTerminalLabel))}\nExact query: ${JSON.stringify(sanitizeTerminalLabel(String(query).slice(0, 120)))}\nMatching ordinary text may be sent to the configured local model for this turn. Search results are filtered heuristically and are not saved as raw tool results in conversation history; detection is not comprehensive.\n`);
    const answer = await rl.question('Authorize this workspace search? [y/N] ');
    return /^y(?:es)?$/iu.test(answer.trim());
  };
  forge = new Forge({ registry: tools, sentinel, nexus, approveWorkspaceSearch });
  const provider = createProviderAdapter(config, { apiKey: env.LOCALAGENT_API_KEY });
  const core = new Core({ config, provider, tools, sentinel, nexus, archive, history, approveWorkspaceSearch, approveWebSearch: async (query, endpoint) => {
    const safeQuery = JSON.stringify(String(query).slice(0, 240));
    const origin = new URL(endpoint).origin;
    writeTerminal(`\nSearch approval required. The configured local SearXNG service at ${origin} may contact external search providers. Only this query will be sent:\n${safeQuery}\n`);
    const answer = await rl.question('Authorize this search? [y/N] ');
    return /^y(?:es)?$/iu.test(answer.trim());
  } });
  const [connection, memory] = await Promise.all([
    checkProviderConnection({ baseUrl: config.provider.baseUrl, apiKey: env.LOCALAGENT_API_KEY, type: config.provider.type, model: config.provider.model }), archive.status(),
  ]);
  writeTerminal(`${renderStartupScreen({ assistantName: config.assistant.name, providerType: config.provider.type, model: config.provider.model, connection, memory, columns: stdout.columns || 80, isTTY: stdout.isTTY, env })}\n`);
  writeTerminal('Enter sends a message. Type /help for commands.\n');
  const rl = createInterface({ input: stdin, output: stdout, terminal: stdin.isTTY && stdout.isTTY });
  let inferenceSuccessReported = false;
  try {
    while (true) {
      let line;
      try { line = await rl.question('you> '); } catch { break; }
      const text = line.trim();
      if (!text) continue;
      const command = text.toLowerCase();
      if (['exit', '/exit', 'quit', '/quit'].includes(command)) break;
      if (command === '/help') { writeTerminal('Commands: /help, /clear, /new-session, /sessions, /resume ID, /learn TEXT, /review, /confirm ID, /dismiss ID, /quit. Plain exit/quit and Ctrl+C also leave.\n'); continue; }
      if (command === '/new-session') { const id = await history.rotate(); writeTerminal(id ? `Conversation preserved as session ${id}; new session started.\n` : 'New session started.\n'); continue; }
      if (command === '/sessions') { const sessions = await history.listSessions(); if (!sessions.length) writeTerminal('No archived conversations.\n'); else for (const session of sessions) writeTerminal(`${session.id}  ${session.modifiedAt}\n`); continue; }
      if (command.startsWith('/resume ')) { const id = text.slice(8).trim(); await history.resume(id); writeTerminal(`Resumed ${id}; current conversation was preserved if it contained messages.\n`); continue; }
      if (command === '/clear') { await history.clear(); writeTerminal('Conversation history cleared.\n'); continue; }
      if (text.startsWith('/learn ')) { const item = await core.stageLearning(text.slice(7)); writeTerminal(`Candidate ${item.id} staged for review; it is not yet trusted memory.\n`); continue; }
      if (command === '/review') {
        const items = await archive.pending();
        if (!items.length) { writeTerminal('No learning candidates are pending review.\n'); continue; }
        for (const item of items) writeTerminal(`${sanitizeTerminalLabel(item.id)}\n  ${sanitizeTerminalLabel(item.text)}\n  Pending operator decision\n`);
        writeTerminal('Use /confirm ID to save as confirmed knowledge, or /dismiss ID to discard.\n'); continue;
      }
      if (command.startsWith('/confirm ') || command.startsWith('/dismiss ')) {
        const [action, id] = text.split(/\s+/u);
        if (!id || id.length > 80) { writeTerminal('Provide a candidate ID shown by /review.\n'); continue; }
        const item = await core.decideLearning(id, action === '/confirm');
        writeTerminal(`Candidate ${item.state}.\n`); continue;
      }
      try {
        const answer = await core.turn(line);
        writeTerminal(`${sanitizeTerminalLabel(config.assistant.name)}> ${sanitizeTerminalText(answer)}\n`);
        if (core.inferenceVerified && !inferenceSuccessReported) { writeTerminal('Inference      verified by a successful response in this session.\n'); inferenceSuccessReported = true; }
      } catch (error) {
        if (error.code === 'context_budget_exceeded') writeTerminal(`${colorizeStatus(error.message, 'amber', { isTTY: stdout.isTTY, env })}\n`);
        else writeTerminal(`${colorizeStatus(`Turn failed safely: ${error.message}`, 'red', { isTTY: stdout.isTTY, env })}\n`);
      }
    }
  } finally { rl.close(); }
  writeTerminal('Session saved locally.\n');
}

async function main() {
  const [command, ...args] = argv.slice(2);
  if (!command || command === '--help' || command === '-h') { writeTerminal(help); return; }
  if (command === 'init') return init(args);
  if (command === 'chat') return chat(args);
  if (command === 'status') return status();
  if (command === 'model') return setModel(args);
  if (command === 'config') { const value = await readConfig(); writeTerminal('Privacy: this output may reveal local workspace paths, assistant settings, and provider/model details. Review before sharing.\n' + JSON.stringify(redactConfig(value), null, 2) + '\n'); return; }
  throw new Error(`Unknown command: ${command}\n\n${help}`);
}

main().catch((error) => { stderr.write(sanitizeTerminalText(`localagent: ${error.message}\n`)); process.exitCode = 1; });

function redactConfig(value) {
  const clone = structuredClone(value);
  const clean = (item) => typeof item === 'string' ? item.replace(/(\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password|passwd|secret)\s*[:=]\s*)[^\s,;]+/giu, '$1[REDACTED]') : Array.isArray(item) ? item.map(clean) : item && typeof item === 'object' ? Object.fromEntries(Object.entries(item).map(([key, child]) => [key, /(?:secret|password|token|credential|api.?key)/iu.test(key) ? '[REDACTED]' : clean(child)])) : item;
  return clean(clone);
}
